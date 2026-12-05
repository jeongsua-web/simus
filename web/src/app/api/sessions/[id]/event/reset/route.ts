import { NextRequest } from "next/server";
import { ApiError, authenticate, checkOrigin, handle, json, requireOpen, transaction, uuid } from "@/lib/api";
import { V003_MAP_VERSION, V003_PATH_VERSION } from "@/lib/city/city-builds";
import { joinSession } from "@/lib/npc/participant-npcs";
import { createParticipant, setParticipantCookie } from "@/lib/participants/participant-credentials";
import { readProfile } from "@/lib/participants/participant-profiles";
import { requireV003Local } from "@/lib/routes/v003-local-event";

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    requireV003Local();
    checkOrigin(request);
    const sid = uuid((await params).id, "session_id");
    const participant = await transaction(async db => {
      const pid = await authenticate(db, request);
      if (!pid) throw new ApiError(401, "UNAUTHORIZED", "참여 인증이 필요합니다.");
      const session = (await db.query("SELECT npc_motion FROM simus.simulation_sessions WHERE id=$1 FOR UPDATE", [sid])).rows[0];
      if (session?.npc_motion?.map_version !== V003_MAP_VERSION || session.npc_motion?.path_version !== V003_PATH_VERSION) {
        throw new ApiError(404, "SESSION_NOT_FOUND", "v003 로컬 테스트 회차를 찾을 수 없습니다.");
      }
      await requireOpen(db, sid);
      const { profile } = await readProfile(db, sid, pid);
      if (!profile) throw new ApiError(409, "PROFILE_REQUIRED", "테스트 회차에 먼저 입장해 주세요.");

      const fresh = await createParticipant(db);
      await joinSession(db, sid, fresh.participant_id);
      await db.query(`UPDATE simus.participant_sessions SET nickname=$3, mbti=$4, department_id=$5,
        character_id=$6, glasses_id=$7, profile_completed_at=clock_timestamp()
        WHERE session_id=$1 AND participant_id=$2`, [
        sid, fresh.participant_id, profile.nickname, profile.mbti, profile.department_id, profile.character_id, profile.glasses_id,
      ]);
      await requireOpen(db, sid);
      return fresh;
    });
    const response = json({ participant_id: participant.participant_id }, 201);
    setParticipantCookie(response, participant.token);
    return response;
  });
}
