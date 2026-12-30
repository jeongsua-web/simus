import { randomBytes } from "node:crypto";
import type { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { hashToken, participantCookie } from "../api";

export async function createParticipant(db: PoolClient) {
  const token = randomBytes(32).toString("hex");
  const participant = await db.query("INSERT INTO simus.participants DEFAULT VALUES RETURNING id");
  const id = participant.rows[0].id as string;
  await db.query(`INSERT INTO simus.participant_credentials(participant_id,token_hash,expires_at)
    VALUES ($1,$2,clock_timestamp()+interval '30 days')`, [id, hashToken(token)]);
  return { participant_id: id, token };
}

export function setParticipantCookie(response: NextResponse, token: string) {
  response.cookies.set(participantCookie, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 30 * 86400,
  });
}
