import type { PoolClient } from "pg";
import { npcPosition, type Npc } from "@/app/participate/lib/npc-motion";
import { guidanceMotion, guidancePosition, resumedNpc, projectedRevision } from "./npc-graph-motion";
import { participantMotion } from "./participant-npc-motion";
import { ApiError } from "../api";
import { syncNpcEvents } from "./npc-events";
import { auditedEventRoute, BUS_STOP_EVENT, busStopActors, CROSSWALK_EVENT, CROSSWALK_SIGNAL, eventTestsEnabled, PARK_MUSIC_EVENT, parkMusicResponse } from "../routes/v003-event-routes";

import { v003ChoiceReaction } from "../routes/v003-choice-reactions";
import { V003_MAP_VERSION } from "../city/city-builds";
// Caller holds the session row lock, shared with choices and lifecycle transitions.
export async function joinSession(db: PoolClient, sessionId: string, participantId: string) {
  const prior = await db.query(`SELECT npc_id FROM simus.participant_sessions
    WHERE session_id=$1 AND participant_id=$2`, [sessionId, participantId]);
  if (prior.rowCount) return false;
  const open = await db.query(`SELECT npc_motion FROM simus.simulation_sessions WHERE id=$1
    AND status='RUNNING' AND starts_at<=clock_timestamp() AND clock_timestamp()<scheduled_end_at`, [sessionId]);
  if (!open.rowCount) throw new ApiError(409, "SESSION_CLOSED", "회차 입장이 종료되었거나 아직 시작되지 않았습니다.");
  if (!open.rows[0].npc_motion) throw new ApiError(409, "NPC_MOTION_NOT_CONFIGURED", "회차의 NPC 경로가 아직 설정되지 않았습니다.");
  const motion = participantMotion(open.rows[0].npc_motion, `${sessionId}:${participantId}`);
  await db.query(`INSERT INTO simus.participant_sessions(session_id,participant_id,joined_at,npc_motion)
    VALUES($1,$2,clock_timestamp(),$3)`, [sessionId, participantId, motion]);
  await db.query(`INSERT INTO simus.participant_alignments(session_id,participant_id)
    VALUES($1,$2) ON CONFLICT DO NOTHING`, [sessionId, participantId]);
  // A request that crosses the scheduled deadline must roll back its membership.
  const stillOpen = await db.query(`SELECT 1 FROM simus.simulation_sessions
    WHERE id=$1 AND clock_timestamp()<scheduled_end_at`, [sessionId]);
  if (!stillOpen.rowCount) throw new ApiError(409, "SESSION_CLOSED", "회차 입장이 종료되었습니다.");
  return true;
}

