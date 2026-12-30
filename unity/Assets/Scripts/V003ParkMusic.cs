using UnityEngine;
using UnityEngine.Rendering;

namespace Simus
{
    // The route still owns each citizen's position. This component poses the
    // characters and speaker visuals locally during the park encounter.
    [DefaultExecutionOrder(50)]
    public sealed class V003ParkMusic : MonoBehaviour
    {
        public MeshRenderer speakerBody, speakerDriver;
        public RuntimeAnimatorController idleController;
        public Shader effectShader;

        private const float Beat = .5f;
        private const float TouchTime = 1.05f;
        private const float SetDownTime = 2.15f;
        private AudioClip beatLoop;
        private Material effectMaterial;
        private Speaker park, portable;
        private Pose listener, player;
        private Transform listenerRoot, playerRoot;
        private Vector3 parkFoot, portableFoot;
        private string response;
        private float elapsed, musicTime;
        private bool visible = true, placementReady;

        public void SetScene(string next, GameObject citizen, Transform own)
        {
            if (citizen && own && (next == "playing" || next == "quiet" || next == "louder"))
            {
                if (listenerRoot != citizen.transform)
                {
                    EndScene();
                    listenerRoot = citizen.transform;
                    playerRoot = own;
                    listener = new Pose(listenerRoot, idleController);
                    InitializeSpeakers();
                    speakerBody.enabled = speakerDriver.enabled = false;
                    park.Root.gameObject.SetActive(true);
                }
                if (response == next) return;
                response = next;
                elapsed = 0;
                if (next == "louder") player = new Pose(playerRoot, idleController);
                return;
            }
            EndScene();
        }

        public void SetVisible(bool value)
        {
            visible = value;
            if (park == null) return;
            park.Audio.mute = portable.Audio.mute = !value;
        }

        private void InitializeSpeakers()
        {
            if (park != null) return;
            Bounds bounds = speakerBody.bounds;
            parkFoot = new Vector3(bounds.center.x, bounds.min.y, bounds.center.z);
            effectMaterial = new Material(effectShader);
            beatLoop = CreateBeat();
            park = new Speaker(transform, "Park speaker", speakerBody, speakerDriver, parkFoot, bounds.size.y,
                effectMaterial, beatLoop, new Color(.22f, .94f, 1f), .35f);
            portable = new Speaker(transform, "Pocket speaker", speakerBody, speakerDriver, parkFoot, bounds.size.y,
                effectMaterial, beatLoop, new Color(1f, .75f, .28f), .72f);
            SetVisible(visible);
        }

        private void LateUpdate()
        {
            if (!visible || !listenerRoot || !playerRoot || response == null) return;
            elapsed += Time.unscaledDeltaTime;
            musicTime += Time.unscaledDeltaTime;
            var facingPlayer = playerRoot.position - listenerRoot.position;
            Face(listenerRoot, facingPlayer);
            listener.Reset();
            float pulse = Mathf.Pow(Mathf.Max(0, Mathf.Cos(musicTime * (2f * Mathf.PI / Beat))), 3);
            float sway = Mathf.Sin(musicTime * (Mathf.PI / Beat));
            float parkLevel = response == "quiet" ? 1f - Smooth(TouchTime, TouchTime + .55f, elapsed) : 1f;
            park.Draw(parkFoot, 1f, musicTime, pulse, parkLevel);

            if (response == "quiet")
            {
                var toward = parkFoot - listenerRoot.position;
                toward.y = 0;
                // Step up to the prop before reaching, keeping the hand above its cabinet.
                float step = Smooth(0, .7f, elapsed) * (1f - Smooth(1.5f, 2.45f, elapsed));
                listenerRoot.position += toward.normalized * Mathf.Max(0, toward.magnitude - .48f) * step;
                var button = park.CabinetTop + Vector3.up * .03f;
                float reach = Smooth(.56f, TouchTime, elapsed) * (1f - Smooth(1.24f, 1.68f, elapsed));
                Face(listenerRoot, parkFoot - listenerRoot.position, Mathf.Max(step, reach));
                listener.Dance(sway, pulse, 1f - Smooth(0, .35f, elapsed));
                listener.Bend(.15f * reach, 29f * reach);
                if (reach > 0f) listener.Reach(Vector3.Lerp(listener.Hand.position, button, reach));
            }
            else
            {
                listener.Dance(sway, pulse, 1f);
                if (response == "louder") PlayPocketSpeaker(pulse);
            }
        }

