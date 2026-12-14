using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using Newtonsoft.Json.Linq;
using Simus;
using Simus.City;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

// Local validation build. The reviewed scene and source Build Settings stay on disk.
public static class CityMasterplanV003LocalBuild
{
    public const string ScenePath = "Assets/SIMUS/Scenes/city_masterplan_v003/CityMasterplan_v003_EventPlaces.unity";
    public const string MapVersion = "city-masterplan-v003-local-v1";
    public const string PathVersion = "city-masterplan-v003-plaza30-v1";
    private const string CharacterPath = "Assets/SIMUS/Art/characters/modular_hairfix_v001/models/SIMUS_Modular_Character_Happiness_Animations.fbx";
    private const string ControllerPath = "Assets/SIMUS/Scenes/npc_follow_test/TestNpcWalk.controller";
    private const string TemporaryScene = "Assets/SIMUS/Scenes/city_masterplan_v003/CityMasterplan_v003_LocalRuntime.unity";
    private const float Speed = 1.4f;

    // Unity raycasts measured each waypoint on the stored v003 walking surface.
    private static readonly Vector3[] Points = {
        new Vector3(44.35f, .202832f, 65),
        new Vector3(44.35f, .301893f, 72),
        new Vector3(44.35f, .412014f, 79)
    };

    private static string ReportPath => Environment.GetEnvironmentVariable("SIMUS_V003_AUDIT_OUTPUT") ?? "Logs/v003-local-physics.json";

    private static Transform PrepareStreetLitter()
    {
        var papers = UnityEngine.Object.FindObjectsByType<MeshRenderer>(FindObjectsInactive.Include, FindObjectsSortMode.None)
            .Where(renderer => renderer.name.StartsWith("EVS_01_LoosePaper", StringComparison.Ordinal)).ToArray();
        if (papers.Length == 0) throw new InvalidOperationException("EVS_01 street litter meshes are missing.");
        var bounds = papers[0].bounds;
        foreach (var paper in papers) bounds.Encapsulate(paper.bounds);
        var cluster = new GameObject("SIMUS Street Litter").transform;
        // The v003 walking waypoint already includes the clearance above the pavement.
        cluster.position = new Vector3(bounds.center.x, bounds.min.y + .015f, bounds.center.z);
        foreach (var paper in papers)
        {
            GameObjectUtility.SetStaticEditorFlags(paper.gameObject, 0);
            paper.transform.SetParent(cluster, true);
            foreach (var collider in paper.GetComponentsInChildren<Collider>(true)) collider.enabled = false;
        }
        cluster.gameObject.SetActive(false);
        return cluster;
    }

