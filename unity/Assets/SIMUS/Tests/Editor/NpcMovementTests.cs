using System;
using NUnit.Framework;
using UnityEngine;

namespace Simus.City.Tests
{
    public class NpcMovementTests
    {
        [TestCase(1f / 30f)] [TestCase(.2f)]
        public void UnobstructedWalkersKeepTheirConfiguredSpeed(float dt) {
            var body = new NpcSeparation.Body();
            for (int i = 0; i < 30; i++) {
                body.Target = body.Position + Vector3.forward * (1.4f * dt);
                NpcSeparation.Step(new[] { body }, dt);
            }
            Assert.That(body.Position.z, Is.EqualTo(30 * 1.4f * dt).Within(.0001f));
        }
        [TestCase(false, 1f / 30f)]
        [TestCase(true, 1f / 30f)]
        [TestCase(false, .2f)]
        public void CrossingWalkersKeepBodyClearanceAndReachTheirDestinations(bool headOn, float dt) {
            var a = new NpcSeparation.Body { Position = new Vector3(-3, 0, 0) };
            var b = new NpcSeparation.Body { Position = headOn ? new Vector3(3, 0, 0) : new Vector3(0, 0, -3) };
            var bodies = new[] { a, b };
            for (float t = 0; t < 10; t += dt) {
                a.Target = new Vector3(Mathf.Min(3, -3 + t * 1.4f), 0, 0);
                b.Target = headOn ? new Vector3(Mathf.Max(-3, 3 - t * 1.4f), 0, 0) : new Vector3(0, 0, Mathf.Min(3, -3 + t * 1.4f));
                NpcSeparation.Step(bodies, dt);
                Assert.That(Vector3.Distance(a.Position, b.Position), Is.GreaterThanOrEqualTo(.639f), "Overlapped at " + t);
            }
            Assert.That(Vector3.Distance(a.Position, a.Target), Is.LessThan(.1f));
            Assert.That(Vector3.Distance(b.Position, b.Target), Is.LessThan(.1f));
        }

        [TestCase(1f / 30f)] [TestCase(.2f)]
        public void FourTimesServerSpeedDoesNotAccumulatePresentationLag(float dt) {
            var body = new NpcSeparation.Body { SpeedLimit = 5.6f + 2.8f };
            for (int i = 1; i <= 300; i++) {
                body.Target = Vector3.forward * (i * 5.6f * dt);
                NpcSeparation.Step(new[] { body }, dt);
                Assert.That(Vector3.Distance(body.Position, body.Target), Is.LessThan(.001f));
            }
        }

        [Test] public void ServerStopSynchronizesLaggingActorBeforeDialogueAndKeepsItStill() {
            var type = Type.GetType("Simus.NpcCrowdAvoidance, Assembly-CSharp", true);
            var instanceFlags = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance;
            var staticFlags = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static;
            var actor = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            var component = actor.AddComponent(type);
            try {
                type.GetMethod("OnEnable", instanceFlags).Invoke(component, null);
                type.GetField("solvedFrame", staticFlags).SetValue(null, -1);
                type.GetMethod("LateUpdate", instanceFlags).Invoke(component, null);
                var stop = new Vector3(100, 0, 80);
                actor.transform.position = stop;
                type.GetMethod("ApplyServerPose").Invoke(component, new object[] { stop, 0f, 1f });
                for (int i = 0; i < 3; i++) {
                    type.GetField("solvedFrame", staticFlags).SetValue(null, -1);
                    type.GetMethod("LateUpdate", instanceFlags).Invoke(component, null);
                    Assert.That(actor.transform.position, Is.EqualTo(stop));
                }
            } finally {
                type.GetMethod("OnDisable", instanceFlags).Invoke(component, null);
                UnityEngine.Object.DestroyImmediate(actor);
                type.GetField("solvedFrame", staticFlags).SetValue(null, -1);
            }
        }

