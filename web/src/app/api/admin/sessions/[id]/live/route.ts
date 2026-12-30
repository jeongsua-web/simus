import type { NextRequest } from "next/server";
import type { PoolClient } from "pg";
import { ApiError, body, checkOrigin, handle, json, transaction, uuid } from "@/lib/api";
import { adminSubject, requireAdmin } from "@/lib/auth/admin-auth";
import { cityStatLabels, type CityStat } from "@/lib/city/admin-city-stats";
import { readNpcs } from "@/lib/npc/participant-npcs";
import { onlineParticipant } from "@/lib/participants/online-presence";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

async function readLiveCity(db: PoolClient, sessionId: string) {
  const result = await db.query(`SELECT s.status,s.starts_at,s.scheduled_end_at,
      statement_timestamp() AS server_time,
      s.status='RUNNING' AND s.starts_at<=statement_timestamp()
        AND statement_timestamp()<s.scheduled_end_at AS editable,
      CASE WHEN c.session_id IS NOT NULL THEN jsonb_build_object(
        'version',c.version::text,'happiness',c.happiness::float8,'safety',c.safety::float8,
        'cleanliness',c.cleanliness::float8,'pollution',o.overall_pollution::float8) END AS stats
    FROM simus.simulation_sessions s LEFT JOIN simus.city_states c ON c.session_id=s.id
    LEFT JOIN simus.overall_pollution o ON o.session_id=s.id WHERE s.id=$1`, [sessionId]);
  if (!result.rowCount) throw new ApiError(404, "SESSION_NOT_FOUND", "회차를 찾을 수 없습니다.");
  return result.rows[0];
}

export async function GET(request: NextRequest, context: Context) {
  return handle(async () => {
    const subject = await adminSubject(request);
    const sessionId = uuid((await context.params).id, "session_id");
    const target = request.nextUrl.searchParams.get("npc_id");
    const npcId = target === null ? null : uuid(target, "npc_id");
    return json(await transaction(async db => {
      await requireAdmin(db, subject);
      const city = await readLiveCity(db, sessionId);
      if (city.status !== "RUNNING") return { ...city, participants: [], snapshot: null };
      const participants = await db.query(`SELECT ps.participant_id,ps.npc_id,ps.nickname,ps.mbti,ps.character_id,ps.glasses_id,
          d.name AS department_name,p.last_seen_at,ps.joined_at,
          COALESCE(a.x_score,0)::text AS x_score,COALESCE(a.y_score,0)::text AS y_score,
          COALESCE(a.response_count,0)::text AS response_count
        FROM simus.participant_sessions ps JOIN simus.participants p ON p.id=ps.participant_id
        LEFT JOIN simus.departments d ON d.id=ps.department_id
        LEFT JOIN simus.participant_alignments a ON a.session_id=ps.session_id AND a.participant_id=ps.participant_id
        WHERE ps.session_id=$1 AND ${onlineParticipant}
        ORDER BY ps.nickname,ps.npc_id`, [sessionId]);
      const selected = npcId && participants.rows.find(p => p.npc_id === npcId);
      const snapshot = selected || (!npcId && participants.rowCount)
        ? await readNpcs(db, sessionId, selected ? selected.participant_id : undefined, { syncEvents: false })
        : null;
      if (snapshot && !npcId) {
        const onlineIds = new Set(participants.rows.map(p => p.npc_id));
        snapshot.npcs = snapshot.npcs.filter((npc: { npc_id: string }) => onlineIds.has(npc.npc_id));
      }
      return { ...city, participants: participants.rows.map(({ participant_id, ...profile }) => {
        void participant_id;
        return profile;
      }), snapshot };
    }));
  });
}

export async function PATCH(request: NextRequest, context: Context) {
  return handle(async () => {
    checkOrigin(request);
    const subject = await adminSubject(request);
    const sessionId = uuid((await context.params).id, "session_id");
    const { request_key, changes } = await body(request);
    const requestKey = uuid(request_key, "request_key");
    if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
      throw new ApiError(400, "INVALID_STATS", "조절할 도시 스탯을 선택해 주세요.");
    }
    const input = changes as Record<string, unknown>;
    const keys = Object.keys(input);
    if (!keys.length || keys.some(key => !Object.hasOwn(cityStatLabels, key))) {
      throw new ApiError(400, "INVALID_STATS", "조절할 도시 스탯을 선택해 주세요.");
    }
    for (const key of keys) {
      const value = input[key];
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
        throw new ApiError(400, "INVALID_STATS", "도시 스탯에는 0~100 사이 숫자를 입력해 주세요.");
      }
    }
    const patch = input as Partial<Record<CityStat, number>>;
    return json(await transaction(async db => {
      const adminId = await requireAdmin(db, subject);
      // Use the same session lock as choices and lifecycle transitions.
      await db.query("SELECT id FROM simus.simulation_sessions WHERE id=$1 FOR UPDATE", [sessionId]);
      const city = await readLiveCity(db, sessionId);
      const prior = await db.query(`SELECT session_id=$3 AND changes=$4 AS matches
        FROM simus.admin_city_adjustments WHERE admin_id=$1 AND request_key=$2`,
        [adminId, requestKey, sessionId, input]);
      if (prior.rowCount) {
        if (!prior.rows[0].matches) throw new ApiError(409, "REQUEST_KEY_CONFLICT", "같은 요청 키는 같은 도시 스탯 변경에만 사용할 수 있습니다.");
        return city;
      }
      if (!city.editable) throw new ApiError(409, "SESSION_CLOSED", "진행 시간이 끝난 회차의 도시 스탯은 변경할 수 없습니다.");
      if (!city.stats || (patch.pollution !== undefined && city.stats.pollution === null)) {
        throw new ApiError(409, "STATE_NOT_READY", "도시 상태가 아직 준비되지 않았습니다.");
      }
      if (patch.pollution !== undefined && patch.pollution !== city.stats.pollution) {
        // Scale regional values toward the appropriate endpoint so their weighted
        // mean reaches the target while keeping their relative order.
        await db.query(`UPDATE simus.region_states r SET pollution=
          CASE WHEN $2::numeric > o.overall_pollution THEN
            r.pollution + (100-r.pollution)*($2-o.overall_pollution)/(100-o.overall_pollution)
          ELSE r.pollution*$2/NULLIF(o.overall_pollution,0) END, updated_at=clock_timestamp()
          FROM simus.overall_pollution o WHERE r.session_id=$1 AND o.session_id=r.session_id
            AND o.overall_pollution<>$2`, [sessionId, patch.pollution]);
      }
      await db.query(`UPDATE simus.city_states SET happiness=COALESCE($2,happiness),
        safety=COALESCE($3,safety),cleanliness=COALESCE($4,cleanliness),
        version=version+1,updated_at=clock_timestamp() WHERE session_id=$1`, [
        sessionId, patch.happiness ?? null, patch.safety ?? null, patch.cleanliness ?? null,
      ]);
      const updated = await readLiveCity(db, sessionId);
      if (!updated.editable) throw new ApiError(409, "SESSION_CLOSED", "회차의 진행 시간이 끝났습니다.");
      await db.query(`INSERT INTO simus.admin_city_adjustments(session_id,state_version,admin_id,request_key,changes)
        VALUES($1,$2,$3,$4,$5)`, [sessionId, updated.stats.version, adminId, requestKey, input]);
      return updated;
    }));
  });
}