    private static string Hash(string path)
    {
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(path))).Replace("-", "").ToLowerInvariant();
    }

    private static string Hierarchy(Transform transform)
    {
        return transform.parent == null ? transform.name : Hierarchy(transform.parent) + "/" + transform.name;
    }

    public static void Audit() => AuditScene(ScenePath, ReportPath);

    internal static void AuditScene(string scenePath, string reportPath)
    {
        var scene = EditorSceneManager.OpenScene(scenePath);
        Physics.SyncTransforms();
        var samples = new JArray();
        var blocked = new JArray();
        var passed = true;
        for (var leg = 0; leg < Points.Length - 1; leg++)
        {
            for (var index = 0; index <= 28; index++)
            {
                var point = Vector3.Lerp(Points[leg], Points[leg + 1], index / 28f);
                var hits = Physics.RaycastAll(point + Vector3.up * 2, Vector3.down, 4,
                        Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore)
                    .Where(hit => hit.normal.y > .5f)
                    .OrderBy(hit => Mathf.Abs(hit.point.y - point.y)).ToArray();
                var supported = hits.Length > 0 && Mathf.Abs(hits[0].point.y - point.y) < .3f;
                samples.Add(new JObject {
                    ["point"] = new JArray(point.x, point.y, point.z),
                    ["supported"] = supported,
                    ["surface"] = hits.Length > 0 ? Hierarchy(hits[0].transform) : null,
                    ["surface_y"] = hits.Length > 0 ? (double?)hits[0].point.y : null
                });
                if (!supported) passed = false;
                if (supported) point.y = hits[0].point.y + .02f;
                // Match NpcGrounding, keeping the capsule above the actual sloped floor.
                var overlaps = Physics.OverlapCapsule(point + Vector3.up * .38f,
                    point + Vector3.up * 1.45f, .28f, Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore);
                foreach (var collider in overlaps)
                {
                    blocked.Add(new JObject {
                        ["point"] = new JArray(point.x, point.y, point.z),
                        ["collider"] = Hierarchy(collider.transform)
                    });
                    passed = false;
                }
            }
        }
        var anchors = new JArray(scene.GetRootGameObjects()
            .SelectMany(root => root.GetComponentsInChildren<Transform>(true))
            .Where(transform => transform.name.StartsWith("FULL_EVENT_30_") || transform.name == "EVS_30")
            .Select(transform => new JObject {
                ["path"] = Hierarchy(transform),
                ["position"] = new JArray(transform.position.x, transform.position.y, transform.position.z)
            }));
        var distance = Points.Zip(Points.Skip(1), Vector3.Distance).Sum();
        var report = new JObject {
            ["source_scene"] = scenePath, ["source_scene_sha256"] = Hash(scenePath),
            ["map_version"] = MapVersion, ["path_version"] = PathVersion,
            ["passed"] = passed, ["samples"] = samples,
            ["blocking_capsule_overlaps"] = blocked, ["anchors"] = anchors,
            ["route_distance_m"] = distance, ["speed_mps"] = Speed,
            ["nominal_travel_seconds"] = distance / Speed
        };
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(reportPath)));
        File.WriteAllText(reportPath, report.ToString());
        Debug.Log("V003_LOCAL_PHYSICS " + passed + " " + reportPath);
        if (!passed) throw new InvalidOperationException("Representative route failed physical audit. Inspect the JSON report.");
    }

    private static void ConfigureCafe(WebCityBridge bridge, V003ChoiceReactions reactions)
    {
        MeshRenderer Find(string name) => GameObject.Find(name).GetComponent<MeshRenderer>();

        bridge.cafeEntrance = GameObject.Find("FULL_EVENT_08_START").transform;
        bridge.cafeChangeTray = Find("EVS_08_ChangeTray");
        bridge.cafeCupTray = Find("EVS_15_CupChoiceTray");

        var top = Find("SET_CAFE_CounterTop").bounds;
        var change = bridge.cafeChangeTray.bounds;
        // Fit the authored tray and its loose change onto the visible countertop.
        var clearance = change.extents + Vector3.one * .10f;
        var center = change.center;
        var seated = new Vector3(
            Mathf.Clamp(center.x, top.min.x + clearance.x, top.max.x - clearance.x),
            top.max.y + change.extents.y + .012f,
            Mathf.Clamp(center.z, top.min.z + clearance.z, top.max.z - clearance.z));
        bridge.cafeChangeTray.transform.parent.position += seated - center;

        var handle = Find("EVS_15_Cup_Handle");
        var cups = new[] { Find("EVS_15_Cup"), Find("EVS_15_Cup.001") }
            .OrderBy(cup => (cup.bounds.center - handle.bounds.center).sqrMagnitude).ToArray();
        var lids = new[] { Find("EVS_15_Cup_Lid"), Find("EVS_15_Cup_Lid.001") }
            .OrderBy(lid => (lid.bounds.center - cups[0].bounds.center).sqrMagnitude).ToArray();
        reactions.cafeMoney = Find("EVS_08_LoosePaper");
        reactions.cafeMug = new[] { cups[0], lids[0], handle };
        reactions.cafeCup = new[] { cups[1], lids[1] };
        foreach (var piece in reactions.cafeMug.Concat(reactions.cafeCup).Append(reactions.cafeMoney))
            GameObjectUtility.SetStaticEditorFlags(piece.gameObject, 0);
    }

    private static GameObject CreateParticipantTemplate()
    {
        var character = AssetDatabase.LoadAssetAtPath<GameObject>(CharacterPath);
        if (character == null) throw new InvalidOperationException("Validated Happiness character FBX is missing.");
        var template = new GameObject("SIMUS animated participant template");
        var model = (GameObject)PrefabUtility.InstantiatePrefab(character);
        model.transform.SetParent(template.transform, false);
        CitizenCharacterAppearance.Apply(template, "npc_01");
        var renderers = model.GetComponentsInChildren<Renderer>();
        var bounds = renderers[0].bounds;
        foreach (var renderer in renderers) bounds.Encapsulate(renderer.bounds);
        model.transform.localScale *= 1.7f / bounds.size.y;
        bounds = renderers[0].bounds;
        foreach (var renderer in renderers) bounds.Encapsulate(renderer.bounds);
        model.transform.position -= new Vector3(bounds.center.x, bounds.min.y, bounds.center.z);
        // Use the same Humanoid axis correction as the existing follow setup.
        model.transform.localRotation = Quaternion.identity;
        var animator = model.GetComponent<Animator>();
        if (animator == null) animator = model.AddComponent<Animator>();
        animator.avatar = AssetDatabase.LoadAllAssetsAtPath(CharacterPath).OfType<Avatar>().FirstOrDefault();
        animator.runtimeAnimatorController = AssetDatabase.LoadAssetAtPath<RuntimeAnimatorController>(ControllerPath);
        if (animator.avatar == null || animator.runtimeAnimatorController == null)
            throw new InvalidOperationException("Humanoid avatar/walking controller missing.");
        animator.applyRootMotion = false;
        template.SetActive(false);
        return template;
    }

    private static GameObject CreateEncounterTemplate(string assetFolder, string modelName, string controllerName, float height)
    {
        var folder = "Assets/SIMUS/Art/characters/" + assetFolder;
        var modelPath = folder + "/models/" + modelName + ".fbx";
        // A hydrated importer remap can otherwise retain a cached null material
        // from an earlier incomplete validation checkout.
        AssetDatabase.ImportAsset(modelPath, ImportAssetOptions.ForceUpdate);
        var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(modelPath);
        var controller = AssetDatabase.LoadAssetAtPath<RuntimeAnimatorController>(folder + "/animations/" + controllerName + ".controller");
        if (prefab == null || controller == null) throw new InvalidOperationException("Missing encounter model or controller for " + assetFolder);
        var root = new GameObject("SIMUS " + assetFolder);
        var visual = new GameObject("Encounter visual axes").transform;
        visual.SetParent(root.transform, false);
        var model = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
        model.transform.SetParent(visual, false);
        var animator = model.GetComponent<Animator>();
        if (animator == null) animator = model.AddComponent<Animator>();
        if (animator.avatar == null) animator.avatar = AssetDatabase.LoadAllAssetsAtPath(modelPath).OfType<Avatar>().FirstOrDefault();
        animator.runtimeAnimatorController = controller;
        animator.applyRootMotion = false;
        animator.Rebind();
        animator.Update(0);
        if (animator.avatar != null && animator.avatar.isHuman)
        {
            var upright = root.AddComponent<EncounterUpright>();
            upright.visual = visual;
            upright.animator = animator;
            var bodyUp = animator.GetBoneTransform(HumanBodyBones.Head).position -
                animator.GetBoneTransform(HumanBodyBones.LeftFoot).position;
            // Correct only a horizontal rig axis, preserving the authored pose.
            // The extra parent is outside the Animator's bindings and survives Rebind.
            if (Mathf.Abs(bodyUp.y) < bodyUp.magnitude * .5f)
            {
                var axis = Mathf.Abs(bodyUp.z) >= Mathf.Abs(bodyUp.x)
                    ? Vector3.forward * Mathf.Sign(bodyUp.z) : Vector3.right * Mathf.Sign(bodyUp.x);
                visual.localRotation = Quaternion.FromToRotation(axis, Vector3.up);
            }
        }
        var bounds = AnimatedBounds(model);
        visual.localScale *= height / bounds.size.y;
        bounds = AnimatedBounds(model);
        visual.position -= new Vector3(bounds.center.x, bounds.min.y, bounds.center.z);
        root.SetActive(false);
        return root;
    }

    private static Bounds AnimatedBounds(GameObject model)
    {
        var result = new Bounds();
        var initialized = false;
        foreach (var renderer in model.GetComponentsInChildren<Renderer>())
        {
            if (renderer is SkinnedMeshRenderer skin)
            {
                var mesh = new Mesh();
                skin.BakeMesh(mesh);
                foreach (var vertex in mesh.vertices)
                {
                    var point = skin.transform.TransformPoint(vertex);
                    if (!initialized) { result = new Bounds(point, Vector3.zero); initialized = true; }
                    else result.Encapsulate(point);
                }
                UnityEngine.Object.DestroyImmediate(mesh);
            }
            else if (!initialized) { result = renderer.bounds; initialized = true; }
            else result.Encapsulate(renderer.bounds);
        }
        if (!initialized || result.size.y <= .001f) throw new InvalidOperationException("Encounter model has no measurable animated height.");
        return result;
    }

    public static void AuditTraffic()
    {
        var scene = EditorSceneManager.OpenScene(ScenePath);
        V003Traffic.Create(scene).AuditRoutes();
    }

    public static void Build() => BuildScene(ScenePath,
        Environment.GetEnvironmentVariable("SIMUS_V003_WEBGL_OUTPUT") ?? "Builds/city_masterplan_v003_local", ReportPath);

    internal static void BuildScene(string scenePath, string output, string reportPath)
    {
        AuditScene(scenePath, reportPath);
        if (!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.WebGL, BuildTarget.WebGL))
            throw new InvalidOperationException("Install Unity 6000.3.24f1 Web Build Support.");
        var scene = EditorSceneManager.GetActiveScene();
        // Web deployments must poll their own origin, never a desktop localhost port.
        foreach (var poller in UnityEngine.Object.FindObjectsByType<CityStatePoller>(FindObjectsSortMode.None))
        {
            var settings = new SerializedObject(poller);
            settings.FindProperty("serverBaseUrl").stringValue = "";
            settings.ApplyModifiedPropertiesWithoutUndo();
        }
        foreach (var camera in UnityEngine.Object.FindObjectsByType<Camera>(FindObjectsSortMode.None))
            camera.enabled = false;
        var cameraObject = new GameObject("Local participant camera");
        cameraObject.tag = "MainCamera";
        cameraObject.AddComponent<Camera>().farClipPlane = 1500;
        foreach (var listener in UnityEngine.Object.FindObjectsByType<AudioListener>(FindObjectsSortMode.None))
            listener.enabled = false;
        var follow = cameraObject.AddComponent<CityPreviewCamera>();
        follow.previewControls = false;
        follow.followSize = 9;
        follow.followPitch = 45;
        follow.followYaw = -35;
        follow.target = Points[0];
        follow.overviewTarget = Points[0];
        follow.overviewSize = 9;
        follow.smoothFollowTransitions = true;
        // Keep facades solid, including while following a participant.
        follow.enableBuildingTransparency = false;
        follow.contextBuildingFade = false;
        follow.avoidOpaqueBuildingOcclusion = true;
        follow.occlusionShader = null;
        var bridge = new GameObject("SIMUS Web Bridge").AddComponent<WebCityBridge>();
        bridge.mapVersion = MapVersion;
        bridge.followCamera = follow;
        bridge.npcTemplate = CreateParticipantTemplate();
        bridge.childTemplate = CreateEncounterTemplate("crying_child_v001", "SIMUS_NPC_CryingChild", "CryingChild", 1.06f);
        bridge.carrierTemplate = CreateEncounterTemplate("heavy_carrier_v001", "SIMUS_NPC_HeavyCarrier", "HeavyCarrier", 1.7f);
        bridge.catTemplate = CreateEncounterTemplate("tuxedo_cat_v001", "SIMUS_Cat_Tuxedo", "SIMUS_Cat_Tuxedo", .35f);
        bridge.streetLitter = PrepareStreetLitter();
        bridge.choiceReactions = bridge.gameObject.AddComponent<V003ChoiceReactions>();
        var reactions = bridge.choiceReactions;
        ConfigureCafe(bridge, reactions);
        reactions.propShader = Shader.Find("Sprites/Default");
        reactions.plazaLid = GameObject.Find("EVS_30_MYSTERY_CRATE_LID_PANEL").GetComponent<MeshRenderer>();
        reactions.plazaInterior = GameObject.Find("EVS_30_CRATE_INNER_GLOW_PANEL").GetComponent<MeshRenderer>();
        reactions.plazaHinges = new[] { "-0.25", "0.25" }
            .Select(side => GameObject.Find("EVS_30_MYSTERY_CRATE_HINGE_" + side).GetComponent<MeshRenderer>()).ToArray();
        reactions.plazaLidPieces = new[] { "MYSTERY_CRATE_LID_PANEL", "MYSTERY_CRATE_LID_RIM",
            "HINGE_LID_LEAF_-0.25", "HINGE_LID_LEAF_0.25" }
            .Select(name => GameObject.Find("EVS_30_" + name).transform).ToArray();
        foreach (var piece in reactions.plazaLidPieces)
            GameObjectUtility.SetStaticEditorFlags(piece.gameObject, 0);
        var eventStaging = Environment.GetEnvironmentVariable("SIMUS_V003_EVENT_STAGING") != "0";
        if (File.Exists(TemporaryScene)) throw new InvalidOperationException("Temporary scene exists. Refusing overwrite.");
        var waitingControllerPath = AssetDatabase.GenerateUniqueAssetPath("Assets/V003CitizenWaiting.controller");
        var interactionControllerPath = eventStaging
            ? AssetDatabase.GenerateUniqueAssetPath("Assets/V003CitizenInteraction.controller") : null;
        var oldTemplate = PlayerSettings.WebGL.template;
        var oldCompression = PlayerSettings.WebGL.compressionFormat;
        var oldInitialMemory = PlayerSettings.WebGL.initialMemorySize;
        var oldMaximumMemory = PlayerSettings.WebGL.maximumMemorySize;
        var oldGrowthMode = PlayerSettings.WebGL.memoryGrowthMode;
        var oldRunInBackground = PlayerSettings.runInBackground;
        try
        {
            var waitingClip = AssetDatabase.LoadAllAssetsAtPath(CharacterPath).OfType<AnimationClip>()
                .Single(clip => clip.name == "NEUTRAL_IDLE");
            var waiting = UnityEditor.Animations.AnimatorController.CreateAnimatorControllerAtPathWithClip(waitingControllerPath, waitingClip);
            var music = bridge.gameObject.AddComponent<V003ParkMusic>();
            music.speakerBody = GameObject.Find("EVS_06_SpeakerBody").GetComponent<MeshRenderer>();
            music.speakerDriver = GameObject.Find("EVS_06_SpeakerDriver").GetComponent<MeshRenderer>();
            music.idleController = waiting;
            music.effectShader = Shader.Find("Sprites/Default");
            bridge.parkMusic = music;
            if (eventStaging)
            {
                var interactionClip = AssetDatabase.LoadAllAssetsAtPath(CharacterPath).OfType<AnimationClip>()
                    .Single(clip => clip.name == "Interact");
                var interaction = UnityEditor.Animations.AnimatorController.CreateAnimatorControllerAtPathWithClip(
                    interactionControllerPath, waitingClip);
                var machine = interaction.layers[0].stateMachine;
                var idle = machine.defaultState;
                var gesture = machine.AddState("Interact");
                gesture.motion = interactionClip;
                var begin = idle.AddTransition(gesture, true);
                begin.exitTime = .96f;
                begin.duration = .1f;
                var end = gesture.AddTransition(idle, true);
                end.exitTime = .98f;
                end.duration = .13f;
                CityMasterplanV003EventStaging.Apply(bridge.npcTemplate, waiting, interaction);
            }
            EditorSceneManager.SaveScene(scene, TemporaryScene);
            PlayerSettings.WebGL.template = "PROJECT:simus_city";
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
            // The city must initialize inside the WASM heap before scene buffers can grow it.
            PlayerSettings.WebGL.initialMemorySize = 512;
            PlayerSettings.WebGL.maximumMemorySize = 2048;
            PlayerSettings.WebGL.memoryGrowthMode = WebGLMemoryGrowthMode.Geometric;
            // DOM event buttons live outside the iframe and can take its input focus.
            // Explicit VISIBILITY messages still suspend hidden-page polling/rendering.
            PlayerSettings.runInBackground = true;
            var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
                scenes = new[] { TemporaryScene }, locationPathName = output,
                target = BuildTarget.WebGL, options = BuildOptions.None
            });
            if (result.summary.result != BuildResult.Succeeded)
                throw new InvalidOperationException("v003 WebGL build failed.");
            File.WriteAllText(Path.Combine(output, "build.json"), new JObject {
                ["kind"] = "city-masterplan-v003-local-session", ["protocol_version"] = 1,
                ["map_version"] = MapVersion, ["path_versions"] = new JArray(PathVersion),
                ["source_scene_sha256"] = Hash(scenePath), ["npc_motion_enabled"] = true,
                ["route_validation_status"] = "unity_physics_passed", ["exhibition_ready"] = false,
                ["initial_memory_mb"] = 512, ["maximum_memory_mb"] = 2048,
                ["memory_growth"] = "geometric", ["run_in_background"] = true,
                ["building_transparency"] = false, ["opaque_camera_avoidance"] = true,
                ["event_walks"] = true, ["traffic_enabled"] = true, ["park_music"] = true,
                ["event_staging"] = eventStaging, ["choice_reactions"] = true
            }.ToString());
        }
        finally
        {
            PlayerSettings.WebGL.template = oldTemplate;
            PlayerSettings.WebGL.compressionFormat = oldCompression;
            PlayerSettings.WebGL.initialMemorySize = oldInitialMemory;
            PlayerSettings.WebGL.maximumMemorySize = oldMaximumMemory;
            PlayerSettings.WebGL.memoryGrowthMode = oldGrowthMode;
            PlayerSettings.runInBackground = oldRunInBackground;
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
            AssetDatabase.DeleteAsset(TemporaryScene);
            AssetDatabase.DeleteAsset(waitingControllerPath);
            if (interactionControllerPath != null) AssetDatabase.DeleteAsset(interactionControllerPath);
        }
    }
}
