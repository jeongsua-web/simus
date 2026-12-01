import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { ApiError, authenticate, handle, transaction, uuid } from "@/lib/api";
import { V003_MAP_VERSION } from "@/lib/city/city-builds";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; version: string }> };

function serve(request: NextRequest, context: Context) {
  return handle(async () => {
    const { id, version } = await context.params;
    const sessionId = uuid(id, "session_id");
    const noStore = { "Cache-Control": "no-store" };
    if (!/^\d{1,19}$/.test(version)) return new NextResponse(null, { status: 404, headers: noStore });
    const eligible = await transaction(async db => {
      if (!await authenticate(db, request)) throw new ApiError(401, "UNAUTHORIZED", "참여자 쿠키가 필요합니다.");
      const result = await db.query(`SELECT 1 FROM simus.session_results r
        JOIN simus.simulation_sessions s ON s.id=r.session_id
        WHERE s.id=$1 AND s.status='FINALIZED' AND r.final_state_version::text=$2
          AND s.npc_motion->>'map_version'=$3`, [sessionId, version, V003_MAP_VERSION]);
      return Boolean(result.rowCount);
    });
    if (!eligible) return new NextResponse(null, { status: 404, headers: noStore });
    const root = process.env.SIMUS_RESULT_VIDEO_DIR || path.join(tmpdir(), "simus-result-videos");
    const file = path.join(root, `${sessionId}-${version}.mp4`);
    const info = await stat(file).catch(() => null);
    if (!info?.isFile() || !info.size) return new NextResponse(null, { status: 202, headers: noStore });
    const headers = new Headers({
      "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600",
    });
    let start = 0;
    let end = info.size - 1;
    const range = request.method === "GET" ? request.headers.get("range") : null;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match?.[1]) {
        start = Number(match[1]);
        if (match[2]) end = Math.min(end, Number(match[2]));
      } else if (match?.[2]) {
        start = Math.max(0, info.size - Number(match[2]));
      } else {
        start = info.size;
      }
      if (start > end) return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
      headers.set("Content-Range", `bytes ${start}-${end}/${info.size}`);
    }
    headers.set("Content-Length", String(end - start + 1));
    const body = request.method === "HEAD" ? null
      : Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream<Uint8Array>;
    return new NextResponse(body, { status: range ? 206 : 200, headers });
  });
}

export const GET = serve;
export const HEAD = serve;