        private void PlayPocketSpeaker(float pulse)
        {
            if (!placementReady)
            {
                var side = listenerRoot.right;
                if (Vector3.Dot(side, parkFoot - listenerRoot.position) > 0) side = -side;
                var spot = listenerRoot.position + side * .82f + listenerRoot.forward * .37f;
                portableFoot = playerRoot.GetComponent<NpcGrounding>().Project(spot);
                placementReady = true;
            }
            if (elapsed < 3.25f)
            {
                player.Reset();
                var initial = playerRoot.position;
                var approach = portableFoot - initial;
                approach.y = 0;
                float travel = Smooth(.64f, 1.55f, elapsed) * (1f - Smooth(2.35f, 3.25f, elapsed));
                playerRoot.position += approach.normalized * Mathf.Max(0, approach.magnitude - .43f) * travel;
                Face(playerRoot, approach, Smooth(.3f, .92f, elapsed));
                float lower = Smooth(1.53f, SetDownTime, elapsed);
                float crouch = lower * (1f - Smooth(2.19f, 2.65f, elapsed));
                player.Bend(.32f * crouch, 53f * crouch);
                var hip = player.Hips.position;
                var pocket = hip + playerRoot.right * .17f - Vector3.up * .11f;
                var carried = hip + playerRoot.forward * .37f + playerRoot.right * .19f + Vector3.up * .03f;
                var place = portableFoot + Vector3.up * portable.Height * .48f;
                float draw = Smooth(.28f, .72f, elapsed);
                var held = Vector3.Lerp(Vector3.Lerp(pocket, carried, draw), place, lower);
                float grab = Smooth(0, .28f, elapsed) * (1f - Smooth(SetDownTime, 2.46f, elapsed));
                if (grab > 0f) player.Reach(Vector3.Lerp(player.Hand.position, held, grab));

                if (elapsed >= .28f && elapsed < SetDownTime)
                {
                    float scale = Mathf.Lerp(.18f, .72f, draw);
                    portable.Root.gameObject.SetActive(true);
                    portable.Draw(player.Hand.position - Vector3.up * portable.Height * scale * .67f, scale, musicTime, 0, 0);
                    return;
                }
            }
            else if (player != null)
            {
                player.Restore();
                player = null;
            }
            if (elapsed < SetDownTime) return;
            portable.Root.gameObject.SetActive(true);
            portable.Draw(portableFoot, .72f, musicTime, pulse, Smooth(SetDownTime, SetDownTime + .28f, elapsed));
        }

        private void EndScene()
        {
            listener?.Restore();
            player?.Restore();
            listener = player = null;
            listenerRoot = playerRoot = null;
            response = null;
            placementReady = false;
            if (park == null) return;
            park.Hide();
            portable.Hide();
            speakerBody.enabled = speakerDriver.enabled = true;
        }

        private void OnDestroy()
        {
            EndScene();
            if (effectMaterial) Destroy(effectMaterial);
            if (beatLoop) Destroy(beatLoop);
        }

        private static float Smooth(float start, float end, float value)
        {
            return Mathf.SmoothStep(0, 1, Mathf.InverseLerp(start, end, value));
        }

        private static void Face(Transform actor, Vector3 direction, float amount = 1f)
        {
            direction.y = 0f;
            if (direction.sqrMagnitude > .0001f)
                actor.rotation = Quaternion.Slerp(actor.rotation, Quaternion.LookRotation(direction), amount);
        }

