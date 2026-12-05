using UnityEngine;

namespace Simus
{
    [DefaultExecutionOrder(60)]
    public sealed class V003StoreMerchandise : MonoBehaviour
    {
        public Animator shopper;
        public MeshRenderer item;

        private static readonly int Interact = Animator.StringToHash("Interact");
        private Transform hand;
        private Vector3 displayCenter, centerOffset;
        private Quaternion displayRotation;

        private void Start()
        {
            var prop = item.transform;
            displayCenter = item.bounds.center;
            displayRotation = prop.rotation;
            centerOffset = Quaternion.Inverse(displayRotation) * (displayCenter - prop.position);
            hand = shopper.GetBoneTransform(HumanBodyBones.RightHand);
        }

        private void LateUpdate()
        {
            if (!hand) return;
            var state = shopper.GetCurrentAnimatorStateInfo(0);
            var progress = state.shortNameHash == Interact
                ? Mathf.SmoothStep(0, 1, Mathf.InverseLerp(.30f, .54f, state.normalizedTime))
                : 0;
            var carriedPosition = hand.position + hand.up * .07f;
            var center = Vector3.Lerp(displayCenter, carriedPosition, progress);
            center.y += .18f * Mathf.Sin(progress * Mathf.PI);
            var rotation = Quaternion.Slerp(displayRotation, hand.rotation, progress);
            item.transform.SetPositionAndRotation(center - rotation * centerOffset, rotation);
        }
    }
}
