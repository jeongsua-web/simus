import { NextRequest } from "next/server";
import { ApiError, authenticate, checkOrigin, handle, json, participantCookie, transaction } from "@/lib/api";
import { createParticipant, setParticipantCookie } from "@/lib/participants/participant-credentials";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return handle(async () => {
    const payload = await transaction(async db => {
      const participantId = await authenticate(db, request);
      if (!participantId) throw new ApiError(401, "UNAUTHORIZED", "참여 인증이 만료되었거나 유효하지 않습니다.");
      const latest = await db.query(`SELECT s.id, s.name, s.status, s.starts_at, s.scheduled_end_at,
          s.finalized_at, count(r.id)::int AS response_count,
          (SELECT count(*)::int FROM simus.session_situations t WHERE t.session_id=s.id) AS situation_count
        FROM simus.participant_sessions ps
        JOIN simus.simulation_sessions s ON s.id=ps.session_id
        LEFT JOIN simus.choice_records r ON r.session_id=ps.session_id AND r.participant_id=ps.participant_id
        WHERE ps.participant_id=$1
        GROUP BY s.id, ps.joined_at
        ORDER BY ps.joined_at DESC, s.id`, [participantId]);
      return { latest_session: latest.rows[0] ?? null, history: latest.rows.filter(row => row.status === "FINALIZED") };
    });
    return json(payload);
  });
}

export async function POST(request: NextRequest) {
  return handle(async () => {
    checkOrigin(request);
    const result = await transaction(async db => {
      const existing = await authenticate(db, request);
      if (existing) {
        await db.query("UPDATE simus.participants SET last_seen_at=clock_timestamp() WHERE id=$1", [existing]);
        return { participant_id: existing, token: null };
      }
      if (request.cookies.has(participantCookie) && request.nextUrl.searchParams.get("restart") !== "1") {
        throw new ApiError(401, "PARTICIPANT_AUTH_EXPIRED", "참여 인증이 만료되었습니다.");
      }
      return createParticipant(db);
    });
    const response = json({ participant_id: result.participant_id }, result.token ? 201 : 200);
    if (result.token) setParticipantCookie(response, result.token);
    return response;
  });
}
