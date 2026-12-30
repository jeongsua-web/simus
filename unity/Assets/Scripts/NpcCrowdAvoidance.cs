using System.Collections.Generic;
using Simus.City;
using UnityEngine;

namespace Simus
{
    // Runs after all route drivers, before grounding and camera follow.
    [DefaultExecutionOrder(-50)]
    public sealed class NpcCrowdAvoidance : MonoBehaviour
    {
        static readonly List<NpcCrowdAvoidance> registered = new List<NpcCrowdAvoidance>();
        static readonly List<NpcCrowdAvoidance> visible = new List<NpcCrowdAvoidance>();
        static readonly List<NpcSeparation.Body> bodies = new List<NpcSeparation.Body>();
        static int solvedFrame = -1;
        readonly NpcSeparation.Body body = new NpcSeparation.Body();
        Renderer[] renderers;
        Animator[] animators;
        Vector3 previousTarget, previousPosition;
        bool initialized;
        bool serverStopped;
        float walkPlaybackRate = 1f;

        // Server routes may run faster than the normal walking pace. The recovery allowance must not
        // throttle their normal travel or leave a dialogue actor walking behind.
        public void ApplyServerPose(Vector3 position, float speed, float playbackRate)
        {
            body.SpeedLimit = Mathf.Max(2.8f, speed + 2.8f);
            serverStopped = speed <= 0f;
            walkPlaybackRate = playbackRate;
            if (serverStopped) body.Position = position;
        }

        void OnEnable()
        {
            renderers = GetComponentsInChildren<Renderer>(true);
            animators = GetComponentsInChildren<Animator>(true);
            initialized = false;
            registered.Add(this);
        }

        void OnDisable() { registered.Remove(this); initialized = false; }

        void LateUpdate()
        {
            if (solvedFrame == Time.frameCount) return;
            solvedFrame = Time.frameCount;
            visible.Clear(); bodies.Clear();
            foreach (var actor in registered)
            {
                bool hidden = actor.renderers.Length > 0;
                foreach (var renderer in actor.renderers)
                    if (renderer && renderer.enabled && !renderer.forceRenderingOff) { hidden = false; break; }
                if (hidden) { actor.initialized = false; continue; }
                var target = actor.transform.position;
                if (!actor.initialized) actor.body.Position = target;
                actor.previousPosition = actor.body.Position;
                actor.body.Target = target;
                actor.body.Stationary = actor.serverStopped || (actor.initialized && (target - actor.previousTarget).sqrMagnitude < .0000001f);
                actor.previousTarget = target;
                actor.initialized = true;
                visible.Add(actor); bodies.Add(actor.body);
            }
            NpcSeparation.Step(bodies, Time.unscaledDeltaTime);
            foreach (var actor in visible)
            {
                var direction = actor.body.Position - actor.previousPosition;
                direction.y = 0;
                bool moving = direction.sqrMagnitude > .000001f;
                if (moving) actor.transform.rotation = Quaternion.RotateTowards(actor.transform.rotation,
                    Quaternion.LookRotation(direction), 360f * Time.unscaledDeltaTime);
                foreach (var animator in actor.animators) if (animator) animator.speed = moving ? actor.walkPlaybackRate : 0f;
                actor.transform.position = actor.body.Position;
                var grounding = actor.GetComponent<NpcGrounding>();
                if (grounding) actor.transform.position = grounding.Project(actor.transform.position);
            }
        }
    }
}
