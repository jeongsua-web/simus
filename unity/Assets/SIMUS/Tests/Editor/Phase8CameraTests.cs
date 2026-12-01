using System;
using System.Reflection;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor.SceneManagement;
using UnityEditor;
using NUnit.Framework;
using UnityEngine;

namespace Simus.City.Tests
{
    // Regression for the scene-opt-in context reveal lifecycle; no city asset mutation.
    public class Phase8CameraTests
    {
        static Type RuntimeType(string name) => Type.GetType("Simus." + name + ", Assembly-CSharp", true);

        [Test]
        public void ContextFadeIsOptInForExistingCameraScenes()
        {
            var host = new GameObject("phase8-camera-default", typeof(Camera));
            try
            {
                var type = RuntimeType("CityPreviewCamera");
                var camera = host.AddComponent(type);
                Assert.That(type.GetField("contextBuildingFade").GetValue(camera), Is.EqualTo(false));
                Assert.That(type.GetField("avoidOpaqueBuildingOcclusion").GetValue(camera), Is.EqualTo(false));
            }
            finally { UnityEngine.Object.DestroyImmediate(host); }
        }

        [TestCase(false)]
        [TestCase(true)]
        public void OpaqueBuildingRaisesCameraWithoutChangingItsMaterial(bool thinRoof)
        {
            var host = new GameObject("opaque-camera", typeof(Camera));
            var wall = GameObject.CreatePrimitive(PrimitiveType.Cube);
            try
            {
                wall.transform.position = thinRoof ? new Vector3(0, 10, -10) : new Vector3(0, 6, -6);
                wall.transform.localScale = thinRoof ? new Vector3(6, .25f, 6) : new Vector3(6, 12, 4);
                var material = wall.GetComponent<Renderer>().sharedMaterial;
                var type = RuntimeType("CityPreviewCamera");
                var camera = host.AddComponent(type);
                type.GetField("pitch", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(camera, 45f);
                type.GetField("yaw", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(camera, 0f);
                Physics.SyncTransforms();
                var method = type.GetMethod("UnobstructedFollowPitch", BindingFlags.Instance | BindingFlags.NonPublic);
                var raised = (float)method.Invoke(camera, new object[] { Vector3.up });
                Assert.That(raised, Is.GreaterThan(45f).And.LessThanOrEqualTo(90f));
                Assert.That(wall.GetComponent<Renderer>().sharedMaterial, Is.SameAs(material));
                wall.transform.position = new Vector3(50, 6, -6);
                Physics.SyncTransforms();
                Assert.That((float)method.Invoke(camera, new object[] { Vector3.up }), Is.EqualTo(45f));
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(host);
                UnityEngine.Object.DestroyImmediate(wall);
            }
        }

        [Test]
        public void V003CafeCameraDetectsTheActualOpaqueRoof()
        {
            var routesPath = Path.GetFullPath(Path.Combine(Application.dataPath, "../../web/src/lib/routes/data/v003-event-routes.json"));
            if (!File.Exists(routesPath)) routesPath = Path.GetFullPath(Path.Combine(Application.dataPath, "../Logs/v003-event-routes.json"));
            var routes = JObject.Parse(File.ReadAllText(routesPath));
            var points = (JArray)routes["routes"]["EXHIBITION_08"]["points"];
            var point = (JArray)points[points.Count - 1];
            var center = new Vector3((float)point[0], (float)point[1] + 1, (float)point[2]);
            EditorSceneManager.OpenScene("Assets/SIMUS/Scenes/city_masterplan_v003/CityMasterplan_v003_EventPlaces.unity");
            var host = new GameObject("v003-roof-camera", typeof(Camera));
            try
            {
                var type = RuntimeType("CityPreviewCamera");
                var camera = host.AddComponent(type);
                type.GetField("pitch", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(camera, 45f);
                type.GetField("yaw", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(camera, -35f);
                Physics.SyncTransforms();
                var method = type.GetMethod("UnobstructedFollowPitch", BindingFlags.Instance | BindingFlags.NonPublic);
                var direction = -(Quaternion.Euler(45, -35, 0) * Vector3.forward);
                var hits = Physics.RaycastAll(center, direction, 360, ~0, QueryTriggerInteraction.Ignore);
                var diagnostics = string.Join("; ", hits.Select(hit => hit.transform.name + " layer=" + hit.transform.gameObject.layer +
                    " renderer=" + (hit.collider.GetComponent<Renderer>() != null) + " y=" + hit.point.y));
                Assert.That((float)method.Invoke(camera, new object[] { center }), Is.GreaterThan(45f),
                    "The saved v003 cafe roof must raise the follow angle. Physics hits: " + diagnostics);
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(host);
                EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
            }
        }

        [TestCase("crying_child_v001", "SIMUS_NPC_CryingChild", "CryingChild", 1.06f)]
        [TestCase("heavy_carrier_v001", "SIMUS_NPC_HeavyCarrier", "HeavyCarrier", 1.7f)]
        public void AnimatedHumanoidEncounterStaysUpright(string folder, string model, string controller, float height)
        {
            var builder = Type.GetType("CityMasterplanV003LocalBuild, Assembly-CSharp-Editor", true);
            var create = builder.GetMethod("CreateEncounterTemplate", BindingFlags.Static | BindingFlags.NonPublic);
            var actor = (GameObject)create.Invoke(null, new object[] { folder, model, controller, height });
            try
            {
                actor.SetActive(true);
                var animator = actor.GetComponentInChildren<Animator>();
                Assert.That(animator.avatar.isHuman, Is.True);
                animator.Rebind();
                foreach (var delta in new[] { 0f, .5f, 1f })
                {
                    animator.Update(delta);
                    var head = animator.GetBoneTransform(HumanBodyBones.Head).position;
                    var foot = animator.GetBoneTransform(HumanBodyBones.LeftFoot).position;
                    Assert.That(head.y - foot.y, Is.GreaterThan(height * .5f), "Animated head must stay above the feet");
                    var measure = builder.GetMethod("AnimatedBounds", BindingFlags.Static | BindingFlags.NonPublic);
                    var bounds = (Bounds)measure.Invoke(null, new object[] { actor });
                    Assert.That(bounds.size.y, Is.GreaterThan(Mathf.Max(bounds.size.x, bounds.size.z)),
                        "The baked visible humanoid mesh must also stand upright");
                }
            }
            finally { UnityEngine.Object.DestroyImmediate(actor); }
        }

        [TestCase("crying_child_v001", "SIMUS_NPC_CryingChild", "CryingChild", 1.06f)]
        [TestCase("heavy_carrier_v001", "SIMUS_NPC_HeavyCarrier", "HeavyCarrier", 1.7f)]
        [TestCase("tuxedo_cat_v001", "SIMUS_Cat_Tuxedo", "SIMUS_Cat_Tuxedo", .35f)]
        public void EncounterMaterialsResolveWithoutErrorShader(string folder, string model, string controller, float height)
        {
            var builder = Type.GetType("CityMasterplanV003LocalBuild, Assembly-CSharp-Editor", true);
            var create = builder.GetMethod("CreateEncounterTemplate", BindingFlags.Static | BindingFlags.NonPublic);
            var actor = (GameObject)create.Invoke(null, new object[] { folder, model, controller, height });
            try
            {
                var renderers = actor.GetComponentsInChildren<Renderer>(true);
                Assert.That(renderers.Length, Is.GreaterThan(0));
                foreach (var renderer in renderers)
                    foreach (var material in renderer.sharedMaterials)
                    {
                        Assert.That(material, Is.Not.Null, renderer.name + " material is missing");
                        Assert.That(material.shader, Is.Not.Null);
                        Assert.That(material.shader.name, Is.Not.EqualTo("Hidden/InternalErrorShader"));
                    }
            }
            finally { UnityEngine.Object.DestroyImmediate(actor); }
        }

        [TestCase("crying_child_v001", "SIMUS_NPC_CryingChild", "CryingChild", 1.06f)]
        [TestCase("heavy_carrier_v001", "SIMUS_NPC_HeavyCarrier", "HeavyCarrier", 1.7f)]
        [TestCase("tuxedo_cat_v001", "SIMUS_Cat_Tuxedo", "SIMUS_Cat_Tuxedo", .35f)]
        public void EncounterTemplateRetainsControllerAfterSceneReload(string folder, string model, string controller, float height)
        {
            var path = "Assets/__SIMUS_EncounterTest_" + Guid.NewGuid().ToString("N") + ".unity";
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
            try
            {
                var builder = Type.GetType("CityMasterplanV003LocalBuild, Assembly-CSharp-Editor", true);
                var create = builder.GetMethod("CreateEncounterTemplate", BindingFlags.Static | BindingFlags.NonPublic);
                var actor = (GameObject)create.Invoke(null, new object[] { folder, model, controller, height });
                Assert.That(EditorSceneManager.SaveScene(actor.scene, path), Is.True);
                var scene = EditorSceneManager.OpenScene(path);
                var loaded = scene.GetRootGameObjects().Single(go => go.name == "SIMUS " + folder);
                loaded.SetActive(true);
                var animator = loaded.GetComponentInChildren<Animator>();
                Assert.That(animator.runtimeAnimatorController, Is.Not.Null, "Controller must survive the build scene reload");
                animator.Rebind();
                animator.Update(.5f);
                if (animator.avatar.isHuman)
                {
                    var clone = UnityEngine.Object.Instantiate(loaded);
                    var correction = clone.GetComponent(RuntimeType("EncounterUpright"));
                    Assert.That(correction, Is.Not.Null);
                    var visual = (Transform)correction.GetType().GetField("visual").GetValue(correction);
                    visual.rotation = Quaternion.Euler(90, 35, 0) * visual.rotation;
                    correction.GetType().GetMethod("LateUpdate", BindingFlags.Instance | BindingFlags.NonPublic).Invoke(correction, null);
                    var cloneAnimator = clone.GetComponentInChildren<Animator>();
                    Assert.That(cloneAnimator.GetBoneTransform(HumanBodyBones.Head).position.y -
                        cloneAnimator.GetBoneTransform(HumanBodyBones.LeftFoot).position.y, Is.GreaterThan(height * .5f),
                        "Activated scene clones must recover from horizontal runtime root axes");
                    UnityEngine.Object.DestroyImmediate(clone);
                    var head = animator.GetBoneTransform(HumanBodyBones.Head).position;
                    var foot = animator.GetBoneTransform(HumanBodyBones.LeftFoot).position;
                    Assert.That(head.y - foot.y, Is.GreaterThan(height * .5f));
                }
            }
            finally
            {
                EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
                AssetDatabase.DeleteAsset(path);
            }
        }

        [Test]
        public void DisablingRevealRestoresVisibilityAndPreservesOtherPropertyBlockValues()
        {
            WithReveal((type, component, renderer, original) =>
            {
                var block = new MaterialPropertyBlock();
                block.SetFloat("_SimusContextVisibility", .12f);
                block.SetFloat("_Phase8TestUnrelatedProperty", .37f);
                renderer.SetPropertyBlock(block);
                type.GetMethod("OnDisable", BindingFlags.Instance | BindingFlags.NonPublic).Invoke(component, null);
                renderer.GetPropertyBlock(block);
                Assert.That(block.GetFloat("_SimusContextVisibility"), Is.EqualTo(1));
                Assert.That(block.GetFloat("_Phase8TestUnrelatedProperty"), Is.EqualTo(.37f));
            });
        }

        [Test]
        public void RevealShaderDefaultsToOpaqueContextForExistingScenes()
        {
            var shader = Shader.Find("SIMUS/NPC Reveal");
            Assert.That(shader, Is.Not.Null);
            var material = new Material(shader);
            try { Assert.That(material.GetFloat("_SimusContextVisibility"), Is.EqualTo(1)); }
            finally { UnityEngine.Object.DestroyImmediate(material); }
        }

        static void WithReveal(Action<Type, Component, Renderer, Material> test)
        {
            var host = new GameObject("phase8-reveal-camera", typeof(Camera));
            var city = new GameObject("phase8-test-city");
            var campus = new GameObject("06_CampusBuildings_14");
            campus.transform.SetParent(city.transform);
            var building = new GameObject("phase8-test-building");
            building.transform.SetParent(campus.transform);
            var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube.transform.SetParent(building.transform);
            var original = new Material(Shader.Find("Standard"));
            Component component = null;
            try
            {
                var renderer = cube.GetComponent<Renderer>();
                renderer.sharedMaterial = original;
                var type = RuntimeType("NpcOcclusionReveal");
                component = host.AddComponent(type);
                var shader = Shader.Find("SIMUS/NPC Reveal");
                Assert.That(shader, Is.Not.Null);
                type.GetMethod("Initialize").Invoke(component, new object[] { shader, city.transform });
                test(type, component, renderer, original);
            }
            finally
            {
                // Runtime component uses deferred Destroy for runtime-only material copies.
                // Dispose those temporary copies explicitly when running the fixture in EditMode.
                if (component != null)
                {
                    var copies = (System.Collections.IList)component.GetType().GetField("copies", BindingFlags.Instance | BindingFlags.NonPublic).GetValue(component);
                    foreach (Material copy in copies) UnityEngine.Object.DestroyImmediate(copy);
                    copies.Clear();
                }
                UnityEngine.Object.DestroyImmediate(host);
                UnityEngine.Object.DestroyImmediate(city);
                UnityEngine.Object.DestroyImmediate(original);
            }
        }
    }
}
