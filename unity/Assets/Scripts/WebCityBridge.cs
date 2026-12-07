using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using Newtonsoft.Json.Linq;
using Simus.City;
using Simus.QualityPass;
using Simus.StateDensity;
using UnityEngine;
using UnityEngine.Networking;

namespace Simus
{
    public sealed class WebCityBridge : MonoBehaviour
    {
        private const float CitizenWalkSpeed = 1.4f;
        public const string TestMapVersion = "test-only-bridge-v1";
        public string mapVersion = TestMapVersion;
        public CityPreviewCamera followCamera;
        [Tooltip("Test-only map display: validate bindings but never spawn, move or poll NPCs.")]
        public bool mapDisplayOnly;
        public CityStateStore City { get; } = new CityStateStore();
        private WebBridgeState state;
        private readonly Dictionary<string, GameObject> actors = new Dictionary<string, GameObject>();
        private readonly Dictionary<string, string> actorCharacters = new Dictionary<string, string>();
        private readonly Dictionary<string, GameObject> eventActors = new Dictionary<string, GameObject>();
        private NpcCrowdSnapshot crowd;
        private Coroutine polling;
        private UnityWebRequest request;
        private bool disposed, visible = true, resultMode;
        private bool statPreviewActive;
        [Tooltip("Configured animated SIMUS character template; kept inactive in the scene.")]
        public GameObject npcTemplate;
        public GameObject childTemplate, carrierTemplate, catTemplate;
        public Transform streetLitter;
        public V003ParkMusic parkMusic;
        public V003ChoiceReactions choiceReactions;
        public Transform cafeEntrance;
        public MeshRenderer cafeChangeTray, cafeCupTray;
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] private static extern void SimusBridgeEmit(string json);
#endif
        private void Start()
        {
            gameObject.name = "SIMUS Web Bridge";
            state = new WebBridgeState(mapVersion);
            if (choiceReactions) choiceReactions.Finished += EmitReactionFinished;
            Application.targetFrameRate = 30;
            Emit(new JObject { ["type"] = "READY", ["map_version"] = mapVersion, ["camera_zoom"] = true,
                ["stat_preview"] = FindFirstObjectByType<CityStateDensity>() != null ||
                    FindFirstObjectByType<QualityCityStateVisuals>() != null,
                ["result_view"] = followCamera != null && FindFirstObjectByType<CityStateDensity>() != null });
        }
        public void Receive(string json)
        {
            if (disposed || resultMode) return;
            try
            {
                var bound = state.Apply(json, Time.realtimeSinceStartupAsDouble);
                if (mapDisplayOnly)
                {
                    if (bound) Emit(new JObject { ["type"] = "BOUND", ["session_id"] = state.SessionId, ["npc_id"] = state.OwnNpcId });
                    return;
                }
                var own = GetActor(state.OwnNpcId, true, state.Own.Npcs[0].CharacterId, state.Own.Npcs[0].GlassesId);
                MoveActor(own, state.Own.Npcs[0].PositionAt(state.Own.MotionTime(Time.realtimeSinceStartupAsDouble)), state.Own.Npcs[0].Hidden, (float)state.Own.Npcs[0].Speed, participant: true);
                RefreshEventActors();
                if (parkMusic)
                {
                    GameObject listener = null;
                    if (state.EventActors != null)
                        foreach (var npc in state.EventActors.Npcs)
                            if (npc.EventRole == "park_music_listener") listener = eventActors[npc.Id];
                    parkMusic.SetScene(state.ParkMusicResponse, listener, own.transform);
                }
                if (streetLitter)
                {
                    if (state.LitterPoint is Vector3 point) streetLitter.position = point;
                    streetLitter.gameObject.SetActive(state.LitterPoint.HasValue);
                }
                if (followCamera == null) throw new InvalidOperationException("CAMERA_MISSING");
                if (followCamera.followTarget != own.transform) followCamera.SetFollowTarget(own.transform);
                var cafeTray = state.CafeEvent switch
                {
                    "EXHIBITION_08" => cafeChangeTray,
                    "EXHIBITION_15" => cafeCupTray,
                    _ => null
                };
                Vector3? counter = cafeEntrance && cafeTray ? cafeTray.bounds.center : null;
                if (cafeEntrance) followCamera.SetCounterView(counter + Vector3.up * .28f, cafeEntrance.position);
                if (choiceReactions)
                {
                    Transform partner = null;
                    if (state.EventActors?.Npcs.Count > 0)
                        partner = eventActors[state.EventActors.Npcs[0].Id].transform;
                    choiceReactions.SetScene(state.ChoiceReaction, own.transform, partner, followCamera.transform,
                        state.Own.Npcs[0].Hidden, counter);
                }
                if (visible && polling == null) polling = StartCoroutine(Poll());
                if (bound) Emit(new JObject { ["type"] = "BOUND", ["session_id"] = state.SessionId, ["npc_id"] = state.OwnNpcId });
            }
            catch (Exception) { Fail("INVALID_BINDING_OR_SNAPSHOT"); }
        }
        private GameObject GetActor(string id, bool own, string characterId, string glassesId)
        {
            if (actors.TryGetValue(id, out var actor))
            {
                if (actorCharacters[id] != characterId + ":" + glassesId)
                {
                    CitizenCharacterAppearance.Apply(actor, characterId, glassesId);
                    actorCharacters[id] = characterId + ":" + glassesId;
                }
                return actor;
            }
            if (npcTemplate == null) throw new InvalidOperationException("NPC_CHARACTER_MISSING");
            actor = Instantiate(npcTemplate, transform);
            actor.name = own ? "Own NPC - SIMUS Character" : "Public NPC - SIMUS Character";
            // This guard sweeps a chord from the local patrol's previous pose.
            // A server actor can spawn across the river or receive snapshots
            // spanning several graph legs; that chord is not its actual route.
            // Server graph validation owns these actors. Keep the guard on the
            // template and local environment patrols, never on session clones.
            foreach (var guard in actor.GetComponents<CityV002RiverGuard>()) guard.enabled = false;
            CitizenCharacterAppearance.Apply(actor, characterId, glassesId);
            actor.SetActive(true);
            // The orthographic camera sits hundreds of meters from its target.
            if (own && parkMusic) actor.AddComponent<AudioListener>();
            if (actor.GetComponent<NpcGrounding>() == null) actor.AddComponent<NpcGrounding>();
            if (actor.GetComponent<NpcCrowdAvoidance>() == null) actor.AddComponent<NpcCrowdAvoidance>();
            foreach (var collider in actor.GetComponentsInChildren<Collider>()) Destroy(collider);
            actors.Add(id, actor);
            actorCharacters.Add(id, characterId + ":" + glassesId);
            return actor;
        }
        private void Update()
        {
            if (mapDisplayOnly || disposed || !visible || state?.Own == null) return;
            var now = Time.realtimeSinceStartupAsDouble;
            MoveActor(actors[state.OwnNpcId], state.Own.Npcs[0].PositionAt(state.Own.MotionTime(now)), state.Own.Npcs[0].Hidden, (float)state.Own.Npcs[0].Speed, participant: true);
            if (state.EventActors != null)
                foreach (var npc in state.EventActors.Npcs)
                    MoveActor(eventActors[npc.Id], npc.PositionAt(state.EventActors.MotionTime(now)), false, (float)npc.Speed);
            if (crowd == null) return;
            foreach (var npc in crowd.Npcs)
                if (npc.Id != state.OwnNpcId) MoveActor(GetActor(npc.Id, false, npc.CharacterId, npc.GlassesId), npc.PositionAt(Math.Min(state.Own.FreezeAtMs, crowd.MotionTime(now))), npc.Hidden, (float)npc.Speed, participant: true);
        }
        private void RefreshEventActors()
        {
            var current = new HashSet<string>();
            if (state.EventActors != null)
                foreach (var npc in state.EventActors.Npcs) current.Add(npc.Id);
            foreach (var id in new List<string>(eventActors.Keys))
            {
                if (current.Contains(id)) continue;
                Destroy(eventActors[id]);
                eventActors.Remove(id);
            }
            if (state.EventActors == null)
                return;
            foreach (var npc in state.EventActors.Npcs)
            {
                if (eventActors.ContainsKey(npc.Id)) continue;
                var template = npc.EventRole switch {
                    "child" => childTemplate,
                    "carrier" => carrierTemplate,
                    "cat" => catTemplate,
                    _ => null
                };
                var actor = Instantiate(template ? template : npcTemplate, transform);
                actor.name = "SIMUS Event NPC " + npc.Id;
                actor.SetActive(true);
                if (!template) CitizenCharacterAppearance.Apply(actor, npc.CharacterId, npc.GlassesId);
                if (actor.GetComponent<NpcGrounding>() == null) actor.AddComponent<NpcGrounding>();
                if (actor.GetComponent<NpcCrowdAvoidance>() == null) actor.AddComponent<NpcCrowdAvoidance>();
                foreach (var collider in actor.GetComponentsInChildren<Collider>()) Destroy(collider);
                eventActors.Add(npc.Id, actor);
            }
        }
        internal bool? CrosswalkRed(double now) => state?.CrosswalkRed(now);

