import { NextRequest } from 'next/server';
import { ApiError, authenticate, body, checkOrigin, handle, json, transaction, uuid } from '@/lib/api';
import { startV003Event } from '@/lib/routes/v003-local-event';
export const runtime = 'nodejs';
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
    return handle(async () => {
        checkOrigin(request); const input = await body(request);
        const sid = uuid((await context.params).id, 'session_id');
        const key = uuid(input.request_key, 'request_key');
        const situationId = input.situation_id === undefined ? undefined : uuid(input.situation_id, 'situation_id');
        const skipTravel = input.skip_travel;
        if (skipTravel !== undefined && skipTravel !== 'start' && skipTravel !== 'guiding')
            throw new ApiError(400, 'INVALID_TRAVEL_SKIP', '이동을 건너뛸 시점을 확인해주세요.');
        return json(await transaction(async db => {
            const pid = await authenticate(db, request);
            if (!pid) throw new ApiError(401, 'UNAUTHORIZED', '먼저 입장해주세요.');
            const session = await db.query('SELECT id FROM simus.simulation_sessions WHERE id=$1 FOR UPDATE', [sid]);
            if (!session.rowCount) throw new ApiError(404, 'SESSION_NOT_FOUND', '회차가 없습니다.');
            return startV003Event(db, sid, pid, key, situationId, skipTravel);
        }));
    });
}