        [Test] public void MovingWalkerGoesAroundStoppedEventNpcWithoutPushingIt() {
            var walker = new NpcSeparation.Body { Position = new Vector3(-3, 0, 0) };
            var waiting = new NpcSeparation.Body { Position = Vector3.zero, Target = Vector3.zero, Stationary = true };
            for (float t = 0; t < 10; t += 1f / 30f) {
                walker.Target = new Vector3(Mathf.Min(3, -3 + t * 1.4f), 0, 0);
                NpcSeparation.Step(new[] { walker, waiting }, 1f / 30f);
                Assert.That(Vector3.Distance(walker.Position, waiting.Position), Is.GreaterThanOrEqualTo(.639f));
                Assert.That(waiting.Position, Is.EqualTo(Vector3.zero));
            }
            Assert.That(Vector3.Distance(walker.Position, walker.Target), Is.LessThan(.1f));
        }

        [Test] public void CoincidentSpawnsSeparateAndDifferentFloorsDoNotInteract() {
            var a = new NpcSeparation.Body(); var b = new NpcSeparation.Body();
            NpcSeparation.Step(new[] { a, b }, .03f);
            Assert.That(Vector3.Distance(a.Position, b.Position), Is.GreaterThanOrEqualTo(.639f));
            a.Position = a.Target = Vector3.zero;
            b.Position = b.Target = Vector3.up * 3;
            NpcSeparation.Step(new[] { a, b }, .03f);
            Assert.That(a.Position, Is.EqualTo(Vector3.zero));
            Assert.That(b.Position, Is.EqualTo(Vector3.up * 3));
        }

        [Test] public void RuntimeAvoidanceSeparatesActorsAndExcludesHiddenActors() {
            var type = Type.GetType("Simus.NpcCrowdAvoidance, Assembly-CSharp", true);
            var flags = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static;
            var lateUpdate = type.GetMethod("LateUpdate", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance);
            var a = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            var b = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            try {
                var component = a.AddComponent(type); var other = b.AddComponent(type);
                // Ordinary MonoBehaviours do not receive lifecycle callbacks in EditMode.
                var enable = type.GetMethod("OnEnable", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance);
                enable.Invoke(component, null); enable.Invoke(other, null);
                type.GetField("solvedFrame", flags).SetValue(null, -1);
                lateUpdate.Invoke(component, null);
                Assert.That(Vector3.Distance(a.transform.position, b.transform.position), Is.GreaterThanOrEqualTo(.639f));
                a.transform.position = b.transform.position = Vector3.zero;
                b.GetComponent<Renderer>().forceRenderingOff = true;
                type.GetField("solvedFrame", flags).SetValue(null, -1);
                lateUpdate.Invoke(component, null);
                Assert.That(((System.Collections.ICollection)type.GetField("visible", flags).GetValue(null)).Count, Is.EqualTo(1));
                Assert.That(b.transform.position, Is.EqualTo(Vector3.zero));
                b.SetActive(false);
                type.GetMethod("OnDisable", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance).Invoke(other, null);
                Assert.That(((System.Collections.ICollection)type.GetField("registered", flags).GetValue(null)).Count, Is.EqualTo(1));
            } finally {
                var disable = type.GetMethod("OnDisable", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance);
                disable.Invoke(a.GetComponent(type), null); disable.Invoke(b.GetComponent(type), null);
                UnityEngine.Object.DestroyImmediate(a); UnityEngine.Object.DestroyImmediate(b);
                type.GetField("solvedFrame", flags).SetValue(null, -1);
            }
        }

