using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using Simus.QualityPass;
using Simus.StateDensity;
using UnityEditor.Media;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

public static class SimusResultVideo
{
    const string Scene = "Assets/SIMUS/Scenes/city_masterplan_v003/CityMasterplan_v003_EventPlaces.unity";
    const int Width = 960, Height = 540, Fps = 24;
    static readonly string[] Stats = { "HAP", "SAF", "CLN", "POL" };
    static readonly string[] Keys = { "happiness", "safety", "cleanliness", "pollution" };
    sealed class Shot
    {
        public readonly Vector3 From, To, Focus;
        public readonly Quaternion? Rotation;
        public readonly float OrthoSize, Fov;
        public readonly int Frames;

        public Shot(Vector3 from, Vector3 to, Vector3 focus, Quaternion? rotation, float orthoSize, float fov, int frames)
        {
            From = from;
            To = to;
            Focus = focus;
            Rotation = rotation;
            OrthoSize = orthoSize;
            Fov = fov;
            Frames = frames;
        }
    }

    public static void Render()
    {
        var args = Environment.GetCommandLineArgs();
        var index = Array.IndexOf(args, "-simusVideoJob");
        if (index < 0 || index + 1 >= args.Length) throw new ArgumentException("Missing result video job.");
        var job = JObject.Parse(File.ReadAllText(args[index + 1]));
        var output = job.Value<string>("output");
        if (!Path.IsPathFullyQualified(output) || Path.GetExtension(output) != ".mp4")
            throw new ArgumentException("Expected an absolute MP4 output path.");
        EditorSceneManager.OpenScene(Scene);
        var quality = Object.FindObjectsByType<QualityCityStateVisuals>(FindObjectsSortMode.None);
        var density = Object.FindObjectsByType<CityStateDensity>(FindObjectsSortMode.None);
        var bindings = quality.SelectMany(v => v.slots.SelectMany(s => s.target_objects.Select(o => (s.stat_type, s.slot_id, o, s.notes))))
            .Concat(density.SelectMany(v => v.bindings.SelectMany(b => b.targets.Select(o => (b.stat, b.id, o, (string)null)))))
            .Where(b => b.o && Array.IndexOf(Stats, b.Item1) >= 0)
            .OrderBy(b => b.Item2, StringComparer.Ordinal).ToArray();
        if (bindings.Length == 0) throw new InvalidOperationException("No authored city state bindings available.");

        float?[] initial = Keys.Select(key => job.Value<float?>("initial_" + key)).ToArray();
        float?[] final = Keys.Select(key => job.Value<float?>(key)).ToArray();
        if (final.Take(3).Any(value => !value.HasValue || !float.IsFinite(value.Value)))
            throw new InvalidOperationException("Missing final city stats.");

        void Apply(float?[] values)
        {
            float Value(int i) => Mathf.Clamp(values[i] ?? 50, 0, 100);
            foreach (var visual in density) visual.SetPreview(Value(0), Value(1), Value(2), Value(3));
            foreach (var visual in quality) visual.SetPreview(Value(0), Value(1), Value(2), Value(3));
            if (!values[3].HasValue)
                foreach (var binding in bindings.Where(b => b.Item1 == "POL")) binding.o.SetActive(false);
        }

        Apply(initial);
        var before = bindings.Select(b => b.o).Where(o => o.activeInHierarchy).ToHashSet();
        Apply(final);
        Physics.SyncTransforms();
        var targets = bindings.Where(b => b.Item4?.StartsWith("planned:", StringComparison.Ordinal) != true)
            .Select(b => (Stat: b.Item1, Id: b.Item2, Object: b.o,
            Changed: before.Contains(b.o) != b.o.activeInHierarchy)).ToArray();
        var cameras = Object.FindObjectsByType<Camera>(FindObjectsInactive.Include, FindObjectsSortMode.None);
        var campus = cameras.FirstOrDefault(c => c.name == "CAM_Campus")
            ?? throw new InvalidOperationException("Missing campus camera.");
        var camera = new GameObject("Result Video Camera").AddComponent<Camera>();
        camera.CopyFrom(campus);
        camera.enabled = false;
        var campusSide = campus.transform.right * 2;
        var campusStart = campus.transform.position;
        var campusEnd = campusStart + campusSide;
        var campusSize = campus.orthographic ? campus.orthographicSize : 0;
        Shot CampusShot(Vector3 from, Vector3 to) =>
            new Shot(from, to, Vector3.zero, campus.transform.rotation, campusSize, campus.fieldOfView, Fps);
        var shots = new List<Shot> { CampusShot(campusStart, campusEnd) };
        var used = new List<Vector3>();
        foreach (int i in Enumerable.Range(0, Stats.Length)
            .OrderByDescending(i => targets.Any(t => t.Stat == Stats[i] && t.Changed))
            .ThenByDescending(i => Mathf.Abs((final[i] ?? 50) - (initial[i] ?? 50))))
        {
            if (!final[i].HasValue) continue;
            var candidates = targets.Where(t => t.Stat == Stats[i])
                .OrderByDescending(t => t.Changed).ThenByDescending(t => t.Object.activeInHierarchy)
                .ThenByDescending(t => ShotPriority(t.Id));
            foreach (var target in candidates)
            {
                if (!TryShot(target.Object, used, out var shot)) continue;
                used.Add(shot.Focus);
                shots.Add(shot);
                Debug.Log($"SIMUS RESULT SHOT {target.Stat} {target.Id} {target.Object.name} {shot.Focus} active={target.Object.activeInHierarchy} changed={target.Changed}");
                break;
            }
        }
        if (shots.Count == 1) throw new InvalidOperationException("No unobstructed city stat shots.");
        shots.Add(CampusShot(campusEnd, campusStart));
        Encode(output, camera, shots);
    }

