import type { Npc } from "@/app/participate/lib/npc-motion";
import { npcPosition } from "@/app/participate/lib/npc-motion";
import { ApiError } from "../api";
import audited from "./data/v003-event-routes.json";
import { localRoute } from "./v003-route";
import { walkingLegLength as length, walkingNetwork } from "./v003-walking-network";

type Point = number[];
type Route = { kind: "place" | "entrance" | "road" | "encounter"; points: Point[] };
type Motion = Npc["motion"];
export type EventWalk = Motion & {
  situation_id: string;
  event_kind: Route["kind"];
  event_code: string;
  direct_walk: true;
  hub_index?: number;
  encounter?: Motion;
  encounter_epoch?: string;
};
const routes = audited.routes as Record<string, Route>;
export const CROSSWALK_EVENT = "EXHIBITION_02";
export const CROSSWALK_SIGNAL = { cycle_ms: 20_000, red_ms: 12_000 };
export const WALLET_EVENT = "EXHIBITION_03";
export const BUS_STOP_EVENT = "EXHIBITION_04";
export const PARK_MUSIC_EVENT = "EXHIBITION_06";
export function parkMusicResponse(choiceId?: string): "quiet" | "louder" | undefined {
  if (choiceId === "40000000-0000-0000-0000-000000000061") return "quiet";
  if (choiceId === "40000000-0000-0000-0000-000000000063") return "louder";
}
// EVS_03_LeatherWallet and its seam are both at this saved v003 scene transform.
const walletPoint = [-137, 2.196, 168];
const walletNoticeMs = 900;

export function isCrosswalkRed(now: number) {
  return now % CROSSWALK_SIGNAL.cycle_ms < CROSSWALK_SIGNAL.red_ms;
}
// EVS_04 queue markings sit at z=41.5. The bypass stays between the bench
// and the queue, and joins the front before the signposts at x=93.03.
const busQueue = [[89, .14, 41.5], [90.1, .14, 41.5], [91.1, .14, 41.5]];
const queueCutPath = [[89.35, .14, 40.85], [91.8, .14, 40.85], [92.35, .14, 41.17]];
const queueCutterSpeed = 1.45;
const queueCutLeadMs = 450;
const queueCutDurationMs = Math.ceil(walkingDistance(queueCutPath) / queueCutterSpeed * 1000);
const busChoiceDelayMs = queueCutLeadMs + queueCutDurationMs + 550;

export function eventTestsEnabled() {
  return process.env.NODE_ENV === "development" || process.env.SIMUS_EVENT_TEST_PICKER === "1";
}

export function auditedEventRoute(code: string): Route | undefined {
  const route = audited.source_scene_sha256 === localRoute().source_scene_sha256 ? routes[code] : undefined;
  if (!route || code !== WALLET_EVENT) return route;
  // Stop at the last audited point that leaves the wallet clear of the citizen's feet.
  const stop = route.points.findLastIndex(point => {
    const distance = length(point, walletPoint);
    return distance >= .9 && distance <= 1.2;
  });
  return stop > 0 ? { ...route, points: route.points.slice(0, stop + 1) } : undefined;
}

export function walkingDistance(points: Point[]) {
  return points.slice(1).reduce((distance, point, i) => distance + length(points[i], point), 0);
}

// Preserve the current pose and the already verified route segments when chaining walks.
function splitRoute(npc: Npc, now: number) {
  const points = npc.motion.points;
  const full = npc.motion.loop ? [...points, points[0]] : points;
  const total = walkingDistance(full);
  const traveled = Math.max(0, now - Date.parse(npc.epoch)) * npc.motion.speed_mps / 1000;
  let remaining = npc.motion.loop && total > 0 ? traveled % total : Math.min(traveled, total);
  for (let i = 1; i < full.length; i++) {
    const leg = length(full[i - 1], full[i]);
    if (remaining <= leg && leg > 0) {
      const point = npcPosition(npc, now)!;
      return { before: [...full.slice(0, i), point], after: [point, ...full.slice(i)] };
    }
    remaining -= leg;
  }
  const point = full[full.length - 1];
  return { before: [...full], after: [point] };
}

