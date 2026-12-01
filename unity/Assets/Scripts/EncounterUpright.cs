using UnityEngine;

namespace Simus
{
    // Humanoid import/root bindings can be applied again when a player clone activates.
    // Correct the visual parent after animation, before foot grounding and camera follow.
    [DefaultExecutionOrder(50)]
    public sealed class EncounterUpright : MonoBehaviour
    {
        public Transform visual;
        public Animator animator;

        private void LateUpdate()
        {
            if (!visual || !animator || !animator.isHuman) return;
            var head = animator.GetBoneTransform(HumanBodyBones.Head);
            var foot = animator.GetBoneTransform(HumanBodyBones.LeftFoot);
            if (!head || !foot) return;
            var up = head.position - foot.position;
            if (up.sqrMagnitude < .0001f || up.y >= up.magnitude * .5f) return;
            // Preserve normal authored leaning/crying poses and the actor's route yaw.
            visual.rotation = Quaternion.FromToRotation(up.normalized, Vector3.up) * visual.rotation;
        }
    }
}