    static int ShotPriority(string id)
    {
        var group = id.Length >= 6 ? id.Substring(0, 6) : id;
        // Larger authored effects remain recognizable in the portrait crop.
        return group switch {
            "HAP_03" or "SAF_06" or "CLN_05" or "POL_01" => 2,
            "HAP_01" or "SAF_02" or "CLN_04" => 1,
            _ => 0,
        };
    }

    static bool TryShot(GameObject target, List<Vector3> used, out Shot shot)
    {
        shot = null;
        var meshes = target.GetComponentsInChildren<Renderer>(true).Where(r => r is not ParticleSystemRenderer).ToArray();
        var bounds = new Bounds(target.transform.position, Vector3.zero);
        foreach (var mesh in meshes)
            if (mesh.bounds.size.sqrMagnitude > 0) bounds.Encapsulate(mesh.bounds);
        var focus = bounds.center + Vector3.up * 0.15f;
        if (used.Any(point => Vector3.Distance(focus, point) < 7)) return false;
        float distance = Mathf.Clamp(bounds.size.magnitude * 1.15f, 5.5f, 18);
        for (int angle = 0; angle < 360; angle += 45)
        {
            var direction = Quaternion.Euler(0, angle, 0) * Vector3.back;
            var side = Vector3.Cross(Vector3.up, direction);
            var center = focus + direction * distance + Vector3.up * Mathf.Clamp(distance * 0.36f, 2.2f, 6f);
            var from = center - side * 1.35f;
            var to = center + side * 1.35f;
            bool clear = true;
            for (int sample = 0; sample <= 4 && clear; sample++)
            {
                var position = Vector3.Lerp(from, to, sample / 4f);
                clear = !Physics.CheckSphere(position, 0.45f, ~0, QueryTriggerInteraction.Ignore)
                    && !Physics.Linecast(position, Vector3.MoveTowards(focus, position, 0.65f),
                        ~0, QueryTriggerInteraction.Ignore);
            }
            if (!clear) continue;
            shot = new Shot(from, to, focus, null, 0, 52, 3 * Fps);
            return true;
        }
        return false;
    }

    static void Encode(string output, Camera camera, List<Shot> shots)
    {
        var render = new RenderTexture(Width, Height, 24);
        var pixels = new Texture2D(Width, Height, TextureFormat.RGBA32, false);
        var previous = RenderTexture.active;
        var particles = Object.FindObjectsByType<ParticleSystem>(FindObjectsSortMode.None)
            .Where(p => !p.transform.parent || !p.transform.parent.GetComponent<ParticleSystem>()).ToArray();
        try
        {
            camera.targetTexture = render;
            using var encoder = new MediaEncoder(output, new VideoTrackAttributes {
                width = Width, height = Height, frameRate = new MediaRational(Fps), includeAlpha = false,
            });
            int frameNumber = 0;
            foreach (var shot in shots)
            {
                camera.orthographic = shot.OrthoSize > 0;
                if (camera.orthographic) camera.orthographicSize = shot.OrthoSize;
                camera.fieldOfView = shot.Fov;
                for (int frame = 0; frame < shot.Frames; frame++, frameNumber++)
                {
                    float t = Mathf.SmoothStep(0, 1, frame / (shot.Frames - 1f));
                    var position = Vector3.Lerp(shot.From, shot.To, t);
                    var rotation = shot.Rotation ?? Quaternion.LookRotation(shot.Focus - position);
                    camera.transform.SetPositionAndRotation(position, rotation);
                    foreach (var particle in particles) particle.Simulate(frameNumber == 0 ? 1f : 1f / Fps, true, frameNumber == 0);
                    if (GraphicsSettings.currentRenderPipeline == null) camera.Render();
                    else RenderPipeline.SubmitRenderRequest(camera, new RenderPipeline.StandardRequest { destination = render });
                    RenderTexture.active = render;
                    pixels.ReadPixels(new Rect(0, 0, Width, Height), 0, 0, false);
                    pixels.Apply(false);
                    if (!encoder.AddFrame(pixels)) throw new IOException("Result video frame encoding failed.");
                }
            }
        }
        finally
        {
            RenderTexture.active = previous;
            camera.targetTexture = null;
            Object.DestroyImmediate(pixels);
            Object.DestroyImmediate(render);
            Object.DestroyImmediate(camera.gameObject);
        }
    }
}
