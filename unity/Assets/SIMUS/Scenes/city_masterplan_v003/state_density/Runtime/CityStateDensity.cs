using System;
using System.Collections.Generic;
using Simus.City;
using UnityEngine;

namespace Simus.StateDensity
{
    public sealed class CityStateDensity : MonoBehaviour
    {
        [Serializable]
        public class Binding
        {
            public string id, stat;
            public GameObject[] targets;
            public GameObject physicalSource;
            public bool high;
            public float threshold;
            public bool inclusive;
        }

        public Binding[] bindings = Array.Empty<Binding>();
        public CityStatePoller source;
        public bool previewEnabled;
        public float happiness = 50, safety = 50, cleanliness = 50, pollution = 50;
        public bool hasLiveData;
        public string status = "No city state: hidden";

        private readonly Dictionary<GameObject, ParticleSystem[]> particles = new Dictionary<GameObject, ParticleSystem[]>();
        private bool previewPollutionAvailable = true;

        private void OnEnable()
        {
            particles.Clear();
            foreach (var binding in bindings)
                foreach (var target in binding.targets)
                    if (target) particles[target] = target.GetComponentsInChildren<ParticleSystem>(true);
            foreach (var system in GetComponentsInChildren<ParticleSystem>(true))
            {
                var main = system.main;
                main.cullingMode = ParticleSystemCullingMode.AlwaysSimulate;
            }
            ResetHidden();
        }

        private void Update()
        {
            if (!previewEnabled) ReadLiveStats();
            Apply();
        }

        private void ReadLiveStats()
        {
            if (!source) source = FindFirstObjectByType<CityStatePoller>();
            var state = source ? source.Store.Current : null;
            hasLiveData = state != null;
            status = hasLiveData ? "CityState aggregate values" : "No city state: hidden";
            if (state == null) return;
            happiness = (float)state.Happiness;
            safety = (float)state.Safety;
            cleanliness = (float)state.Cleanliness;
            if (state.OverallPollution.HasValue) pollution = (float)state.OverallPollution.Value;
        }

        public void ResumeLive()
        {
            previewEnabled = false;
            ReadLiveStats();
            Apply();
        }

        public void SetPreview(float h, float s, float c, float p)
        {
            SetResultPreview(h, s, c, p);
        }

        public bool TryGetCleanlinessPreviewFocus(out Vector3 focus)
        {
            focus = default;
            float threshold = float.NegativeInfinity;
            // Frame a placement visible from the first tier of low cleanliness.
            foreach (var binding in bindings)
            {
                if (binding.stat != "CLN" || binding.high || binding.threshold <= threshold) continue;
                var target = Array.Find(binding.targets, item => item != null);
                if (!target) continue;
                threshold = binding.threshold;
                focus = target.transform.position;
            }
            return threshold != float.NegativeInfinity;
        }

        public void SetResultPreview(float h, float s, float c, float? p)
        {
            previewEnabled = true;
            previewPollutionAvailable = p.HasValue;
            happiness = h;
            safety = s;
            cleanliness = c;
            if (p.HasValue) pollution = p.Value;
            Apply();
        }

        public void Apply()
        {
            foreach (var binding in bindings)
            {
                float value = binding.stat switch
                {
                    "HAP" => happiness,
                    "SAF" => safety,
                    "CLN" => cleanliness,
                    _ => pollution
                };
                bool available = previewEnabled || hasLiveData;
                if (binding.stat == "POL")
                    available = previewEnabled ? previewPollutionAvailable
                        : available && source && source.Store.Current != null && source.Store.Current.OverallPollution.HasValue;
                bool active = available && (binding.high ? value > binding.threshold
                    : binding.inclusive ? value <= binding.threshold : value < binding.threshold);
                if (binding.physicalSource && !binding.physicalSource.activeInHierarchy) active = false;
                foreach (var target in binding.targets)
                {
                    if (!target) continue;
                    if (target.activeSelf != active) target.SetActive(active);
                    if (!particles.TryGetValue(target, out var systems)) continue;
                    foreach (var system in systems)
                    {
                        if (active && !system.isPlaying) system.Play(true);
                        else if (!active) system.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
                    }
                }
            }
        }

        public void ResetHidden()
        {
            previewEnabled = false;
            hasLiveData = false;
            foreach (var binding in bindings)
                foreach (var target in binding.targets)
                    if (target) target.SetActive(false);
        }

#if UNITY_EDITOR || DEVELOPMENT_BUILD
        private bool show;

        private void OnGUI()
        {
            if (GUI.Button(new Rect(12, 12, 210, 28), "City stat visual preview")) show = !show;
            if (!show) return;
            GUILayout.BeginArea(new Rect(12, 48, 300, 320), GUI.skin.box);
            GUILayout.Label(status);
            previewEnabled = GUILayout.Toggle(previewEnabled, "Preview (no server changes)");
            happiness = Slider("Happiness", happiness);
            safety = Slider("Safety", safety);
            cleanliness = Slider("Cleanliness", cleanliness);
            pollution = Slider("Pollution", pollution);
            if (GUILayout.Button("Poor cleanliness / polluted")) SetPreview(50, 50, 15, 90);
            if (GUILayout.Button("Clean / low pollution")) SetPreview(70, 70, 90, 10);
            if (GUILayout.Button("Return to live data")) ResetHidden();
            GUILayout.EndArea();
        }

        private static float Slider(string name, float value)
        {
            GUILayout.Label(name + " " + Mathf.RoundToInt(value));
            return GUILayout.HorizontalSlider(value, 0, 100);
        }
#endif
    }
}
