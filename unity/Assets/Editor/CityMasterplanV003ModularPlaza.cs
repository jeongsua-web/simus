using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>Creates an isolated v003 scene that uses independently exported plaza models.</summary>
public static class CityMasterplanV003ModularPlaza
{
    public const string PilotScene = "Assets/SIMUS/Scenes/city_masterplan_v003/Builds/CityMasterplan_v003_ModularPlaza.unity";
    private const string ModelFolder = "Assets/SIMUS/Art/maps/city_masterplan_v003_modular";
    private const string OriginalModel = "Assets/SIMUS/Scenes/city_masterplan_v003/models/SIMUS_City_Masterplan_v003_QualityPass.fbx";
    private static readonly string[] Modules = { "plaza_ground", "booth_info", "booth_food", "booth_game" };
    private const float PositionTolerance = .0001f;
    private const float AttributeTolerance = .001f;
    private const float BucketSize = .001f;

    private static string ReportDirectory => Environment.GetEnvironmentVariable("SIMUS_V003_MODULAR_REPORT_DIR") ?? "Logs/modular-plaza";

    [MenuItem("SIMUS/City Masterplan v003/Create modular plaza pilot")]
    public static void CreateAndAudit() => Create(false);

    [MenuItem("SIMUS/City Masterplan v003/Verify modular plaza baseline parity")]
    public static void VerifyBaseline() => Create(true);

    [MenuItem("SIMUS/City Masterplan v003/Build modular plaza pilot WebGL")]
    public static void BuildPilot()
    {
        if (!Create(false)) return;
        var output = Environment.GetEnvironmentVariable("SIMUS_V003_MODULAR_WEBGL_OUTPUT") ?? "Builds/city_masterplan_v003_modular_plaza";
        CityMasterplanV003LocalBuild.BuildScene(PilotScene, output, Path.Combine(ReportDirectory, "physics.json"));
    }

    private static bool Create(bool requireBaselineParity)
    {
        if (EditorApplication.isPlaying)
            throw new InvalidOperationException("Stop Play Mode before creating the modular plaza scene.");
        if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return false;

        var sourceHash = Hash(CityMasterplanV003LocalBuild.ScenePath);
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        var scene = EditorSceneManager.OpenScene(CityMasterplanV003LocalBuild.ScenePath);
        var filters = scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<MeshFilter>(true))
            .Where(filter => filter.sharedMesh != null && AssetDatabase.GetAssetPath(filter.sharedMesh) == OriginalModel)
            .ToLookup(filter => filter.name);
        var originalTransforms = scene.GetRootGameObjects().SelectMany(root => root.GetComponentsInChildren<Transform>(true))
            .ToDictionary(transform => transform, transform => transform.localToWorldMatrix);
        var totalColliders = 0;
        var modules = new JArray();
        var totalFilters = 0;

        foreach (var module in Modules)
        {
            var path = ModelFolder + "/" + module + ".fbx";
            var model = AssetDatabase.LoadAssetAtPath<GameObject>(path);
            if (model == null) throw new InvalidOperationException("Missing modular model: " + path);
            var modelFilters = model.GetComponentsInChildren<MeshFilter>(true);
            if (modelFilters.Length == 0) throw new InvalidOperationException("Module contains no meshes: " + path);
            var names = new HashSet<string>();
            var moduleFilters = 0;
            foreach (var imported in modelFilters)
            {
                if (!names.Add(imported.name)) throw new InvalidOperationException("Duplicate module object: " + imported.name);
                var matches = filters[imported.name].ToArray();
                if (matches.Length != 1) throw new InvalidOperationException("Expected one original object for " + imported.name + ", found " + matches.Length);
                var original = matches[0];
                var before = original.sharedMesh;
                var after = imported.sharedMesh;
                if (before.subMeshCount != after.subMeshCount)
                    throw new InvalidOperationException("Material slot count changed for " + imported.name);
                if (requireBaselineParity) VerifyMesh(before, after, imported.name);
                var renderer = original.GetComponent<Renderer>();
                var bounds = renderer != null ? renderer.bounds : default;
                original.sharedMesh = after;
                foreach (var collider in original.GetComponents<MeshCollider>())
                {
                    if (collider.sharedMesh != before) continue;
                    collider.sharedMesh = after;
                    totalColliders++;
                }
                if (requireBaselineParity && renderer != null &&
                    ((renderer.bounds.center - bounds.center).magnitude > PositionTolerance ||
                     (renderer.bounds.size - bounds.size).magnitude > PositionTolerance))
                    throw new InvalidOperationException("World renderer bounds changed for " + imported.name);
                moduleFilters++;
            }
            totalFilters += moduleFilters;
            modules.Add(new JObject {
                ["module"] = module, ["path"] = path, ["bytes"] = new FileInfo(path).Length,
                ["sha256"] = Hash(path), ["mesh_filters"] = moduleFilters
            });
        }