export async function readNpcs(db: PoolClient, sessionId: string, participantId?: string,
  { syncEvents = true } = {}) {
  const litter = syncEvents ? await syncNpcEvents(db, sessionId, participantId) : undefined;
  // One statement gives lifecycle, clock and membership the same snapshot.
  const result = await db.query(`WITH snapshot AS (
    SELECT s.*,statement_timestamp() AS server_time,
      LEAST(s.scheduled_end_at,s.end_requested_at) AS freeze_at
    FROM simus.simulation_sessions s WHERE id=$1 AND status<>'DRAFT'
  ) SELECT s.id AS session_id,s.status,s.server_time,s.freeze_at,
    COALESCE(s.npc_motion->>'map_version',(SELECT p.npc_motion->>'map_version' FROM simus.participant_sessions p WHERE p.session_id=s.id ORDER BY p.npc_id LIMIT 1)) AS map_version,
    COALESCE(s.npc_motion->>'path_version',(SELECT p.npc_motion->>'path_version' FROM simus.participant_sessions p WHERE p.session_id=s.id ORDER BY p.npc_id LIMIT 1)) AS path_version,
    LEAST(s.server_time,s.freeze_at) AS motion_time,
    s.server_time>=s.freeze_at AS frozen,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'npc_id',p.npc_id,'character_id',p.character_id,'glasses_id',p.glasses_id,'epoch',p.joined_at,'motion',p.npc_motion) ORDER BY p.npc_id)
      FROM simus.participant_sessions p WHERE p.session_id=s.id
      AND ($2::uuid IS NULL OR p.participant_id=$2)), '[]'::jsonb) AS npcs
    FROM snapshot s`, [sessionId, participantId ?? null]);
  if (!result.rowCount) throw new ApiError(404, "SESSION_NOT_FOUND", "공개된 회차를 찾을 수 없습니다.");
  if (participantId && result.rows[0].npcs.length === 0)
    throw new ApiError(404, "NOT_JOINED", "이 회차에 입장한 기록이 없습니다.");
  const snapshot = result.rows[0];
  if (litter) snapshot.litter_point = litter;
  if (participantId && snapshot.map_version === V003_MAP_VERSION && eventTestsEnabled())
    snapshot.event_walks = true;
  const states = await db.query(`SELECT p.npc_id,st.*,e.started_at,e.place_id AS event_place_id,
      t.code AS event_code,e.id AS event_id,c.choice_id
    FROM simus.participant_sessions p JOIN simus.npc_event_states st USING(session_id,participant_id)
    LEFT JOIN simus.npc_events e ON e.session_id=p.session_id AND e.participant_id=p.participant_id AND e.status='ACTIVE'
    LEFT JOIN simus.session_situations t ON t.session_id=e.session_id AND t.id=e.situation_id
    LEFT JOIN simus.choice_records c ON c.session_id=e.session_id AND c.participant_id=e.participant_id
      AND c.event_id=e.id AND p.participant_id=$2
    WHERE p.session_id=$1`, [sessionId, participantId ?? null]);
  const roamingEventRoute = (st: { event_place_id?: string; guidance_point?: number[] }) =>
    st.event_place_id && !st.guidance_point && snapshot.map_version === V003_MAP_VERSION &&
    (process.env.SIMUS_V003_LOCAL_TEST === "1" || st.event_place_id === PARK_MUSIC_EVENT)
    ? auditedEventRoute(st.event_place_id) : undefined;
  const ownState = participantId && states.rows.find(st => st.npc_id === snapshot.npcs[0]?.npc_id);
  if (ownState?.guidance_motion?.event_code)
    snapshot.guidance_event_code = ownState.guidance_motion.event_code;
  if (participantId && snapshot.map_version === V003_MAP_VERSION) {
    snapshot.crosswalk_signal = {
      ...CROSSWALK_SIGNAL,
      held_red: Boolean(ownState?.started_at &&
        (ownState.guidance_motion?.event_code === CROSSWALK_EVENT || ownState.event_place_id === CROSSWALK_EVENT)),
    };
  }
  const encounter = ownState && ownState.guidance_motion?.encounter;
  const roamingRoute = ownState ? roamingEventRoute(ownState) : undefined;
  if ((ownState?.event_code === PARK_MUSIC_EVENT || ownState?.guidance_motion?.event_code === PARK_MUSIC_EVENT) &&
      snapshot.map_version === V003_MAP_VERSION && !snapshot.frozen) {
    snapshot.park_music = { response: parkMusicResponse(ownState.choice_id) ?? "playing" };
  }
  if (ownState && snapshot.map_version === V003_MAP_VERSION && !snapshot.frozen) {
    if (ownState.event_code === "EXHIBITION_08" || ownState.event_code === "EXHIBITION_15")
      snapshot.cafe_event = ownState.event_code;
    const reaction = v003ChoiceReaction(ownState.event_code, ownState.choice_id);
    if (reaction) snapshot.choice_reaction = { event_id: ownState.event_id, prop: reaction.prop, motion: reaction.motion };
  }
  if (ownState?.guidance_motion?.event_code === BUS_STOP_EVENT) {
    snapshot.event_npcs = busStopActors(ownState.guidance_motion, new Date(ownState.guidance_started_at).getTime());
  } else if (roamingRoute && ownState.event_place_id === BUS_STOP_EVENT) {
    snapshot.event_npcs = busStopActors(snapshot.npcs[0].motion, new Date(ownState.started_at).getTime(), true);
  } else if (encounter || roamingRoute?.kind === "encounter") {
    const guidance = ownState.guidance_motion;
    const code = guidance?.event_code ?? ownState.event_place_id;
    const role = ({ EXHIBITION_05: "child", [PARK_MUSIC_EVENT]: "park_music_listener",
      EXHIBITION_16: "carrier", EXHIBITION_18: "cat" } as Record<string, string>)[code] ?? "citizen";
    const epoch = new Date(guidance ? guidance.encounter_epoch ?? ownState.guidance_started_at : ownState.started_at).getTime();
    snapshot.event_npcs = Array.from({ length: code === "EXHIBITION_21" ? 2 : 1 }, (_, index) => {
      const point = roamingRoute?.points.at(-1 - index);
      const actor = {
        npc_id: `ee000000-0000-4000-8000-000000000${code.slice(-2)}${index + 1}`,
        character_id: index ? "npc_03" : "npc_02", event_role: role,
        epoch: new Date(point ? ownState.started_at : epoch - index * 2300).toISOString(),
        motion: point ? { ...snapshot.npcs[0].motion, points: [point, point], speed_mps: 0, loop: false } : encounter,
      };
      // The participant stops for ACTIVE and RESULT; keep their encounter partner
      // at the same authoritative meeting time until confirmation clears guidance.
      if (ownState.started_at && !point) {
        const meeting = npcPosition(actor, new Date(ownState.started_at).getTime());
        if (meeting) return { ...actor, epoch: new Date(ownState.started_at).toISOString(),
          motion: { ...encounter, points: [meeting, meeting], speed_mps: 0 } };
      }
      return actor;
    });
  }
  snapshot.npcs = snapshot.npcs.map((npc: Npc) => {
    const st = states.rows.find(r => r.npc_id === npc.npc_id);
    if (!st) return npc;
    if (npc.motion.map_version === V003_MAP_VERSION && !st.guidance_point && !st.resume_motion) {
      const point = npc.motion.points[0];
      return { ...npc, motion: { ...npc.motion, points: [point, point], speed_mps: 0, revision: Number(st.motion_revision) } };
    }
    npc = { ...npc, motion: st.resume_motion ?? npc.motion };
    const at = new Date(st.started_at ?? snapshot.motion_time).getTime();
    const resumed = resumedNpc(st, npc.motion, at);
    const revision = projectedRevision(st, npc.motion, at);
    let projected = { ...npc, epoch: resumed.epoch, motion: { ...resumed.motion, revision } };
    if (st.guidance_point) projected = { ...projected, epoch: new Date(st.guidance_started_at).toISOString(), motion: { ...guidanceMotion(st, npc.motion), revision } };
    if (st.started_at) {
      const point = st.guidance_point ? guidancePosition(st, npc.motion, at) : npcPosition(projected as Parameters<typeof npcPosition>[0], at);
      if (point) return { ...projected, hidden: (st.guidance_motion?.event_kind ?? roamingEventRoute(st)?.kind) === "entrance",
        epoch: new Date(st.started_at).toISOString(), motion: { ...projected.motion, points: [point, point], speed_mps: 0, freeze_at: new Date(st.started_at).toISOString() } };
    }
    return projected;
  });
  return snapshot;
}
