using System;
using System.Globalization;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Simus.City
{
    // No scene coordinates or exhibition map defaults belong in this state machine.
    public sealed class WebBridgeState
    {
        public string SessionId { get; private set; }
        public string OwnNpcId { get; private set; }
        public NpcCrowdSnapshot Own { get; private set; }
        public NpcCrowdSnapshot EventActors { get; private set; }
        public string GuidanceEventCode { get; private set; }
        public UnityEngine.Vector3? LitterPoint { get; private set; }
        public string CafeEvent { get; private set; }
        public JObject ChoiceReaction { get; private set; }
        public string ParkMusicResponse { get; private set; }
        public string BridgeId { get; private set; }
        public readonly string MapVersion;
        private JToken ownMotion;
        private int crosswalkCycleMs, crosswalkRedMs;
        private bool crosswalkHeldRed;
        public WebBridgeState(string mapVersion) { MapVersion = mapVersion; }

        public bool? CrosswalkRed(double now)
        {
            if (Own == null || crosswalkCycleMs <= 0) return null;
            return crosswalkHeldRed || Own.MotionTime(now) % crosswalkCycleMs < crosswalkRedMs;
        }

        public bool Apply(string json, double now)
        {
            var m = JsonConvert.DeserializeObject<JObject>(json, new JsonSerializerSettings { DateParseHandling = DateParseHandling.None });
            if (Text(m, "channel") != "simus-city" || m["version"]?.Type != JTokenType.Integer || (int)m["version"] != 1) throw new FormatException("ENVELOPE");
            var bridge = Uuid(m, "bridge_id");
            var type = Text(m, "type");
            if (type != "INIT" && type != "SNAPSHOT") throw new FormatException("TYPE");
            if (type == "SNAPSHOT" && Own == null) throw new FormatException("NOT_BOUND");
            var session = Uuid(m, "session_id");
            var own = Uuid(m, "own_npc_id");
            if (SessionId != null && (session != SessionId || own != OwnNpcId || bridge != BridgeId)) throw new FormatException("BINDING_MISMATCH");
            var root = m["snapshot"] as JObject ?? throw new FormatException("SNAPSHOT");
            var next = ParseSnapshot(root, session, now);
            if (next.Npcs.Count != 1 || next.Npcs[0].Id != own) throw new FormatException("OWN_NPC");
            UnityEngine.Vector3? litter = null;
            if (root["litter_point"] is JToken point)
            {
                if (!(point is JArray xyz) || xyz.Count != 3) throw new FormatException("LITTER_POINT");
                litter = new UnityEngine.Vector3((float)Number(xyz[0]), (float)Number(xyz[1]), (float)Number(xyz[2]));
            }
            var signature = new JObject { ["epoch"] = root["npcs"][0]["epoch"], ["motion"] = root["npcs"][0]["motion"] };
            if (Own != null)
            {
                // Polling and choice responses may arrive out of order. A newer server
                // projection is allowed to guide, stop, and resume the same bound NPC.
                if (next.ServerTimeMs <= Own.ServerTimeMs) return type == "INIT";
                var previousRevision = Own.Npcs[0].Revision;
                var nextRevision = next.Npcs[0].Revision;
                if (nextRevision < previousRevision) throw new FormatException("STALE_MOTION");
                if (nextRevision == previousRevision && !JToken.DeepEquals(ownMotion, signature))
                    throw new FormatException("MOTION_CHANGED_WITHOUT_REVISION");
            }
            if (Own != null) Own.FreezeAtMs = Math.Min(Own.FreezeAtMs, next.FreezeAtMs);
            if (Own == null || next.ServerTimeMs > Own.ServerTimeMs)
            {
                if (Own != null) next.FreezeAtMs = Math.Min(next.FreezeAtMs, Own.FreezeAtMs);
                Own = next;
                GuidanceEventCode = root.Value<string>("guidance_event_code");
                LitterPoint = litter;
                CafeEvent = root.Value<string>("cafe_event");
                ChoiceReaction = root["choice_reaction"] as JObject;
                ParkMusicResponse = (root["park_music"] as JObject)?.Value<string>("response");
                var signal = root["crosswalk_signal"] as JObject;
                crosswalkCycleMs = signal?.Value<int>("cycle_ms") ?? 0;
                crosswalkRedMs = signal?.Value<int>("red_ms") ?? 0;
                crosswalkHeldRed = signal?.Value<bool>("held_red") ?? false;
                EventActors = null;
                if (root["event_npcs"] is JArray eventNpcs)
                {
                    var eventSnapshot = (JObject)root.DeepClone();
                    eventSnapshot["npcs"] = eventNpcs.DeepClone();
                    EventActors = ParseSnapshot(eventSnapshot, session, now);
                }
            }
            SessionId = session; OwnNpcId = own; BridgeId = bridge; ownMotion = signature;
            return type == "INIT";
        }

        public NpcCrowdSnapshot ParseSnapshot(JObject root, string session, double receivedAt)
        {
            if (Uuid(root, "session_id") != session) throw new FormatException("SESSION_MISMATCH");
            var status = Text(root, "status");
            if (status != "RUNNING" && status != "CLOSING" && status != "FINALIZED") throw new FormatException("STATUS");
            var server = Timestamp(root, "server_time");
            var freeze = Timestamp(root, "freeze_at");
            var motionTime = Timestamp(root, "motion_time");
            if (motionTime != Math.Min(server, freeze) || root["frozen"]?.Type != JTokenType.Boolean || (bool)root["frozen"] != (server >= freeze)) throw new FormatException("CLOCK");
            var npcs = root["npcs"] as JArray ?? throw new FormatException("NPCS");
            var ids = new System.Collections.Generic.HashSet<string>();
            foreach (var npc in npcs)
            {
                if (!ids.Add(Uuid(npc, "npc_id"))) throw new FormatException("DUPLICATE_NPC");
                Timestamp(npc, "epoch");
                var motion = npc["motion"];
                if (Text(motion, "map_version") != MapVersion) throw new FormatException("MAP_MISMATCH");
                Text(motion, "path_version");
                if (motion["loop"]?.Type != JTokenType.Boolean || Number(motion["speed_mps"]) < 0) throw new FormatException("MOTION");
                var points = motion["points"] as JArray;
                if (points == null || points.Count < 2 || points.Count > 10000) throw new FormatException("POINTS");
                foreach (var p in points)
                {
                    if (!(p is JArray xyz) || xyz.Count != 3) throw new FormatException("POINT");
                    foreach (var v in xyz) Number(v);
                }
            }
            // The iframe bridge uses versioned server projections in /npcs. The separately
            // polled /npc-positions contract additionally requires canonical positions.
            var parsed = new NpcCrowdSnapshot {
                SessionId = session, MapVersion = MapVersion, ServerTimeMs = server,
                FreezeAtMs = freeze, MotionTimeMs = motionTime, ReceivedRealtime = receivedAt
            };
            foreach (var item in npcs)
            {
                var motion = item["motion"];
                var points = (JArray)motion["points"];
                var npc = new NpcMotion {
                    Id = Uuid(item, "npc_id"),
                    CharacterId = CitizenCharacterAppearance.Normalize(item.Value<string>("character_id")),
                    EventRole = item.Value<string>("event_role"),
                    Hidden = item.Value<bool?>("hidden") == true,
                    GlassesId = CitizenCharacterAppearance.NormalizeGlasses(item.Value<string>("glasses_id"), CitizenCharacterAppearance.Normalize(item.Value<string>("character_id"))),
                    EpochMs = Timestamp(item, "epoch"),
                    Speed = Number(motion["speed_mps"]), Loop = (bool)motion["loop"],
                    Revision = NpcCrowdSnapshot.ParseRevision(motion), FreezeAtMs = NpcCrowdSnapshot.ParseFreeze(motion),
                    Points = new UnityEngine.Vector3[points.Count], PrecisePoints = new double[points.Count][]
                };
                for (var i = 0; i < points.Count; i++) {
                    var p = points[i];
                    npc.PrecisePoints[i] = new[] { Number(p[0]), Number(p[1]), Number(p[2]) };
                    npc.Points[i] = new UnityEngine.Vector3((float)npc.PrecisePoints[i][0], (float)npc.PrecisePoints[i][1], (float)npc.PrecisePoints[i][2]);
                }
                npc.Prepare();
                if (double.IsNaN(npc.TotalLength) || double.IsInfinity(npc.TotalLength)) throw new FormatException("PATH_LENGTH");
                parsed.Npcs.Add(npc);
            } // NpcMotion follows canonical route coordinates without prototype lane offsets.
            return parsed;
        }
        private static string Text(JToken obj, string key)
        {
            var t = obj?[key];
            if (t?.Type != JTokenType.String || string.IsNullOrWhiteSpace((string)t)) throw new FormatException(key);
            return (string)t;
        }
        private static string Uuid(JToken obj, string key)
        {
            var value = Text(obj, key);
            if (!Guid.TryParseExact(value, "D", out _)) throw new FormatException(key);
            return value;
        }
        private static double Timestamp(JToken obj, string key)
        {
            var value = Text(obj, key);
            if (!System.Text.RegularExpressions.Regex.IsMatch(value, @"(Z|[+-]\d\d:\d\d)$") || !DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)) throw new FormatException(key);
            return date.ToUnixTimeMilliseconds();
        }
        private static double Number(JToken t)
        {
            if (t == null || (t.Type != JTokenType.Float && t.Type != JTokenType.Integer)) throw new FormatException("NUMBER");
            var n = (double)t;
            if (double.IsNaN(n) || double.IsInfinity(n) || Math.Abs(n) > float.MaxValue) throw new FormatException("NUMBER");
            return n;
        }
    }
}
