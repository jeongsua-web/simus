import type { NpcSpeedMultiplier } from "./lib/npc-motion";

export type SessionStatus = "RUNNING" | "CLOSING" | "FINALIZED";
export type Choice = { id: string; label: string };
export type Situation = { id: string; code?: string; title: string; body: string; choices: Choice[] };
export type Session = {
  id: string; name: string; status: SessionStatus; accepting_choices: boolean;
  auto_cutoff_at?: string | null; starts_at?: string | null; scheduled_end_at?: string | null; finalized_at?: string | null;
  situations: Situation[];
};
export type LatestSession = Omit<Session, "accepting_choices" | "situations"> & {
  response_count: number; situation_count: number;
};
export type OwnResponse = { event_id?: string | null; request_key?: string; situation_id: string; choice_id: string; received_at: string };
export type Submission = { event_id?: string; session_id: string; situation_id: string; choice_id: string; request_key: string; play_reaction?: boolean };
export type Department = { id: string; faculty: string; name: string };
export type Profile = { character_id: string; glasses_id: string; nickname: string; department_id: string; department_name: string; mbti: string; citizen_no: string };
export type ApiError = { error?: { code?: string; message?: string } };

export type EventState = {
  phase: "WAITING" | "GUIDING" | "ACTIVE" | "RESULT" | "CLOSED";
  can_start: boolean;
  can_skip_travel?: boolean;
  plaza_completed?: boolean;
  situations_remaining?: number;
  test_situations?: { id: string; code: string; title: string }[];
  can_reset_responses?: boolean;
  speed_multiplier?: NpcSpeedMultiplier;
  waiting_for_crosswalk?: boolean;
  outcome?: { city: { happiness: number; safety: number; cleanliness: number }; music_response?: "quiet" | "louder"; reaction?: { caption: string } };
  server_time: string;
  waiting_since: string | null;
  deadline_at: string | null;
  event: { id: string; situation_id: string; trigger_kind: string; started_at: string; situation: Situation } | null;
};
