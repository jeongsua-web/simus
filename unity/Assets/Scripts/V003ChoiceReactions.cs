using System;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace Simus
{
    // A local vignette. The NPC and prop offsets never become server movement coordinates.
    public sealed class V003ChoiceReactions : MonoBehaviour
    {
        public Shader propShader;
        public MeshRenderer plazaLid, plazaInterior;
        public MeshRenderer cafeMoney;
        public MeshRenderer[] cafeMug, cafeCup;
        public Transform[] plazaLidPieces;
        public MeshRenderer[] plazaHinges;
        private static readonly Color Dark = new(.13f, .19f, .23f);
        private static readonly Color Light = new(.92f, .96f, 1f);
        private static readonly Color Brass = new(.96f, .58f, .20f);
        private static readonly Color Green = new(.30f, .76f, .38f);
        private static readonly Color Red = new(.92f, .23f, .20f);
        private static readonly Color Blue = new(.29f, .73f, .98f);
        private static readonly Color Wood = new(.55f, .32f, .18f);
        private readonly System.Collections.Generic.Dictionary<Color, Material> materials = new();
        private Transform scene, prop, detail, flash, head, arm, forearm, hand, partnerHead;
        private Quaternion headRest, armRest, forearmRest, partnerRest;
        private Vector3 armAxis;
        private Vector3[] lidPositions;
        private MeshRenderer[] counterItems;
        private Vector3[] counterItemPositions;
        private Quaternion counterPropRotation;
        private Quaternion[] lidRotations;
        private Vector3 lidPivot, lidAxis;
        private bool usingPlazaLid, finished, atCounter;
        private string id, motion;
        private float age;
        private bool visible = true;
        public event Action<string> Finished;

        public void SetScene(JObject cue, Transform actor, Transform partner, Transform camera, bool actorHidden,
            Vector3? counter = null)
        {
            var next = cue?.Value<string>("event_id");
            if (next == id) return;
            Clear();
            id = next;
            if (id == null || !actor || !camera || !propShader) return;
            motion = cue.Value<string>("motion");
            age = 0;
            finished = false;
            var side = camera.right;
            side.y = 0;
            var towardCamera = Vector3.Cross(Vector3.up, side.normalized);
            scene = new GameObject("Local choice reaction").transform;
            atCounter = counter.HasValue;
            var scenePosition = counter.HasValue ? counter.Value - Vector3.up * .78f : actor.position;
            scene.SetPositionAndRotation(scenePosition, Quaternion.LookRotation(towardCamera));
            prop = new GameObject(cue.Value<string>("prop")).transform;
            prop.SetParent(scene, false);
            if (atCounter) CaptureCounterItems(prop.name);
            if (counterItems == null && (prop.name != "mystery" || !PreparePlazaLid(actor.position)))
            {
                BuildProp(prop.name);
                if (atCounter) prop.localScale = Vector3.one * .64f;
            }
            armAxis = actor.right;
            head = actorHidden ? null : Bone(actor, HumanBodyBones.Head);
            arm = actorHidden ? null : Bone(actor, HumanBodyBones.RightUpperArm);
            if (arm && prop.name == "phone")
            {
                forearm = Bone(actor, HumanBodyBones.RightLowerArm);
                hand = Bone(actor, HumanBodyBones.RightHand);
                if (forearm) forearmRest = forearm.localRotation;
            }
            partnerHead = Bone(partner, HumanBodyBones.Head) ?? (partner ? partner : null);
            if (head) headRest = head.localRotation;
            if (arm) armRest = arm.localRotation;
            if (partnerHead) partnerRest = partnerHead.localRotation;
        }

        private void CaptureCounterItems(string kind)
        {
            counterItems = kind switch {
                "money" when cafeMoney => new[] { cafeMoney },
                "mug" => cafeMug,
                "cup" => cafeCup,
                _ => null,
            };
            if (counterItems == null || counterItems.Length == 0)
            {
                counterItems = null;
                return;
            }
            counterPropRotation = scene.rotation;
            counterItemPositions = new Vector3[counterItems.Length];
            for (var i = 0; i < counterItems.Length; i++)
                counterItemPositions[i] = counterItems[i].transform.position;
        }

        private void PoseCounterItems(float action, float travel)
        {
            if (counterItems == null) return;
            var local = motion switch {
                "give" => new Vector3(-.32f * travel, .16f * action, -.22f * travel),
                "collect" => new Vector3(.25f * travel, .22f * action, .34f * travel),
                "show" => new Vector3(.13f * action, .42f * action, .12f * action),
                _ => new Vector3(.10f * action, .35f * action, .18f * action),
            };
            for (var i = 0; i < counterItems.Length; i++)
                counterItems[i].transform.position = counterItemPositions[i] + counterPropRotation * local;
        }

        private static Transform Bone(Transform actor, HumanBodyBones bone)
        {
            var animator = actor ? actor.GetComponentInChildren<Animator>() : null;
            return animator && animator.isHuman ? animator.GetBoneTransform(bone) : null;
        }

        public void SetVisible(bool value) => visible = value;

        private bool PreparePlazaLid(Vector3 position)
        {
            if (!plazaLid || Vector3.Distance(position, plazaLid.bounds.center) > 5f) return false;
            lidPivot = (plazaHinges[0].bounds.center + plazaHinges[1].bounds.center) * .5f;
            var towardCenter = Vector3.ProjectOnPlane(plazaLid.bounds.center - lidPivot, Vector3.up);
            lidAxis = Vector3.Cross(Vector3.up, towardCenter).normalized;
            if (lidAxis.sqrMagnitude < .5f) return false;
            lidPositions = new Vector3[plazaLidPieces.Length];
            lidRotations = new Quaternion[plazaLidPieces.Length];
            for (var i = 0; i < plazaLidPieces.Length; i++)
            {
                lidPositions[i] = plazaLidPieces[i].position;
                lidRotations[i] = plazaLidPieces[i].rotation;
            }
            usingPlazaLid = true;
            if (plazaInterior)
            {
                flash = Ball(scene, new Color(.40f, .84f, 1f, .88f), Vector3.zero, Vector3.one * .24f);
                flash.position = plazaInterior.bounds.center;
                flash.gameObject.SetActive(false);
            }
            return true;
        }

        private void PosePlazaLid(float angle)
        {
            var rotation = Quaternion.AngleAxis(angle, lidAxis);
            for (var i = 0; i < plazaLidPieces.Length; i++)
                plazaLidPieces[i].SetPositionAndRotation(lidPivot + rotation * (lidPositions[i] - lidPivot), rotation * lidRotations[i]);
        }

        private void LateUpdate()
        {
            if (!scene || !visible || finished) return;
            age += Time.unscaledDeltaTime;
            var t = Mathf.Clamp01(age / 2.6f);
            var action = Mathf.Sin(t * Mathf.PI);
            var travel = Mathf.SmoothStep(0, 1, Mathf.InverseLerp(.25f, .8f, t));
            var along = 0f;
            var height = 0f;
            var tip = 0f;
            var turn = 0f;
            var lean = 0f;
            var reach = 0f;
            switch (motion)
            {
                case "collect": height = detail ? 0 : travel * 1.35f; along = detail ? 0 : -travel * .55f; reach = -38 * action; lean = 24 * action; break;
                case "give": height = .9f; along = travel * .8f; reach = -60 * action; break;
                case "drop": height = detail ? 0 : Mathf.Max(.04f, 1.05f - travel * travel); tip = detail ? 0 : travel * 90; reach = -26 * action; break;
                case "take": height = travel * 1.22f; along = -.48f * travel; tip = -24 * action; lean = 18 * action; reach = -48 * action; break;
                case "call": height = 1.58f * action; along = -.40f * action; reach = -70 * action; turn = 16 * action; break;
                case "photo": height = prop.name == "phone" ? 1.45f * action : 0; reach = -72 * action; break;
                case "refuse": along = travel * .62f; turn = Mathf.Sin(t * 3 * Mathf.PI) * 26 * action; reach = -45 * action; break;
                case "show": height = prop.name is "tree" or "flag" or "plate" ? 0 : 1.35f * action; reach = -76 * action; tip = 10 * action; break;
                case "warn": height = .6f + .35f * action; turn = 26 * action; reach = -85 * action; break;
                case "lift": height = .86f * travel; lean = 15 * action; reach = -55 * action; break;
                case "plant": height = 1.0f - travel; tip = -22 * (1 - travel); reach = -42 * action; break;
                case "use": height = .83f + .54f * action; tip = -45 * action; reach = -52 * action; break;
                case "pass": turn = -70 * travel; break;
                case "guide": along = .62f * travel; turn = 60 * travel; reach = -42 * action; break;
                case "check": turn = Mathf.Sin(t * 3 * Mathf.PI) * 42 * action; break;
                case "rush": lean = 25 * action; turn = 38 * travel; break;
                case "wait" when prop.name == "bus": along = -2.2f * (1 - travel); break;
                case "drive": along = travel * 2.6f; break;
                case "sit": lean = 26 * action; break;
                case "mark": height = .16f; reach = -57 * action; break;
                case "hop": lean = 24 * action; reach = -52 * action; break;
                case "slide": along = travel * 1.16f; reach = -65 * action; break;
                case "step": lean = 22 * action; break;
                case "open": lean = 24 * action; reach = -52 * action; break;
            }
            var toward = prop.name is "bus" or "car" ? 1.7f : .84f;
            prop.localPosition = atCounter
                ? new Vector3(.25f + along * .45f, Mathf.Max(.76f, height), .10f)
                : new Vector3(.9f + along, height, toward);
            prop.localRotation = Quaternion.Euler(tip, 0, 0);
            if (usingPlazaLid) PosePlazaLid(-100f * travel);
            AnimateDetail(t, travel);
            PoseCounterItems(action, travel);
            if (head) head.localRotation = headRest * Quaternion.Euler(lean, turn, 0);
            if (arm)
            {
                arm.localRotation = armRest;
                arm.rotation = Quaternion.AngleAxis(reach, armAxis) * arm.rotation;
            }
            if (forearm)
            {
                forearm.localRotation = forearmRest;
                forearm.rotation = Quaternion.AngleAxis(-48f * action, armAxis) * forearm.rotation;
            }
            if (hand)
            {
                prop.position = hand.position + scene.forward * .06f;
                prop.rotation = scene.rotation;
            }
            if (partnerHead)
            {
                var response = motion == "refuse" ? -34f : motion == "pass" ? 0f : 22f;
                partnerHead.localRotation = partnerRest * Quaternion.Euler(9 * action, response * action, 0);
            }
            if (t < 1) return;
            RestoreActors();
            finished = true;
            Finished?.Invoke(id);
        }

        private void AnimateDetail(float t, float travel)
        {
            if (detail)
            {
                switch (motion)
                {
                    case "open": detail.localRotation = Quaternion.Euler(-105 * travel, 0, 0); break;
                    case "wait" when prop.name == "signal":
                        detail.GetComponent<Renderer>().sharedMaterial = MaterialFor(t < .45f ? Red : Green);
                        break;
                    case "warn" when prop.name == "queue":
                        detail.localPosition = new Vector3(.42f - .90f * travel, 0, -.23f * travel);
                        break;
                    case "rush" when prop.name == "queue":
                        detail.localPosition = new Vector3(-.50f + 1.38f * travel, 0, .22f * travel);
                        break;
                    case "mark": detail.gameObject.SetActive(t > .48f); break;
                    case "collect":
                    case "drop":
                        detail.localPosition = motion == "collect"
                            ? new Vector3(-.34f + .34f * travel, .03f + .94f * Mathf.Sin(travel * Mathf.PI), .22f)
                            : new Vector3(-.34f, 1.2f * (1 - travel * travel), .22f);
                        detail.gameObject.SetActive(motion == "drop" || t < .80f);
                        break;
                }
            }
            if (!flash) return;
            flash.gameObject.SetActive(motion switch {
                "photo" => t > .40f && t < .52f,
                "open" => t > .40f,
                "step" => t > .32f,
                _ => t > .28f && t < .88f,
            });
            if (usingPlazaLid)
            {
                flash.position = plazaInterior.bounds.center + Vector3.up * (.16f + .41f * travel);
                flash.localScale = Vector3.one * (.24f + .06f * Mathf.Sin(t * 14));
            }
            if (motion == "step") flash.localScale = new Vector3(.3f + travel * 1.2f, .03f, .3f + travel * 1.2f);
        }

        private void BuildProp(string kind)
        {
            switch (kind)
            {
                case "litter":
                case "recycle":
                    detail = Ball(prop, Light, Vector3.zero, new Vector3(.27f, .16f, .29f));
                    if (motion is "collect" or "drop")
                        Box(prop, kind == "recycle" ? Blue : Green, new Vector3(.30f, .34f, 0), new Vector3(.44f, .68f, .45f));
                    break;
                case "phone":
                    Box(prop, Dark, new Vector3(0, .12f, 0), new Vector3(.29f, .46f, .08f));
                    Box(prop, Blue, new Vector3(0, .12f, .05f), new Vector3(.23f, .36f, .02f));
                    flash = Ball(prop, Light, new Vector3(0, .32f, .10f), Vector3.one * .15f);
                    break;
                case "signal":
                    Box(prop, Dark, new Vector3(0, .66f, 0), new Vector3(.08f, 1.32f, .08f));
                    Box(prop, Dark, new Vector3(0, 1.31f, 0), new Vector3(.35f, .48f, .18f));
                    detail = Ball(prop, Red, new Vector3(0, 1.31f, .11f), Vector3.one * .24f);
                    break;
                case "queue":
                    for (var i = 0; i < 3; i++)
                        Ball(prop, i == 2 ? Brass : Blue, new Vector3((i - 1) * .44f, .2f, 0), new Vector3(.22f, .40f, .22f));
                    detail = Ball(prop, Green, Vector3.zero, new Vector3(.22f, .49f, .22f));
                    break;
                case "wallet":
                    Box(prop, Wood, Vector3.zero, new Vector3(.48f, .10f, .28f));
                    if (motion == "take") Box(prop, Green, new Vector3(0, .07f, .09f), new Vector3(.30f, .035f, .24f));
                    break;
                case "money":
                case "paper":
                    var paper = Box(prop, kind == "money" ? Green : Light, Vector3.zero, new Vector3(.38f, .055f, .30f));
                    paper.localRotation = Quaternion.Euler(38, 0, 0);
                    break;
                case "car":
                case "bus":
                    var bus = kind == "bus";
                    Box(prop, bus ? Blue : Brass, new Vector3(0, .34f, 0), new Vector3(bus ? 1.9f : 1.2f, .38f, .63f));
                    Box(prop, Dark, new Vector3(0, .59f, 0), new Vector3(bus ? 1.77f : .56f, .23f, .48f));
                    foreach (var x in new[] { -.42f, .42f })
                        Ball(prop, Dark, new Vector3(x, .19f, .31f), Vector3.one * .29f);
                    if (motion == "mark")
                        detail = Box(prop, Light, new Vector3(0, .37f, .33f), new Vector3(.58f, .06f, .02f));
                    break;
                case "seat":
                    Box(prop, Blue, new Vector3(0, .43f, 0), new Vector3(.70f, .14f, .52f));
                    Box(prop, Blue, new Vector3(0, .68f, -.24f), new Vector3(.70f, .55f, .12f));
                    Box(prop, Dark, new Vector3(0, .19f, 0), new Vector3(.30f, .38f, .34f));
                    break;
                case "cup":
                case "cups":
                case "mug":
                    var count = kind == "cups" ? 3 : 1;
                    for (var i = 0; i < count; i++)
                        Cylinder(prop, kind == "mug" ? Blue : Light, new Vector3(0, .17f + .12f * i, 0), new Vector3(.28f, .17f, .28f));
                    if (kind == "mug") Box(prop, Blue, new Vector3(.17f, .19f, 0), new Vector3(.16f, .12f, .09f));
                    break;
                case "flower":
                case "tree":
                    var tree = kind == "tree";
                    Box(prop, tree ? Wood : Green, new Vector3(0, .32f, 0), new Vector3(.09f, .64f, .09f));
                    Ball(prop, tree ? Green : Brass, new Vector3(0, .62f, 0), Vector3.one * (tree ? .54f : .28f));
                    if (motion == "photo") flash = Ball(prop, Light, new Vector3(0, .82f, .12f), Vector3.one * .23f);
                    break;
                case "flag":
                    Box(prop, Dark, new Vector3(0, .40f, 0), new Vector3(.045f, .8f, .045f));
                    Box(prop, Red, new Vector3(.21f, .68f, 0), new Vector3(.42f, .24f, .045f));
                    break;
                case "food":
                case "bowl":
                case "plate":
                    Cylinder(prop, Light, Vector3.zero, new Vector3(.54f, kind == "bowl" ? .09f : .04f, .54f));
                    Ball(prop, Wood, new Vector3(0, .08f, 0), new Vector3(.29f, .16f, .29f));
                    break;
                case "barrier":
                    Box(prop, Brass, new Vector3(0, .52f, 0), new Vector3(1.35f, .21f, .12f));
                    foreach (var x in new[] { -.50f, .50f })
                        Box(prop, Dark, new Vector3(x, .31f, 0), new Vector3(.11f, .62f, .38f));
                    break;
                case "water":
                    Cylinder(prop, Blue, Vector3.zero, new Vector3(.83f, .025f, .83f));
                    flash = Cylinder(prop, new Color(.56f, .88f, 1f, .55f), new Vector3(0, .025f, 0), Vector3.one * .25f);
                    break;
                case "lamp":
                    Box(prop, Dark, new Vector3(0, .43f, 0), new Vector3(.08f, .86f, .08f));
                    Ball(prop, Dark, new Vector3(0, .91f, 0), Vector3.one * .24f);
                    if (motion == "show") flash = Ball(prop, Light, new Vector3(0, 1.02f, 0), Vector3.one * .36f);
                    break;
                case "mystery":
                    Box(prop, Wood, new Vector3(0, .24f, 0), new Vector3(.83f, .48f, .64f));
                    detail = new GameObject("Lid hinge").transform;
                    detail.SetParent(prop, false);
                    detail.localPosition = new Vector3(0, .50f, -.32f);
                    Box(detail, Dark, new Vector3(0, 0, .32f), new Vector3(.87f, .10f, .68f));
                    flash = Ball(prop, Blue, new Vector3(0, .60f, 0), new Vector3(.38f, .25f, .38f));
                    break;
                case "crate":
                case "parcel":
                    Box(prop, Wood, new Vector3(0, .23f, 0), new Vector3(.60f, .46f, .44f));
                    Box(prop, Brass, new Vector3(0, .46f, 0), new Vector3(.13f, .025f, .44f));
                    break;
                case "marker":
                case "arrow":
                    if (motion is "pass" or "refuse") break;
                    Box(prop, Blue, new Vector3(0, .12f, 0), new Vector3(.55f, .09f, .10f));
                    var top = Box(prop, Blue, new Vector3(.25f, .12f, .10f), new Vector3(.28f, .09f, .10f));
                    var bottom = Box(prop, Blue, new Vector3(.25f, .12f, -.10f), new Vector3(.28f, .09f, .10f));
                    top.localRotation = Quaternion.Euler(0, -40, 0);
                    bottom.localRotation = Quaternion.Euler(0, 40, 0);
                    break;
            }
            if (flash) flash.gameObject.SetActive(false);
        }

        private Transform Box(Transform root, Color color, Vector3 pos, Vector3 scale) => Shape(PrimitiveType.Cube, root, color, pos, scale);
        private Transform Ball(Transform root, Color color, Vector3 pos, Vector3 scale) => Shape(PrimitiveType.Sphere, root, color, pos, scale);
        private Transform Cylinder(Transform root, Color color, Vector3 pos, Vector3 scale) => Shape(PrimitiveType.Cylinder, root, color, pos, scale);

        private Transform Shape(PrimitiveType type, Transform root, Color color, Vector3 pos, Vector3 scale)
        {
            var piece = GameObject.CreatePrimitive(type);
            piece.GetComponent<Collider>().enabled = false;
            Destroy(piece.GetComponent<Collider>());
            var renderer = piece.GetComponent<Renderer>();
            renderer.sharedMaterial = MaterialFor(color);
            renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            piece.transform.SetParent(root, false);
            piece.transform.localPosition = pos;
            piece.transform.localScale = scale;
            return piece.transform;
        }

        private Material MaterialFor(Color color)
        {
            if (!materials.TryGetValue(color, out var material))
            {
                material = new Material(propShader) { color = color };
                materials.Add(color, material);
            }
            return material;
        }

        private void RestoreActors()
        {
            if (head) head.localRotation = headRest;
            if (arm) arm.localRotation = armRest;
            if (forearm) forearm.localRotation = forearmRest;
            if (partnerHead) partnerHead.localRotation = partnerRest;
            head = arm = forearm = hand = partnerHead = null;
        }

        public void Clear()
        {
            if (usingPlazaLid) PosePlazaLid(0);
            usingPlazaLid = false;
            PoseCounterItems(0, 0);
            counterItems = null;
            RestoreActors();
            if (scene) { scene.gameObject.SetActive(false); Destroy(scene.gameObject); }
            scene = prop = detail = flash = null;
        }

        private void OnDestroy()
        {
            Clear();
            foreach (var material in materials.Values) Destroy(material);
        }
    }
}