export function backToSpawn(npc: Npc, now: number) {
  const spawn = localRoute().points[0];
  const { before, after } = splitRoute(npc, now);
  before.reverse();
  const candidates = [
    npc.motion.loop ? [...after, ...npc.motion.points.slice(1)] : after,
    npc.motion.loop ? [...before, ...npc.motion.points.slice().reverse()] : before,
  ].flatMap(points => {
    const index = points.findIndex(point => length(point, spawn) < .0001);
    return index < 0 ? [] : [points.slice(0, index + 1)];
  });
  const shortest = candidates.sort((a, b) => walkingDistance(a) - walkingDistance(b))[0];
  if (!shortest) throw new ApiError(409, "EVENT_ROUTE_UNAVAILABLE", "현재 위치에서 확인된 상황 이동 경로를 찾을 수 없습니다.");
  return shortest;
}

export function eventApproach(route: Route) {
  const points = route.points;
  if (route.kind === "road") {
    // Respond from the accessible approach before entering flood water or the barrier.
    const end = points[points.length - 1];
    const stop = points.findLastIndex(point => length(point, end) >= 3);
    if (stop > 0) return points.slice(0, stop + 1);
  }
  return points;
}

export function crosswalkApproach(route: Route): Route | undefined {
  // CW00 spans z=41.5–58.5. Stop on the audited north sidewalk, before the stripes.
  const northCurb = route.points.findIndex(point => point[2] < 59.5);
  if (northCurb < 1 || route.points[northCurb][2] < 59.1) return undefined;
  return { ...route, points: route.points.slice(0, northCurb + 1) };
}

const shortestWalk = walkingNetwork([
  localRoute().points,
  ...Object.keys(routes).flatMap(code => {
    const route = auditedEventRoute(code);
    const approach = route && (code === CROSSWALK_EVENT ? crosswalkApproach(route) : route);
    return approach ? [eventApproach(approach)] : [];
  }),
]);

export function walkingPath(start: Point, end: Point) {
  const points = shortestWalk(start, end);
  if (!points || points.length > 2048)
    throw new ApiError(409, "EVENT_ROUTE_UNAVAILABLE", "현재 위치에서 확인된 상황 이동 경로를 찾을 수 없습니다.");
  return points.length > 1 ? points : [start, end];
}

export function walkToApproach(start: Point, approach: Point[], code: string) {
  // Wallet visibility depends on the direction of the last steps.
  const tail = approach.slice(code === WALLET_EVENT ? -4 : -1);
  const points = [...walkingPath(start, tail[0]), ...tail.slice(1)];
  if (points.length === 2 && length(points[0], points[1]) === 0) {
    // Motion storage requires two distinct points even at co-located entrances.
    const neighbor = approach.findLast(point => length(start, point) > 0)!;
    const step = start.map((value, axis) => value + .001 * (neighbor[axis] - value));
    return [start, step, tail[0]];
  }
  return points;
}

export function planEventWalk(npc: Npc, now: number, situation: { id: string; code: string }, route: Route): EventWalk {
  const approach = eventApproach(route);
  const points = walkToApproach(npcPosition(npc, now)!, approach, situation.code);
  const motion = { ...npc.motion, loop: false, speed_mps: localRoute().speed_mps * 4 };
  const walk: EventWalk = {
    ...motion, situation_id: situation.id, event_code: situation.code, event_kind: route.kind, direct_walk: true,
    points,
  };
  if (route.kind === "encounter") {
    // Target patrols the same verified footpath and can cross the approach anywhere in this segment.
    const patrol = approach.slice(-8);
    walk.encounter = situation.code === PARK_MUSIC_EVENT
      ? { ...motion, points: [patrol.at(-1)!, patrol.at(-1)!], speed_mps: 0 }
      : { ...motion, points: [...patrol, ...patrol.slice(1, -1).reverse()], speed_mps: .65, loop: true };
    walk.encounter_epoch = new Date(now).toISOString();
  }
  return walk;
}

export function eventWalkEnd(walk: Motion, epoch: number) {
  return Math.ceil(epoch + walkingDistance(walk.points) / walk.speed_mps * 1000);
}

