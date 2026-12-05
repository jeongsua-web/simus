import type { PoolClient } from "pg";
import { ApiError, hashToken } from "../api";
import { readProfile } from "./participant-profiles";

type ResultReadOptions = { includeProfile?: boolean; includeSharedCitizen?: boolean };

// Links issued before citizen cards were shareable retain their original scope.
export const hashCitizenResultToken = (token: string) => hashToken(`result-with-citizen:${token}`);

export async function readParticipantResult(
  db: PoolClient,
  sessionId: string,
  participantId: string,
  options: ResultReadOptions = {},
) {
  const session = await db.query(`SELECT id,name,status,npc_motion->>'map_version' AS map_version,
    (SELECT count(*)::int FROM simus.session_situations WHERE session_id=$1) AS situation_count
    FROM simus.simulation_sessions WHERE id=$1`, [sessionId]);
  if (!session.rowCount) throw new ApiError(404, "SESSION_NOT_FOUND", "회차를 찾을 수 없습니다.");
  if (session.rows[0].status !== "FINALIZED") throw new ApiError(409, "RESULT_NOT_FINALIZED", "회차가 아직 확정되지 않았습니다.");
  const member = await db.query(`SELECT a.response_count::text AS response_count
    FROM simus.participant_sessions p LEFT JOIN simus.participant_alignments a
      ON a.session_id=p.session_id AND a.participant_id=p.participant_id
    WHERE p.session_id=$1 AND p.participant_id=$2`, [sessionId, participantId]);
  const own = member.rowCount ? await db.query(`SELECT session_id,x_score::text,y_score::text,response_count::text,alignment_code,interpretation,finalized_at
    FROM simus.participant_results WHERE session_id=$1 AND participant_id=$2`, [sessionId, participantId]) : null;
  const city = await db.query(`SELECT final_state_version::text AS version,happiness::float8,safety::float8,
    cleanliness::float8,overall_pollution::float8,
    (rules_snapshot->'initial_city_state'->>'happiness')::float8 AS initial_happiness,
    (rules_snapshot->'initial_city_state'->>'safety')::float8 AS initial_safety,
    (rules_snapshot->'initial_city_state'->>'cleanliness')::float8 AS initial_cleanliness,
    (SELECT sum((sr.rules_snapshot->'initial_region_pollution'->>r.code)::numeric*r.aggregation_weight)
      /sum(r.aggregation_weight) FROM simus.session_regions r WHERE r.session_id=sr.session_id)::float8 AS initial_overall_pollution
    FROM simus.session_results sr WHERE session_id=$1`, [sessionId]);
  const responseCount = Number(member.rows[0]?.response_count ?? 0);
  const cityRow = city.rows[0] ?? null;
  const hasInitialCity = cityRow && [cityRow.initial_happiness, cityRow.initial_safety, cityRow.initial_cleanliness]
    .every(value => typeof value === "number" && Number.isFinite(value));
  const profile = (options.includeProfile || options.includeSharedCitizen) && member.rowCount
    ? (await readProfile(db, sessionId, participantId)).profile
    : undefined;
  const citizen = profile ? {
    nickname: profile.nickname,
    character_id: profile.character_id,
    glasses_id: profile.glasses_id,
    citizen_no: profile.citizen_no,
    department_name: profile.department_name,
    mbti: profile.mbti,
  } : null;
  return {
    session: { id: sessionId, name: session.rows[0].name, situation_count: session.rows[0].situation_count,
      map_version: session.rows[0].map_version },
    result: responseCount > 0 ? own?.rows[0] ?? null : null,
    result_kind: !member.rowCount ? "NOT_JOINED" : responseCount === 0 ? "NO_RESPONSE" : "SCORED",
    response_count: responseCount,
    city_state: cityRow ? {
      version: cityRow.version,
      happiness: cityRow.happiness,
      safety: cityRow.safety,
      cleanliness: cityRow.cleanliness,
      overall_pollution: cityRow.overall_pollution,
    } : null,
    initial_city_state: hasInitialCity ? {
      happiness: cityRow.initial_happiness,
      safety: cityRow.initial_safety,
      cleanliness: cityRow.initial_cleanliness,
      overall_pollution: typeof cityRow.initial_overall_pollution === "number" && Number.isFinite(cityRow.initial_overall_pollution)
        ? cityRow.initial_overall_pollution : null,
    } : null,
    ...(options.includeProfile ? { profile: profile ?? null } : {}),
    ...(options.includeSharedCitizen ? { citizen } : {}),
  };
}
