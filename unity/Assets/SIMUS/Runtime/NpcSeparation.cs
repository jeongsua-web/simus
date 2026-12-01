using System.Collections.Generic;
using UnityEngine;

namespace Simus.City
{
    /// <summary>Local presentation only. Never writes back to server route time or points.</summary>
    public static class NpcSeparation
    {
        public sealed class Body
        {
            public Vector3 Position, Target;
            public float Radius = .32f;
            public float SpeedLimit = 2.8f;
            public bool Stationary;
            internal Vector3 Next, Pursuit;
        }

        public static void Step(IList<Body> bodies, float deltaTime)
        {
            // Small, simultaneous steps prevent two actors swapping sides during a slow frame.
            float elapsed = Mathf.Clamp(deltaTime, 0, .25f);
            int steps = Mathf.Max(1, Mathf.CeilToInt(elapsed / .02f));
            float dt = elapsed / steps;
            foreach (var body in bodies)
                body.Pursuit = Vector3.ClampMagnitude(Flat(body.Target - body.Position) / Mathf.Max(elapsed, .001f), body.SpeedLimit);
            for (int step = 0; step < steps; step++)
            {
                for (int i = 0; i < bodies.Count; i++)
                {
                    var body = bodies[i];
                    var toTarget = Flat(body.Target - body.Position);
                    var forward = toTarget.normalized;
                    var steering = Vector3.zero;
                    if (!body.Stationary && toTarget.sqrMagnitude > .0001f)
                    {
                        for (int j = 0; j < bodies.Count; j++)
                        {
                            if (i == j || Mathf.Abs(body.Position.y - bodies[j].Position.y) > 1f) continue;
                            var relative = Flat(bodies[j].Position - body.Position);
                            float ahead = Vector3.Dot(relative, forward);
                            float clearance = body.Radius + bodies[j].Radius + .12f;
                            var side = relative - forward * ahead;
                            if (ahead < 0 || ahead > clearance + .8f || side.sqrMagnitude > clearance * clearance) continue;
                            // Keep right when meeting head-on; both walkers choose opposite world sides.
                            var right = new Vector3(forward.z, 0, -forward.x);
                            steering += right * (1f - Mathf.Clamp01(side.magnitude / clearance)) * 1.6f;
                        }
                    }
                    // Catch up gently after avoidance, instead of snapping across another walker.
                    var velocity = Vector3.ClampMagnitude(body.Pursuit + steering, body.SpeedLimit);
                    body.Next = body.Position + velocity * dt;
                }
                // Project overlapping discs apart, with stopped event actors retaining their pose.
                for (int iteration = 0; iteration < 12; iteration++)
                    for (int i = 0; i < bodies.Count; i++)
                        for (int j = i + 1; j < bodies.Count; j++)
                        {
                            var a = bodies[i]; var b = bodies[j];
                            if (Mathf.Abs(a.Position.y - b.Position.y) > 1f) continue;
                            var difference = Flat(a.Next - b.Next);
                            float distance = difference.magnitude;
                            float minimum = a.Radius + b.Radius;
                            if (distance >= minimum) continue;
                            var normal = distance > .00001f ? difference / distance : Vector3.right;
                            float share = a.Stationary == b.Stationary ? .5f : a.Stationary ? 0f : 1f;
                            var correction = normal * (minimum - distance + .00001f);
                            a.Next += correction * share;
                            b.Next -= correction * (1f - share);
                        }
                foreach (var body in bodies) body.Position = body.Next;
            }
            foreach (var body in bodies)
                body.Position = new Vector3(body.Position.x, body.Target.y, body.Position.z);
        }

        static Vector3 Flat(Vector3 value) { value.y = 0; return value; }
    }
}