export function skippedWalk(walk: Motion & Partial<EventWalk>, now: number) {
  // Keep the full approach so the event retains its arrival position.
  const delay = walk.event_code === BUS_STOP_EVENT ? busChoiceDelayMs : 0;
  const encounter = walk.encounter;
  // Leave room between the citizen and the encounter partner at the route end.
  const stopShortMs = encounter ? Math.round(800 / walk.speed_mps) : 0;
  const epoch = new Date(now - eventWalkEnd(walk, 0) - delay + stopShortMs);
  if (!encounter || encounter.speed_mps === 0) return { walk, epoch };
  const destination = walk.points.at(-1)!;
  const meetingIndex = encounter.points.findIndex(point => length(point, destination) < .0001);
  const meetingMs = Math.round(walkingDistance(encounter.points.slice(0, meetingIndex + 1)) / encounter.speed_mps * 1000);
  return { walk: { ...walk, encounter_epoch: new Date(now - meetingMs).toISOString() }, epoch };
}

export function seesWallet(npc: Npc, at: number) {
  const point = npcPosition(npc, at);
  const before = npcPosition(npc, at - 350);
  if (!point || !before || length(point, walletPoint) > 1.35) return false;
  const dx = point[0] - before[0], dz = point[2] - before[2];
  const wx = walletPoint[0] - point[0], wz = walletPoint[2] - point[2];
  // The wallet lies on the open, audited approach. Require it in front of
  // the citizen's approach, within a 55-degree half-angle at reading distance.
  const scale = Math.hypot(dx, dz) * Math.hypot(wx, wz);
  return scale > 0 && dx * wx + dz * wz >= scale * Math.cos(55 * Math.PI / 180);
}

export function busStopActors(walk: Motion, epoch: number, arrived = false) {
  const { map_version, path_version } = walk;
  const cutStart = arrived ? epoch - queueCutDurationMs
    : eventWalkEnd(walk, epoch) + queueCutLeadMs;
  const actor = (number: number, character: string, points: Point[], speed: number, at: number, role: string) => ({
    npc_id: `ee000000-0000-4000-8000-00000000004${number}`,
    character_id: character,
    event_role: role,
    epoch: new Date(at).toISOString(),
    motion: { map_version, path_version, points, speed_mps: speed, loop: false },
  });
  return [
    ...busQueue.map((point, index) => actor(index + 1, `npc_0${index + 3}`, [point, point], 0, epoch, "bus_passenger")),
    actor(4, "npc_02", queueCutPath, queueCutterSpeed, cutStart, "queue_cutter"),
  ];
}

export function eventArrival(walk: EventWalk, epoch: number, from: number, now: number) {
  const end = eventWalkEnd(walk, epoch);
  if (walk.event_code === CROSSWALK_EVENT) {
    return now >= end + 500 && isCrosswalkRed(now) ? now : null;
  }
  if (walk.event_code === WALLET_EVENT) {
    const noticeAt = end + walletNoticeMs;
    const citizen = { npc_id: "", epoch: new Date(epoch).toISOString(), motion: walk };
    return now >= noticeAt && seesWallet(citizen, end) ? noticeAt : null;
  }
  if (walk.event_code === BUS_STOP_EVENT) {
    // Let the cutter settle at the head of the queue before opening the choices.
    const choiceAt = end + busChoiceDelayMs;
    return now >= choiceAt ? choiceAt : null;
  }
  const started = new Date(epoch).toISOString();
  if (!walk.encounter) return now >= end ? end : null;
  const player: Npc = { npc_id: "", epoch: started, motion: walk };
  const target: Npc = { npc_id: "", epoch: walk.encounter_epoch ?? started, motion: walk.encounter };
  const approach = Math.max(epoch, end - 7000 / walk.speed_mps);
  for (let at = Math.max(approach, from); at <= now; at = Math.min(now, at + 50)) {
    if (length(npcPosition(player, at)!, npcPosition(target, at)!) <= 1.35) return Math.ceil(at);
    if (at === now) break;
  }
  return null;
}

export function stopAtEvent(npc: Npc, at: number) {
  const { before, after } = splitRoute(npc, at);
  const point = after[0];
  const neighbor = before.findLast(sample => length(sample, point) > 0) ??
    after.find(sample => length(sample, point) > 0)!;
  return [point, neighbor];
}

export function eventReturn(walk: Motion & { hub_index: number }, epoch: Date, at: number): Motion & { test_return: true } {
  const before = splitRoute({ npc_id: "", epoch: epoch.toISOString(), motion: walk }, at).before;
  const points = before.slice(walk.hub_index).reverse();
  const { map_version, path_version } = walk;
  return { map_version, path_version, points, speed_mps: localRoute().speed_mps, loop: false, test_return: true };
}