        internal bool HasPedestrianInCrossing(V003Traffic.Crossing crossing)
        {
            foreach (var actor in actors.Values)
                if (OccupiesCrossing(actor, crossing)) return true;
            foreach (var actor in eventActors.Values)
                if (OccupiesCrossing(actor, crossing)) return true;
            return false;
        }

        private static bool OccupiesCrossing(GameObject actor, V003Traffic.Crossing crossing)
        {
            if (!actor || !actor.activeInHierarchy || !crossing.Contains(actor.transform.position)) return false;
            var renderer = actor.GetComponentInChildren<Renderer>();
            return renderer && !renderer.forceRenderingOff;
        }

        private static void MoveActor(GameObject actor, Vector3 position, bool hidden, float speed, bool participant = false)
        {
            var direction = position - actor.transform.position;
            direction.y = 0;
            var moving = direction.sqrMagnitude > 0.000001f;
            var avoidance = actor.GetComponent<NpcCrowdAvoidance>();
            if (!avoidance && moving) actor.transform.rotation = Quaternion.LookRotation(direction);
            actor.transform.position = actor.GetComponent<NpcGrounding>().Project(position);
            var playbackRate = participant ? speed / CitizenWalkSpeed : 1f;
            if (avoidance) avoidance.ApplyServerPose(actor.transform.position, speed, playbackRate);
            foreach (var renderer in actor.GetComponentsInChildren<Renderer>()) renderer.forceRenderingOff = hidden;
            if (!avoidance)
                foreach (var animator in actor.GetComponentsInChildren<Animator>()) animator.speed = moving ? playbackRate : 0f;
        }
        private IEnumerator Poll()
        {
            while (!disposed && visible)
            {
                yield return Fetch("/api/sessions/" + state.SessionId + "/npcs", false);
                yield return Fetch("/api/city-state", true);
                yield return new WaitForSecondsRealtime(2.5f);
            }
        }
        private IEnumerator Fetch(string path, bool city)
        {
            if (disposed || !visible) yield break;
            var origin = new Uri(Application.absoluteURL).GetLeftPart(UriPartial.Authority);
            request = UnityWebRequest.Get(origin + path);
            var active = request;
            var started = Time.realtimeSinceStartupAsDouble;
            active.timeout = 8;
            yield return active.SendWebRequest();
            if (!disposed && visible && active.result == UnityWebRequest.Result.Success)
            {
                try
                {
                    if (city)
                    {
                        var next = CityStateJson.Parse(active.downloadHandler.text);
                        // Latest-session city API must never replace the bound session.
                        if (next.CityState?.SessionId == state.SessionId)
                        {
                            City.Apply(next, Time.realtimeSinceStartupAsDouble, out _);
                            if (Camera.main != null) Camera.main.backgroundColor = Color.Lerp(new Color(.2f,.25f,.3f), new Color(.45f,.7f,.8f), (float)City.Current.Cleanliness / 100f);
                        }
                    }
                    else
                    {
                        var root = Newtonsoft.Json.JsonConvert.DeserializeObject<JObject>(active.downloadHandler.text, new Newtonsoft.Json.JsonSerializerSettings { DateParseHandling = Newtonsoft.Json.DateParseHandling.None });
                        var next = state.ParseSnapshot(root, state.SessionId, (started + Time.realtimeSinceStartupAsDouble) / 2);
                        if (crowd == null || next.ServerTimeMs > crowd.ServerTimeMs)
                        {
                            crowd = next;
                            var keep = new HashSet<string> { state.OwnNpcId };
                            foreach (var npc in crowd.Npcs) keep.Add(npc.Id);
                            foreach (var id in new List<string>(actors.Keys))
                                if (!keep.Contains(id)) { Destroy(actors[id]); actors.Remove(id); actorCharacters.Remove(id); }
                        }
                    }
                }
                catch (Exception) { Debug.LogWarning("SIMUS public snapshot rejected; retaining last state."); }
            }
            active.Dispose();
            if (ReferenceEquals(request, active)) request = null;
        }
        // Local visual overrides only: never write to City, its poller, or the API.
        public void SetStatPreview(string json)
        {
            if (disposed || resultMode) return;
            try
            {
                var value = JToken.Parse(json);
                if (value.Type == JTokenType.Null)
                {
                    ClearStatPreview();
                    return;
                }
                var metrics = new float[5];
                var keys = new[] { "happiness", "safety", "cleanliness", "pollution", "economy" };
                for (var i = 0; i < keys.Length; i++)
                {
                    var token = value[keys[i]];
                    if (token == null || (token.Type != JTokenType.Integer && token.Type != JTokenType.Float)) return;
                    var number = token.Value<double>();
                    if (double.IsNaN(number) || double.IsInfinity(number) || number < 0 || number > 100) return;
                    metrics[i] = (float)number;
                }
                var densityVisuals = FindObjectsByType<CityStateDensity>(FindObjectsSortMode.None);
                if (!statPreviewActive && followCamera != null && state?.Own == null && densityVisuals.Length > 0 &&
                    densityVisuals[0].TryGetCleanlinessPreviewFocus(out var focus))
                    followCamera.FrameStatPreview(focus);
                foreach (var visual in densityVisuals) visual.SetPreview(metrics[0], metrics[1], metrics[2], metrics[3]);
                if (densityVisuals.Length == 0)
                    foreach (var visual in FindObjectsByType<QualityCityStateVisuals>(FindObjectsSortMode.None))
                        visual.BeginDeveloperPreview(metrics[0], metrics[1], metrics[2], metrics[3]);
                statPreviewActive = true;
            }
            catch (Exception) { Debug.LogWarning("SIMUS invalid stat preview ignored."); }
        }
        private void ClearStatPreview()
        {
            if (!statPreviewActive) return;
            statPreviewActive = false;
            foreach (var visual in FindObjectsByType<CityStateDensity>(FindObjectsSortMode.None)) visual.ResumeLive();
            foreach (var visual in FindObjectsByType<QualityCityStateVisuals>(FindObjectsSortMode.None)) visual.EndDeveloperPreview();
        }
        public void SetZoom(string value)
        {
            if (disposed || state?.Own == null || followCamera == null) return;
            if (float.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var zoom))
                followCamera.SetFollowZoom(zoom);
        }
        public void SetResultCity(string json)
        {
            if (disposed || resultMode || state?.Own != null) return;
            try
            {
                var scene = JObject.Parse(json);
                if (scene.Value<string>("map_version") != mapVersion) throw new ArgumentException();
                float Stat(string key)
                {
                    var token = scene[key];
                    if (token == null || (token.Type != JTokenType.Integer && token.Type != JTokenType.Float))
                        throw new ArgumentException(key);
                    var value = token.Value<float>();
                    if (!float.IsFinite(value) || value < 0f || value > 100f) throw new ArgumentException(key);
                    return value;
                }
                var visuals = FindObjectsByType<CityStateDensity>(FindObjectsSortMode.None);
                if (followCamera == null || visuals.Length == 0) throw new InvalidOperationException();
                float h = Stat("happiness"), s = Stat("safety"), c = Stat("cleanliness");
                float? p = scene["pollution"]?.Type == JTokenType.Null ? (float?)null : Stat("pollution");
                ClearStatPreview();
                resultMode = true;
                StopPolling();
                foreach (var poller in FindObjectsByType<CityStatePoller>(FindObjectsSortMode.None)) poller.enabled = false;
                foreach (var visual in FindObjectsByType<QualityCityStateVisuals>(FindObjectsSortMode.None)) visual.enabled = false;
                foreach (var visual in visuals) visual.SetResultPreview(h, s, c, p);
                followCamera.ResetResultView();
                StartCoroutine(EmitResultFrame(scene.Value<string>("version")));
            }
            catch (Exception) { Fail("RESULT_CITY_INVALID"); }
        }

        private IEnumerator EmitResultFrame(string version)
        {
            yield return new WaitForEndOfFrame();
            if (!disposed) Emit(new JObject { ["type"] = "RESULT_FRAME", ["result_version"] = version });
        }

        public void SetResultCamera(string json)
        {
            if (!resultMode || disposed) return;
            try
            {
                var input = JObject.Parse(json);
                if (input.Value<bool?>("reset") == true) { followCamera.ResetResultView(); return; }
                float Delta(string key)
                {
                    float value = input.Value<float>(key);
                    return float.IsFinite(value) ? Mathf.Clamp(value, -1f, 1f) : 0f;
                }
                followCamera.MoveResultView(Delta("orbitX"), Delta("orbitY"), Delta("panX"), Delta("panY"), Delta("zoom"));
            }
            catch (Exception) { Debug.LogWarning("SIMUS invalid result camera input ignored."); }
        }
        public void SetVisibility(string value)
        {
            if (disposed) return;
            visible = value == "true";
            if (parkMusic) parkMusic.SetVisible(visible);
            if (choiceReactions) choiceReactions.SetVisible(visible);
            Application.targetFrameRate = visible ? 30 : 1;
            if (followCamera != null) followCamera.GetComponent<Camera>().enabled = visible;
            StopPolling();
            if (!mapDisplayOnly && visible && state?.Own != null) polling = StartCoroutine(Poll());
        }
        private void StopPolling()
        {
            if (request != null) { request.Abort(); request.Dispose(); request = null; }
            if (polling != null) StopCoroutine(polling);
            polling = null;
        }
        public void DisposeBridge()
        {
            if (disposed) return;
            ClearStatPreview();
            disposed = true; StopPolling(); City.Pause();
            if (parkMusic) parkMusic.SetScene(null, null, null);
            if (choiceReactions) choiceReactions.Clear();
            if (followCamera != null)
            {
                followCamera.SetCounterView(null, Vector3.zero);
                followCamera.SetFollowTarget(null);
            }
            foreach (var actor in actors.Values) Destroy(actor);
            foreach (var actor in eventActors.Values) Destroy(actor);
            eventActors.Clear();
            actors.Clear(); actorCharacters.Clear();

        }
        private void OnDestroy() { DisposeBridge(); }
        // Read-only runtime inspection for same-origin integration/visual QA. No polling or game-state writes.
        public void InspectBridge()
        {
            if (disposed || state?.Own == null || !actors.TryGetValue(state.OwnNpcId, out var actor)) return;
            var p = actor.transform.position;
            var renderers = actor.GetComponentsInChildren<Renderer>();
            Emit(new JObject {
                ["type"] = "INSPECTION", ["session_id"] = state.SessionId, ["npc_id"] = state.OwnNpcId,
                ["position"] = new JArray(p.x, p.y, p.z), ["active"] = actor.activeInHierarchy,
                ["renderer_count"] = renderers.Length,
                ["following"] = followCamera != null && followCamera.IsFollowing,
                ["counter_view"] = followCamera != null && followCamera.IsAtCounter,
                ["camera_pitch"] = followCamera != null ? followCamera.transform.eulerAngles.x : 0,
                ["follow_size"] = followCamera != null ? followCamera.followSize : 0,
                ["zoom"] = followCamera != null ? followCamera.FollowZoom : 1,
                ["camera_size"] = followCamera != null ? followCamera.GetComponent<Camera>().orthographicSize : 0,
                ["smooth_transitions"] = followCamera != null && followCamera.smoothFollowTransitions
            });
        }
        private void EmitReactionFinished(string eventId) =>
            Emit(new JObject { ["type"] = "REACTION_FINISHED", ["event_id"] = eventId });
        private void Fail(string code) { Emit(new JObject { ["type"] = "ERROR", ["code"] = code }); DisposeBridge(); }
        private void Emit(JObject message)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            SimusBridgeEmit(message.ToString(Newtonsoft.Json.Formatting.None));
#else
            Debug.Log(message.ToString(Newtonsoft.Json.Formatting.None));
#endif
        }
    }
}