        private static AudioClip CreateBeat()
        {
            const int rate = 22050;
            var samples = new float[rate * 4];
            float[] bass = { 65.4f, 65.4f, 77.8f, 65.4f, 58.3f, 58.3f, 77.8f, 87.3f };
            float[] melody = { 261.63f, 311.13f, 392f, 0f, 233.08f, 311.13f, 349.23f, 392f };
            for (int i = 0; i < samples.Length; i++)
            {
                float t = (float)i / rate;
                int beat = Mathf.Min(7, (int)(t / Beat));
                float step = t % Beat;
                float off = (step + .25f) % Beat;
                float kick = .52f * Mathf.Sin(2f * Mathf.PI * (53f * step + .58f * (1f - Mathf.Exp(-44f * step)))) * Mathf.Exp(-24f * step);
                float bassline = .23f * Mathf.Sin(2f * Mathf.PI * bass[beat] * step) * Mathf.Exp(-7f * step);
                float keys = .15f * Mathf.Sin(2f * Mathf.PI * melody[beat] * off) * Mathf.Exp(-12f * off) * Mathf.Min(1f, off * 160f);
                float hat = .10f * Mathf.Sin(2f * Mathf.PI * 3390f * off) * Mathf.Sin(2f * Mathf.PI * 4783f * off) * Mathf.Exp(-70f * off);
                samples[i] = (kick + bassline + keys + hat) * Mathf.Min(1f, (Beat - step) * 180f);
            }
            var clip = AudioClip.Create("Park music beat", samples.Length, 1, rate, false);
            clip.SetData(samples, 0);
            return clip;
        }

        private sealed class Pose
        {
            public Transform Hips => bones[0];
            public Transform Hand => bones[6];
            private readonly Animator animator;
            private readonly RuntimeAnimatorController previousController;
            private readonly AnimatorCullingMode previousCulling;
            private readonly Transform[] bones;
            private readonly Quaternion[] rest;
            private readonly Vector3 hipsRest;

            public Pose(Transform actor, RuntimeAnimatorController idle)
            {
                animator = actor.GetComponentInChildren<Animator>();
                previousController = animator.runtimeAnimatorController;
                previousCulling = animator.cullingMode;
                animator.cullingMode = AnimatorCullingMode.AlwaysAnimate;
                animator.runtimeAnimatorController = idle;
                animator.Update(0);
                bones = new[] {
                    Bone(HumanBodyBones.Hips), Bone(HumanBodyBones.Spine), Bone(HumanBodyBones.Head),
                    Bone(HumanBodyBones.LeftUpperArm), Bone(HumanBodyBones.RightUpperArm),
                    Bone(HumanBodyBones.RightLowerArm), Bone(HumanBodyBones.RightHand),
                    Bone(HumanBodyBones.LeftLowerArm),
                    Bone(HumanBodyBones.LeftUpperLeg), Bone(HumanBodyBones.LeftLowerLeg), Bone(HumanBodyBones.LeftFoot),
                    Bone(HumanBodyBones.RightUpperLeg), Bone(HumanBodyBones.RightLowerLeg), Bone(HumanBodyBones.RightFoot)
                };
                rest = new Quaternion[bones.Length];
                for (int i = 0; i < bones.Length; i++) rest[i] = bones[i].localRotation;
                hipsRest = Hips.localPosition;
            }

            private Transform Bone(HumanBodyBones id) => animator.GetBoneTransform(id);

            public void Reset()
            {
                for (int i = 0; i < bones.Length; i++) bones[i].localRotation = rest[i];
                Hips.localPosition = hipsRest;
            }

            public void Restore()
            {
                if (!animator) return;
                Reset();
                animator.runtimeAnimatorController = previousController;
                animator.cullingMode = previousCulling;
            }