        foreach (var pair in originalTransforms)
            if (pair.Key.localToWorldMatrix != pair.Value)
                throw new InvalidOperationException("Scene transform changed: " + pair.Key.name);

        Directory.CreateDirectory(Path.GetDirectoryName(PilotScene));
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        if (!EditorSceneManager.SaveScene(scene, PilotScene, false))
            throw new InvalidOperationException("Could not save the generated modular plaza scene.");
        if (Hash(CityMasterplanV003LocalBuild.ScenePath) != sourceHash)
            throw new InvalidOperationException("The source scene changed during pilot generation.");
        Directory.CreateDirectory(ReportDirectory);
        CityMasterplanV003LocalBuild.AuditScene(PilotScene, Path.Combine(ReportDirectory, "physics.json"));
        var report = new JObject {
            ["passed"] = true, ["baseline_geometry_parity_checked"] = requireBaselineParity,
            ["source_scene"] = CityMasterplanV003LocalBuild.ScenePath, ["source_scene_sha256"] = sourceHash,
            ["pilot_scene"] = PilotScene, ["pilot_scene_sha256"] = Hash(PilotScene),
            ["mesh_filters_replaced"] = totalFilters, ["mesh_colliders_replaced"] = totalColliders,
            ["transforms_preserved"] = originalTransforms.Count, ["modules"] = modules,
            ["position_tolerance_m"] = PositionTolerance, ["attribute_tolerance"] = AttributeTolerance,
            ["physics_report"] = "physics.json"
        };
        File.WriteAllText(Path.Combine(ReportDirectory, "modular-plaza.json"), report.ToString() + "\n");
        Debug.Log("V003_MODULAR_PLAZA_PASS " + totalFilters + " mesh filters, " + totalColliders + " mesh colliders. " + ReportDirectory);
        return true;
    }

    private sealed class MeshData
    {
        public readonly Vector3[] Positions;
        public readonly Vector3[] Normals;
        public readonly Vector4[] Tangents;
        public readonly Color[] Colors;
        public readonly List<Vector4>[] UV = new List<Vector4>[8];

        public MeshData(Mesh mesh)
        {
            Positions = mesh.vertices;
            Normals = mesh.normals;
            Tangents = mesh.tangents;
            Colors = mesh.colors;
            for (var channel = 0; channel < UV.Length; channel++)
            {
                UV[channel] = new List<Vector4>();
                mesh.GetUVs(channel, UV[channel]);
            }
        }
    }

    private sealed class Triangle
    {
        public readonly int[] Indices;
        public bool Matched;
        public Triangle(int a, int b, int c) => Indices = new[] { a, b, c };
    }

    // FBX re-export can reorder vertices. Compare oriented triangles and their attributes per material slot.
    private static void VerifyMesh(Mesh before, Mesh after, string name)
    {
        var first = new MeshData(before);
        var second = new MeshData(after);
        RequireSamePresence(first.Normals.Length, second.Normals.Length, name, "normals");
        RequireSamePresence(first.Tangents.Length, second.Tangents.Length, name, "tangents");
        RequireSamePresence(first.Colors.Length, second.Colors.Length, name, "colors");
        for (var channel = 0; channel < first.UV.Length; channel++)
            RequireSamePresence(first.UV[channel].Count, second.UV[channel].Count, name, "UV" + channel);
        if (before.blendShapeCount != 0 || after.blendShapeCount != 0)
            throw new InvalidOperationException("Blend shapes require a dedicated comparison: " + name);

        for (var submesh = 0; submesh < before.subMeshCount; submesh++)
        {
            if (before.GetTopology(submesh) != MeshTopology.Triangles || after.GetTopology(submesh) != MeshTopology.Triangles)
                throw new InvalidOperationException("Expected triangle topology: " + name);
            var oldIndices = before.GetIndices(submesh);
            var newIndices = after.GetIndices(submesh);
            if (oldIndices.Length != newIndices.Length)
                throw new InvalidOperationException("Triangle count changed: " + name);
            var candidates = new Dictionary<Vector3Int, List<Triangle>>();
            for (var index = 0; index < newIndices.Length; index += 3)
            {
                var triangle = new Triangle(newIndices[index], newIndices[index + 1], newIndices[index + 2]);
                var key = Bucket(Centroid(second, triangle));
                if (!candidates.TryGetValue(key, out var list)) candidates[key] = list = new List<Triangle>();
                list.Add(triangle);
            }
            for (var index = 0; index < oldIndices.Length; index += 3)
            {
                var triangle = new Triangle(oldIndices[index], oldIndices[index + 1], oldIndices[index + 2]);
                var center = Bucket(Centroid(first, triangle));
                Triangle match = null;
                for (var x = -1; x <= 1 && match == null; x++)
                for (var y = -1; y <= 1 && match == null; y++)
                for (var z = -1; z <= 1 && match == null; z++)
                {
                    if (!candidates.TryGetValue(center + new Vector3Int(x, y, z), out var nearby)) continue;
                    match = nearby.FirstOrDefault(candidate => !candidate.Matched && Matches(first, triangle, second, candidate));
                }
                if (match == null)
                    throw new InvalidOperationException("Geometry, winding or vertex attributes changed for " + name + ", material slot " + submesh + ", triangle " + index / 3);
                match.Matched = true;
            }
        }
    }

    private static void RequireSamePresence(int before, int after, string name, string attribute)
    {
        if ((before == 0) != (after == 0))
            throw new InvalidOperationException(attribute + " channel presence changed for " + name);
    }

    private static bool Matches(MeshData first, Triangle oldTriangle, MeshData second, Triangle newTriangle)
    {
        for (var rotation = 0; rotation < 3; rotation++)
        {
            var matched = true;
            for (var corner = 0; corner < 3 && matched; corner++)
                matched = VertexMatches(first, oldTriangle.Indices[corner], second, newTriangle.Indices[(corner + rotation) % 3]);
            if (matched) return true;
        }
        return false;
    }

    private static bool VertexMatches(MeshData first, int a, MeshData second, int b)
    {
        if (Vector3.Distance(first.Positions[a], second.Positions[b]) > PositionTolerance) return false;
        if (first.Normals.Length > 0 && Vector3.Distance(first.Normals[a], second.Normals[b]) > AttributeTolerance) return false;
        if (first.Tangents.Length > 0 && Vector4.Distance(first.Tangents[a], second.Tangents[b]) > AttributeTolerance) return false;
        if (first.Colors.Length > 0 && Vector4.Distance(first.Colors[a], second.Colors[b]) > AttributeTolerance) return false;
        for (var channel = 0; channel < first.UV.Length; channel++)
            if (first.UV[channel].Count > 0 && Vector4.Distance(first.UV[channel][a], second.UV[channel][b]) > AttributeTolerance) return false;
        return true;
    }

    private static Vector3 Centroid(MeshData data, Triangle triangle) =>
        (data.Positions[triangle.Indices[0]] + data.Positions[triangle.Indices[1]] + data.Positions[triangle.Indices[2]]) / 3f;

    private static Vector3Int Bucket(Vector3 point) => new Vector3Int(
        Mathf.FloorToInt(point.x / BucketSize), Mathf.FloorToInt(point.y / BucketSize), Mathf.FloorToInt(point.z / BucketSize));

    private static string Hash(string path)
    {
        using var sha = SHA256.Create();
        return BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(path))).Replace("-", "").ToLowerInvariant();
    }
}
