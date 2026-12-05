import { createHash } from "node:crypto";
import type { Npc } from "@/app/participate/lib/npc-motion";
import { V003_MAP_VERSION, V003_PATH_VERSION } from "../city/city-builds";
import type { EventLocation } from "../events/event-locations";
import { auditedEventRoute, BUS_STOP_EVENT, CROSSWALK_EVENT, crosswalkApproach, eventApproach, WALLET_EVENT } from "./v003-event-routes";
import { localRoute } from "./v003-route";

type Point = number[];
type Motion = Npc["motion"];

const tours = [
  [2, 1, 4, 25],
  [17, 8, 15, 29],
  [22, 10, 3],
  [20],
  [9, 13, 5, 19],
  [6, 24],
  [21, 23, 7],
  [11, 28, 27],
  [14, 18],
  [16],
];

const codeFor = (number: number) => `EXHIBITION_${String(number).padStart(2, "0")}`;
const samePoint = (a: Point, b: Point) => a.every((value, axis) => value === b[axis]);
function roamingApproach(code: string) {
  const route = auditedEventRoute(code);
  return code === CROSSWALK_EVENT && route ? crosswalkApproach(route) : route;
}

export function isV003RoamingMap(motion: Motion) {
  return motion.map_version === V003_MAP_VERSION && motion.path_version === V003_PATH_VERSION;
}

// Use the approved plaza anchor and the ground samples from the v003 NavMesh audit.
// Change branches at a shared waypoint, following the audited segments in either direction.
const circuits = tours.map(stops => {
  const plaza = localRoute().points;
  const hub = plaza[0];
  const approaches = stops.map(number => roamingApproach(codeFor(number)));
  if (approaches.some(route => !route)) return null;
  const legs = [plaza, ...approaches.map(route => [hub, ...eventApproach(route!).slice(1)]), [hub]];
  const points = [...plaza];
  legs.slice(1).forEach((next, index) => {
    const previous = legs[index];
    let shared = 1;
    while (shared < Math.min(previous.length, next.length) && samePoint(previous[shared], next[shared])) shared++;
    points.push(...previous.slice(shared - 1, -1).reverse(), ...next.slice(shared));
  });
  if (points.length > 2048 || !samePoint(points.at(-1)!, hub))
    throw new Error("Invalid v003 roaming circuit");
  return points;
});

export function roamingMotion(npcId: string, previous?: number): Motion & { v003_roam_route: number } {
  // The per-citizen shuffle persists across polling and gives every circuit a turn.
  const seed = createHash("sha256").update(npcId).digest();
  const order = circuits.map((_, index) => index).sort((a, b) => seed[a] - seed[b]);
  const index = order[(order.indexOf(previous ?? -1) + 1) % order.length];
  const plaza = localRoute();
  const points = circuits[index] ?? [...plaza.points, ...plaza.resume_points.slice(1)];
  return {
    map_version: plaza.map_version, path_version: plaza.path_version, points,
    speed_mps: plaza.speed_mps, loop: false, v003_roam_route: index,
  };
}

export function localRoamingLocation(code: string): EventLocation | undefined {
  if (process.env.SIMUS_V003_LOCAL_TEST !== "1") return undefined;
  // The bus stop needs a staged approach with a waiting queue, then a moving cutter.
  if (code === BUS_STOP_EVENT) return undefined;
  const route = roamingApproach(code);
  if (!route) return undefined;
  return { place_id: code, map_version: V003_MAP_VERSION, point: eventApproach(route).at(-1)!,
    radius_m: code === WALLET_EVENT ? .25 : .6 };
}

export function matchesPlaza(location: EventLocation | null | undefined) {
  const approved = localRoute().event_location;
  return location?.map_version === approved.map_version &&
    location.place_id === approved.place_id && location.radius_m === approved.radius_m &&
    samePoint(location.point, approved.point);
}
