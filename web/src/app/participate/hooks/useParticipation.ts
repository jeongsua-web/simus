"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pendingKey, readPending } from "../lib/pending";
import type { NpcSpeedMultiplier } from "../lib/npc-motion";
import type { ApiError, Department, LatestSession, Profile, Session, Situation, Submission, EventState, OwnResponse } from "../types";

async function errorMessage(response: Response, fallback: string) {
  try { return ((await response.json()) as ApiError).error?.message ?? fallback; }
  catch { return fallback; }
}

export function useParticipation() {
  const [session, setSession] = useState<Session | null>(null);
  const [eventState, setEventState] = useState<EventState | null>(null);
  const [eventAction, setEventAction] = useState<"start" | "skip" | "speed" | "confirm" | "reset" | null>(null);
  const [eventActionError, setEventActionError] = useState("");
  const [motionRefresh, setMotionRefresh] = useState(0);
  const [responseCount, setResponseCount] = useState(0);
  const [latestSession, setLatestSession] = useState<LatestSession | null>(null);
  const [history, setHistory] = useState<LatestSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [authExpired, setAuthExpired] = useState(false);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [answered, setAnswered] = useState<Record<string, boolean>>({});
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [pending, setPending] = useState<Submission | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [joined, setJoined] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]);
  const busy = useRef(false);
  const loadingState = useRef(false);
  const loadFinished = useRef<Promise<void>>(Promise.resolve());
  const activeSession = useRef<string | null>(null);
  const mounted = useRef(false);
  const storageReady = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const pendingRequest = useRef<Submission | null>(null);

  function rememberPending(value: Submission | null) {
    if (value) localStorage.setItem(pendingKey, JSON.stringify(value));
    else localStorage.removeItem(pendingKey);
    pendingRequest.current = value;
    setPending(value);
  }

  const loadState = useCallback(async (initial = false, restart = false) => {
    if (loadingState.current) return;
    loadingState.current = true;
    let finish!: () => void;
    loadFinished.current = new Promise<void>(resolve => { finish = resolve; });
    const abort = new AbortController();
    controller.current = abort;
    const signal = abort.signal;
    try {
      if (initial) {
        const saved = readPending(); pendingRequest.current = saved; setPending(saved); storageReady.current = true;
        const participantResponse = await fetch(restart ? "/api/participants?restart=1" : "/api/participants", { method: "POST", signal });
        if (!participantResponse.ok) {
          if (participantResponse.status === 401) setAuthExpired(true);
          throw new Error(await errorMessage(participantResponse, "참여 인증을 준비하지 못했습니다."));
        }
        if (participantResponse.status === 201) {
          if (saved) rememberPending(null);
          activeSession.current = null;
        }
      }
      const [currentResponse, meResponse] = await Promise.all([
        fetch("/api/sessions/current", { cache: "no-store", signal }),
        fetch("/api/participants", { cache: "no-store", signal }),
      ]);
      if (!currentResponse.ok) throw new Error("참여 가능한 회차를 확인하지 못했습니다.");
      if (!meResponse.ok) {
        if (meResponse.status === 401) setAuthExpired(true);
        throw new Error(await errorMessage(meResponse, "참여 기록을 확인하지 못했습니다."));
      }
      const current = (await currentResponse.json()) as { session: Session | null };
      const own = (await meResponse.json()) as { latest_session: LatestSession | null; history: LatestSession[] };
      // Joining happens only when the entry profile is submitted.
      let entry: { joined: boolean; profile: Profile | null; departments: Department[] } | null = null;
      if (current.session) {
        const profileResponse = await fetch(`/api/sessions/${current.session.id}/profile`, { cache: "no-store", signal });
        if (profileResponse.status === 401) {
          setAuthExpired(true);
          throw new Error("참여 인증이 만료되었습니다.");
        }
        if (!profileResponse.ok) throw new Error(await errorMessage(profileResponse, "입장 정보를 확인하지 못했습니다."));
        entry = await profileResponse.json();
      }
      const targetId = current.session?.id ?? own.latest_session?.id;
      let records: OwnResponse[] = [];
      if (targetId) {
        const responses = await fetch(`/api/sessions/${targetId}/responses`, { cache: "no-store", signal });
        if (responses.status === 401) {
          setAuthExpired(true);
          throw new Error("참여 인증이 만료되었습니다.");
        }
        if (!responses.ok) throw new Error("본인의 응답을 확인하지 못했습니다. 다시 시도해 주세요.");
        const data = await responses.json() as { session: Partial<Session>; responses: typeof records };
        records = data.responses;
        // Use the more recent server lifecycle; never infer CLOSING from admission alone.
        if (current.session) current.session = { ...current.session, ...data.session };
      }
      let nextEvent: EventState | null = null;
      if (current.session && entry?.joined) {
        const response = await fetch(`/api/sessions/${current.session.id}/event`, { cache: "no-store", signal });
        if (!response.ok) {
          if (response.status === 401) setAuthExpired(true);
          throw new Error(await errorMessage(response, "도시 이벤트를 확인하지 못했습니다."));
        }
        nextEvent = await response.json() as EventState;
        if (!["WAITING", "GUIDING", "ACTIVE", "RESULT", "CLOSED"].includes(nextEvent.phase) ||
            (nextEvent.phase === "ACTIVE" && (!nextEvent.event?.id || !Array.isArray(nextEvent.event.situation?.choices))) ||
            (nextEvent.phase === "RESULT" && (!nextEvent.event?.id || !nextEvent.outcome?.city)))
          throw new Error("도시 이벤트 정보를 확인하지 못했습니다.");
      }
      if (!mounted.current || signal.aborted) return;
      const changed = activeSession.current !== (current.session?.id ?? null);
      activeSession.current = current.session?.id ?? null;
      if (changed) {
        setMessages({});
      }
      if (changed || (!nextEvent?.can_start && nextEvent?.phase !== "GUIDING" && nextEvent?.phase !== "RESULT")) setEventActionError("");
      const retry = pendingRequest.current;
      if (retry && retry.session_id === targetId && records.some(item => retry.event_id ? item.event_id === retry.event_id : item.request_key === retry.request_key)) {
        rememberPending(null);
      }
      setAnswered(Object.fromEntries(records.map(item => [item.event_id ?? item.request_key ?? item.situation_id, true])));
      setResponseCount(records.length);
      setEventState(nextEvent);
      setSelected(previous => ({ ...(changed ? {} : previous),
        ...(retry && retry.session_id === targetId ? { [retry.event_id ?? retry.request_key]: retry.choice_id } : {}),
        ...Object.fromEntries(records.map(item => [item.event_id ?? item.request_key ?? item.situation_id, item.choice_id])) }));
      setSession(current.session);
      setProfile(entry?.profile ?? null);
      setJoined(entry?.joined ?? false);
      if (entry) setDepartments(entry.departments);
      setLatestSession(own.latest_session);
      setHistory(own.history ?? []);
      setAuthExpired(false);
      setLoadError("");
    } catch (error) {
      if (!signal.aborted && mounted.current) { setEventState(null); setLoadError(error instanceof Error ? error.message : "참여 정보를 불러오지 못했습니다."); }
    } finally { loadingState.current = false; finish(); if (mounted.current) setLoading(false); }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const first = window.setTimeout(() => void loadState(true), 0);
    const refresh = () => { if (storageReady.current && !document.hidden && !busy.current) void loadState(false); };
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(() => { if (storageReady.current && !document.hidden && !busy.current) void loadState(false); }, 2_500);
    return () => { mounted.current = false; controller.current?.abort(); window.clearTimeout(first); window.clearInterval(timer); window.removeEventListener("online", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [loadState]);

  async function changeEventMotion(options: { multiplier?: NpcSpeedMultiplier; situationId?: string; confirm?: boolean; reset?: boolean; skipTravel?: boolean } = {}) {
    if (!session || authExpired || busy.current) return;
    const { multiplier, situationId, confirm, reset, skipTravel } = options;
    let command;
    if (reset) {
      if (!eventState?.can_reset_responses ||
        !window.confirm("같은 프로필로 새 테스트를 시작할까요? 응답과 상황 진행은 처음부터 시작합니다.")) return;
      command = { action: "reset" as const, path: "/reset", method: "POST", body: {}, fallback: "응답을 초기화하지 못했습니다." };
    } else if (confirm) {
      if (eventState?.phase !== "RESULT" || !eventState.event || pendingRequest.current) return;
      command = { action: "confirm" as const, path: "/confirm", method: "POST", body: { event_id: eventState.event.id }, fallback: "결과를 확인하지 못했습니다." };
    } else {
      if (!session.accepting_choices) return;
      if (multiplier === undefined) {
        const canStart = situationId ? eventState?.test_situations?.some(t => t.id === situationId) : eventState?.can_start;
        const skippingGuidance = skipTravel && eventState?.phase === "GUIDING";
        if (pendingRequest.current || (skipTravel && !eventState?.can_skip_travel) || (!canStart && !skippingGuidance)) return;
        command = {
          action: skipTravel ? "skip" as const : "start" as const, path: "/start", method: "POST",
          body: { request_key: crypto.randomUUID(), situation_id: situationId, skip_travel: skipTravel ? (skippingGuidance ? "guiding" : "start") : undefined },
          fallback: skipTravel ? "상황 장소로 바로 이동하지 못했습니다." : "상황을 시작하지 못했습니다.",
        };
      } else {
        if (eventState?.speed_multiplier === undefined || eventState.speed_multiplier === multiplier) return;
        command = { action: "speed" as const, path: "", method: "PATCH", body: { speed_multiplier: multiplier }, fallback: "NPC 속도를 변경하지 못했습니다." };
      }
    }
    const sessionId = session.id;
    busy.current = true;
    setEventAction(command.action);
    setEventActionError("");
    try {
      await loadFinished.current;
      if (!mounted.current || activeSession.current !== sessionId) return;
      const response = await fetch(`/api/sessions/${sessionId}/event${command.path}`, {
        method: command.method, headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command.body),
      });
      if (!response.ok) {
        const message = await errorMessage(response, command.fallback);
        if (response.status === 401) {
          setAuthExpired(true);
          setLoadError(message);
        }
        throw new Error(message);
      }
      if (command.action === "reset") {
        rememberPending(null);
        window.location.reload();
        return;
      }
      const nextEvent = await response.json() as EventState;
      if (mounted.current && activeSession.current === sessionId) {
        setEventState(nextEvent);
        setMotionRefresh(previous => previous + 1);
      }
    } catch (error) {
      if (mounted.current && activeSession.current === sessionId)
        setEventActionError(error instanceof Error ? error.message : command.fallback);
    } finally {
      busy.current = false;
      setEventAction(null);
    }
  }

  async function submit(situation: Situation, playReaction = false) {
    if (authExpired || busy.current) return;
    const retry = pendingRequest.current;
    if (retry && retry.situation_id !== situation.id) return;
    const activeEvent = eventState?.phase === "ACTIVE" ? eventState.event : null;
    if (!retry && (loadError || !session?.accepting_choices || !activeEvent ||
        activeEvent.situation_id !== situation.id || answered[activeEvent.id])) return;
    const occurrenceKey = retry?.event_id ?? retry?.request_key ?? activeEvent!.id;
    const payload: Submission = retry ?? {
      event_id: activeEvent!.id, session_id: session!.id, situation_id: situation.id,
      choice_id: selected[activeEvent!.id], request_key: crypto.randomUUID(),
      ...(playReaction && { play_reaction: true }),
    };
    if (!payload.choice_id) return;
    try { rememberPending(payload); }
    catch { setLoadError("브라우저 저장소에 제출 정보를 보관할 수 없습니다. 저장소 설정을 확인해주세요."); return; }
    busy.current = true;
    setSubmitting(occurrenceKey);
    setMessages(previous => ({ ...previous, [occurrenceKey]: "제출하고 있어요…" }));
    try {
      // Keep a click made during background polling. Serializing with the
      // in-flight read also prevents its older snapshot overwriting this choice.
      await loadFinished.current;
      if (!mounted.current) return;
      const response = await fetch("/api/choices", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json() as ApiError;
      if (response.ok || result.error?.code === "ALREADY_ANSWERED") {
        setAnswered(previous => ({ ...previous, [occurrenceKey]: true }));
        rememberPending(null);
        setMessages(previous => ({ ...previous, [occurrenceKey]: "응답이 완료되었습니다." }));
        setEventState(null);
        await loadState(false);
        setMotionRefresh(previous => previous + 1);
        return;
      }
      if (response.status === 401) {
        setAuthExpired(true);
        setLoadError("참여 인증이 만료되었습니다.");
      } else if (result.error?.code === "SESSION_CLOSED") {
        setSession(previous => previous?.id === payload.session_id ? { ...previous, accepting_choices: false } : previous);
        rememberPending(null);
      } else if (response.status < 500 && ![408, 429].includes(response.status)) {
        rememberPending(null);
        setEventState(null);
        await loadState(false);
      }
      throw new Error(result.error?.message ?? "선택을 제출하지 못했습니다.");
    } catch (error) {
      setMessages(previous => ({ ...previous, [occurrenceKey]:
        `${error instanceof Error ? error.message : "제출 결과를 확인하지 못했습니다."}${pendingRequest.current ? " 같은 선택으로 다시 시도해 주세요." : ""}` }));
    } finally { busy.current = false; setSubmitting(null); }
  }

  async function retryLoad(restart = false) {
    await loadFinished.current;
    if (!mounted.current || loadingState.current) return;
    setLoading(true);
    await loadState(true, restart);
  }

  return {
    session, eventState, responseCount, latestSession, history, loading, loadError, authExpired, selected, answered, messages,
    submitting, pending, profile, joined, departments, changeEventMotion, eventAction, eventActionError, motionRefresh,
    completeProfile: (value: Profile) => { setProfile(value); setJoined(true); void loadState(false); },
    refresh: () => void loadState(false), selectChoice: (situationId: string, choiceId: string) =>
      setSelected(previous => ({ ...previous, [situationId]: choiceId })),
    submit, retryPending: () => {
      const saved = pendingRequest.current;
      if (saved) return submit({ id: saved.situation_id, title: "", body: "", choices: [] });
    }, retryLoad: () => void retryLoad(), restart: () => void retryLoad(true),
  };
}