            public void Dance(float sway, float pulse, float weight)
            {
                var actor = animator.transform.parent;
                bones[0].rotation = Quaternion.AngleAxis(7f * sway * weight, actor.up) * bones[0].rotation;
                bones[1].rotation = Quaternion.AngleAxis(11f * sway * weight, actor.forward) * bones[1].rotation;
                bones[2].rotation = Quaternion.AngleAxis(12f * pulse * weight, actor.right) * bones[2].rotation;
                bones[3].rotation = Quaternion.AngleAxis((15f + 21f * sway) * weight, actor.right) * bones[3].rotation;
                bones[4].rotation = Quaternion.AngleAxis((15f - 21f * sway) * weight, actor.right) * bones[4].rotation;
                bones[5].rotation = Quaternion.AngleAxis((-32f - 16f * pulse) * weight, actor.right) * bones[5].rotation;
                bones[7].rotation = Quaternion.AngleAxis((-35f - 15f * (1f - pulse)) * weight, actor.right) * bones[7].rotation;
            }

            public void Bend(float drop, float pitch)
            {
                if (drop <= 0f) return;
                var actor = animator.transform.parent;
                for (int i = 8; i <= 11; i += 3)
                {
                    // Keep each foot's original target while the hips lower.
                    Transform foot = bones[i + 2];
                    var position = foot.position;
                    var rotation = foot.rotation;
                    Hips.position -= Vector3.up * drop;
                    AimLimb(bones[i], bones[i + 1], foot, position, actor.forward);
                    Hips.position += Vector3.up * drop;
                    foot.rotation = rotation;
                }
                Hips.position -= Vector3.up * drop;
                bones[1].rotation = Quaternion.AngleAxis(pitch, actor.right) * bones[1].rotation;
            }

            public void Reach(Vector3 target)
            {
                AimLimb(bones[4], bones[5], Hand, target, animator.transform.parent.right - Vector3.up * .55f);
            }

            private static void AimLimb(Transform upper, Transform lower, Transform tip, Vector3 target, Vector3 bendToward)
            {
                Vector3 toTarget = target - upper.position;
                if (toTarget.sqrMagnitude < .0001f) return;
                float a = Vector3.Distance(upper.position, lower.position);
                float b = Vector3.Distance(lower.position, tip.position);
                float distance = Mathf.Clamp(toTarget.magnitude, Mathf.Abs(a - b) + .001f, a + b - .001f);
                Vector3 forward = toTarget.normalized;
                var jointOut = Vector3.ProjectOnPlane(bendToward, forward).normalized;
                float along = (a * a + distance * distance - b * b) / (2f * distance);
                var joint = upper.position + forward * along + jointOut * Mathf.Sqrt(Mathf.Max(0, a * a - along * along));
                upper.rotation = Quaternion.FromToRotation(lower.position - upper.position, joint - upper.position) * upper.rotation;
                var endpoint = upper.position + forward * distance;
                lower.rotation = Quaternion.FromToRotation(tip.position - lower.position, endpoint - lower.position) * lower.rotation;
            }
        }

        private sealed class Speaker
        {
            public readonly Transform Root;
            public readonly AudioSource Audio;
            public readonly float Height;
            public Vector3 CabinetTop => Root.position + Vector3.up * (Height * Root.localScale.y);
            private readonly Color tint;
            private readonly float volume;
            private readonly Transform effects;
            private readonly LineRenderer[] notes = new LineRenderer[3], waves = new LineRenderer[3];

