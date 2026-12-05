import type { NpcSnapshot } from "../participate/lib/npc-motion";
import type { CityStats } from "@/lib/city/admin-city-stats";

export type Participant = {
  npc_id: string;
  nickname: string;
  department_name: string | null;
  mbti: string | null;
  character_id: string;
  glasses_id: string;
  last_seen_at: string;
  joined_at: string;
  x_score: string;
  y_score: string;
  response_count: string;
};

export type LiveCity = {
  status: string;
  server_time: string;
  starts_at: string | null;
  scheduled_end_at: string;
  editable: boolean;
  stats: (CityStats & { version: string }) | null;
};
export type LiveSession = LiveCity & { participants: Participant[]; snapshot: NpcSnapshot | null };