        [Test] public void GroundingUsesActualSurfaceAndIgnoresTriggersAndActorColliders() {
            var type = Type.GetType("Simus.NpcGrounding, Assembly-CSharp", true);
            var actor = new GameObject("grounding-test");
            var floor = GameObject.CreatePrimitive(PrimitiveType.Cube);
            var trigger = GameObject.CreatePrimitive(PrimitiveType.Cube);
            try {
                floor.transform.position = new Vector3(0, .25f, 0);
                floor.transform.localScale = new Vector3(10, .5f, 10);
                trigger.transform.position = new Vector3(0, 1, 0);
                trigger.GetComponent<Collider>().isTrigger = true;
                actor.AddComponent<BoxCollider>();
                var grounding = actor.AddComponent(type);
                Physics.SyncTransforms();
                var projected = (Vector3)type.GetMethod("Project").Invoke(grounding, new object[] { Vector3.zero });
                Assert.That(projected.y, Is.EqualTo(.52f).Within(.001f));
                Assert.That(projected.x, Is.Zero);
                Assert.That(projected.z, Is.Zero);
                var unsupported = new Vector3(30, 7, 30);
                Assert.That(type.GetMethod("Project").Invoke(grounding, new object[] { unsupported }), Is.EqualTo(unsupported));
            } finally {
                UnityEngine.Object.DestroyImmediate(actor);
                UnityEngine.Object.DestroyImmediate(floor);
                UnityEngine.Object.DestroyImmediate(trigger);
            }
        }
        static NpcMotion Route(bool loop) {
            var route = new NpcMotion { Id = "ffff-test", Points = new[] { Vector3.zero, new Vector3(10, 0, 0), new Vector3(10, 0, 10) }, Speed = 2, Loop = loop, EpochMs = 1000 };
            route.Prepare(); return route;
        }
        [Test] public void RouteUsesMetersPerSecondAndNeverInventsLaneOffset() {
            Assert.That(Route(false).PositionAt(3500), Is.EqualTo(new Vector3(5, 0, 0)));
            Assert.That(Route(false).PositionAt(0), Is.EqualTo(Vector3.zero));
        }
        [Test] public void OpenRouteStopsAndClosedRouteTraversesClosingSegment() {
            Assert.That(Route(false).PositionAt(100000), Is.EqualTo(new Vector3(10, 0, 10)));
            Assert.That(Vector3.Distance(Route(true).PositionAt(13500), new Vector3(6.464466f, 0, 6.464466f)), Is.LessThan(.0001f));
        }
        [Test] public void DuplicateAndStationaryPointsDoNotDivideByZero() {
            var route = new NpcMotion { Points = new[] { Vector3.one, Vector3.one }, Speed = 2, Loop = true };
            route.Prepare(); Assert.That(route.PositionAt(10000), Is.EqualTo(Vector3.one));
        }
        [Test] public void NonfiniteRoutesAreRejected() {
            var route = Route(false); route.Speed = float.NaN;
            Assert.Throws<FormatException>(() => route.Prepare());
            route.Speed = 1; route.Points[0] = new Vector3(float.PositiveInfinity, 0, 0);
            Assert.Throws<FormatException>(() => route.Prepare());
        }
        [Test] public void SnapshotFreezesAtServerDeadline() {
            var snapshot = new NpcCrowdSnapshot { ServerTimeMs = 1000, FreezeAtMs = 5000, ReceivedRealtime = 10 };
            Assert.That(snapshot.MotionTime(11), Is.EqualTo(2000));
            Assert.That(snapshot.MotionTime(100), Is.EqualTo(5000));
            Assert.That(snapshot.MotionTime(9), Is.EqualTo(1000));
        }
        [Test] public void EventPauseClampsOnlyItsNpcAndPreservesCanonicalPosition() {
            var snapshot = NpcCrowdSnapshot.Parse(Snapshot.Replace("\"speed_mps\":1", "\"revision\":1760000000000,\"freeze_at\":\"2026-01-01T00:00:02Z\",\"speed_mps\":1"), 10);
            Assert.That(snapshot.Npcs[0].Revision, Is.EqualTo(1760000000000L));
            Assert.That(snapshot.Npcs[0].PositionAt(snapshot.MotionTime(100)), Is.EqualTo(new Vector3(2, 0, 0)));
            Assert.That(NpcCrowdSnapshot.Parse(Snapshot, 10).Npcs[0].PositionAt(1767225603000), Is.EqualTo(new Vector3(3, 0, 0)));
        }
        [Test] public void CameraAcquiresTargetAndUsesConfiguredOverviewCenter() {
            // Camera lives in Assembly-CSharp; reflection keeps the runtime test asmdef independent.
            var type = Type.GetType("Simus.CityPreviewCamera, Assembly-CSharp", true);
            var host = new GameObject("camera-test", typeof(Camera));
            var npc = new GameObject("npc-test");
            try {
                var camera = host.AddComponent(type);
                npc.transform.position = new Vector3(20, 0, 30);
                type.GetMethod("SetFollowTarget").Invoke(camera, new object[] { npc.transform });
                type.GetMethod("LateUpdate", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic).Invoke(camera, null);
                Assert.That((Vector3)type.GetField("target").GetValue(camera), Is.EqualTo(new Vector3(20, 1, 30)));
                Assert.That((bool)type.GetProperty("IsFollowing").GetValue(camera), Is.True);
                npc.SetActive(false);
                type.GetMethod("LateUpdate", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic).Invoke(camera, null);
                Assert.That((bool)type.GetProperty("IsFollowing").GetValue(camera), Is.False);
                npc.transform.position = new Vector3(40, 0, 60); npc.SetActive(true);
                type.GetMethod("LateUpdate", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic).Invoke(camera, null);
                Assert.That((Vector3)type.GetField("target").GetValue(camera), Is.EqualTo(new Vector3(40, 1, 60)));
                type.GetField("overviewTarget").SetValue(camera, new Vector3(100, 0, 200));
                type.GetMethod("Overview").Invoke(camera, null);
                Assert.That((Vector3)type.GetField("target").GetValue(camera), Is.EqualTo(new Vector3(100, 0, 200)));
                Assert.That((bool)type.GetProperty("IsFollowing").GetValue(camera), Is.False);
            } finally { UnityEngine.Object.DestroyImmediate(host); UnityEngine.Object.DestroyImmediate(npc); }
        }
        const string Snapshot = "{\"session_id\":\"test-session\",\"map_version\":\"test-map\",\"server_time\":\"2026-01-01T00:00:02Z\",\"motion_time\":\"2026-01-01T00:00:02Z\",\"freeze_at\":\"2026-01-01T00:00:10Z\",\"npcs\":[{\"npc_id\":\"test-npc\",\"epoch\":\"2026-01-01T00:00:00Z\",\"position\":{\"x\":2,\"y\":0,\"z\":0},\"motion\":{\"map_version\":\"test-map\",\"points\":[[0,0,0],[10,0,0]],\"speed_mps\":1,\"loop\":false}}]}";
        [Test] public void CanonicalPositionAndRouteSnapshotAgree() {
            var snapshot = NpcCrowdSnapshot.Parse(Snapshot, 10);
            Assert.That(snapshot.MapVersion, Is.EqualTo("test-map"));
            Assert.That(snapshot.Npcs[0].PositionAt(snapshot.MotionTime(11)), Is.EqualTo(new Vector3(3, 0, 0)));
        }
        [Test] public void RejectsIncorrectCanonicalPositionOrMixedMap() {
            Assert.Throws<FormatException>(() => NpcCrowdSnapshot.Parse(Snapshot.Replace("\"x\":2", "\"x\":7"), 10));
            Assert.Throws<FormatException>(() => NpcCrowdSnapshot.Parse(Snapshot.Replace("\"points\"", "\"map_version\":\"other-map\",\"points\""), 10));
        }
        [Test] public void RejectsMissingLoopOrNonNumericPoint() {
            Assert.Throws<FormatException>(() => NpcCrowdSnapshot.Parse(Snapshot.Replace(",\"loop\":false", ""), 10));
            Assert.Throws<FormatException>(() => NpcCrowdSnapshot.Parse(Snapshot.Replace("[10,0,0]", "[\"10\",0,0]"), 10));
        }
    }
}