            public Speaker(Transform parent, string name, MeshRenderer body, MeshRenderer driver, Vector3 foot,
                float height, Material material, AudioClip clip, Color tint, float volume)
            {
                Height = height;
                this.tint = tint;
                this.volume = volume;
                Root = new GameObject(name).transform;
                Root.SetParent(parent);
                Root.position = foot;
                foreach (var source in new[] { body, driver })
                {
                    var visual = new GameObject(source.name + " visual");
                    visual.transform.SetPositionAndRotation(source.transform.position, source.transform.rotation);
                    visual.transform.localScale = source.transform.lossyScale;
                    visual.transform.SetParent(Root, true);
                    visual.AddComponent<MeshFilter>().sharedMesh = source.GetComponent<MeshFilter>().sharedMesh;
                    visual.AddComponent<MeshRenderer>().sharedMaterials = source.sharedMaterials;
                }

                Audio = Root.gameObject.AddComponent<AudioSource>();
                Audio.clip = clip;
                Audio.loop = true;
                Audio.playOnAwake = false;
                Audio.spatialBlend = 1f;
                Audio.dopplerLevel = 0f;
                Audio.rolloffMode = AudioRolloffMode.Linear;
                Audio.minDistance = 3f;
                Audio.maxDistance = 24f;

                effects = new GameObject("Music notes and sound waves").transform;
                effects.SetParent(parent);
                for (int i = 0; i < notes.Length; i++)
                {
                    notes[i] = MakeLine("Note", material,
                        new Vector3(-.06f, -.04f), new Vector3(-.015f, -.06f), new Vector3(.06f, -.035f),
                        new Vector3(.075f, .01f), new Vector3(.045f, .04f), new Vector3(-.03f, .015f),
                        new Vector3(-.06f, -.04f), new Vector3(.075f, .01f),
                        new Vector3(.075f, .23f), new Vector3(.17f, .17f));
                    var arc = new Vector3[13];
                    for (int j = 0; j < arc.Length; j++)
                    {
                        float angle = Mathf.Lerp(-.92f, .92f, (float)j / (arc.Length - 1));
                        arc[j] = new Vector3(Mathf.Sin(angle), Mathf.Cos(angle), 0);
                    }
                    waves[i] = MakeLine("Wave", material, arc);
                }
                Root.gameObject.SetActive(false);
                effects.gameObject.SetActive(false);
            }

            private LineRenderer MakeLine(string name, Material material, params Vector3[] points)
            {
                var line = new GameObject(name).AddComponent<LineRenderer>();
                line.transform.SetParent(effects, false);
                line.sharedMaterial = material;
                line.useWorldSpace = false;
                line.shadowCastingMode = ShadowCastingMode.Off;
                line.receiveShadows = false;
                line.numCapVertices = 3;
                line.positionCount = points.Length;
                line.SetPositions(points);
                return line;
            }

            public void Draw(Vector3 foot, float scale, float time, float pulse, float volumeFactor)
            {
                Root.position = foot + Vector3.up * (.105f * pulse * volumeFactor);
                Root.localScale = Vector3.one * (scale * (1f + .12f * pulse * volumeFactor));
                Audio.volume = volume * volumeFactor;
                if (volumeFactor > .001f)
                {
                    if (!Audio.isPlaying)
                    {
                        Audio.time = time % Audio.clip.length;
                        Audio.Play();
                    }
                }
                else if (Audio.isPlaying) Audio.Stop();
                bool show = Root.gameObject.activeSelf && volumeFactor > .001f;
                effects.gameObject.SetActive(show);
                if (!show) return;
                effects.position = CabinetTop + Vector3.up * .12f;
                if (Camera.main) effects.rotation = Camera.main.transform.rotation;
                for (int i = 0; i < notes.Length; i++)
                {
                    float rise = Mathf.Repeat(time / 1.5f + i / 3f, 1f);
                    notes[i].transform.localPosition = new Vector3((i - 1) * (.2f + rise * .22f), .18f + rise * .92f, -.05f);
                    notes[i].transform.localScale = Vector3.one * (1.25f + rise * .9f);
                    Tint(notes[i], (1f - rise) * volumeFactor, .033f);
                    float wave = Mathf.Repeat(time / (2f * Beat) + i / 3f, 1f);
                    waves[i].transform.localScale = Vector3.one * (.16f + wave * .63f);
                    Tint(waves[i], (1f - wave) * volumeFactor, .023f);
                }
            }

            public void Hide()
            {
                Root.gameObject.SetActive(false);
                effects.gameObject.SetActive(false);
            }

            private void Tint(LineRenderer line, float opacity, float width)
            {
                var color = new Color(tint.r, tint.g, tint.b, opacity);
                line.startColor = line.endColor = color;
                line.widthMultiplier = width;
            }
        }
    }
}
