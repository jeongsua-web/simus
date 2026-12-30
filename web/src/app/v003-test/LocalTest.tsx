"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ProfileEntry from "../participate/components/ProfileEntry";
import SituationCard from "../participate/components/SituationCard";
import UnityCity from "../participate/unity/UnityCity";
import { useParkMusicReaction } from "../participate/hooks/useParkMusicReaction";
import { useChoiceReaction } from "../participate/hooks/useChoiceReaction";
import type { Department, EventState, Profile, Session } from "../participate/types";
import styles from "./local.module.css";

type Pending = { url: string; body: Record<string, string> };
const storageKey = "simus-v003-local-command";
async function request(url: string, body?: object) {
  const response = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const data = await response.json();
  if (response.status === 401) throw new Error("로컬 테스트 인증이 만료되었어요. DB를 다시 시작했다면 새 시크릿 창에서 이 주소를 열어 새 시민으로 입장해 주세요.");
  if (!response.ok) throw new Error(data.error?.message ?? "연결을 확인하고 다시 시도해 주세요.");
  return data;
}
export default function LocalTest() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [state, setState] = useState<EventState | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [parkMusicAvailable, setParkMusicAvailable] = useState(false);
  const [motionRefresh, setMotionRefresh] = useState(0);
  const [choiceReactionsAvailable, setChoiceReactionsAvailable] = useState(false);
  const choiceReaction = useChoiceReaction(state, choiceReactionsAvailable);
  const playingMusic = useParkMusicReaction(state, parkMusicAvailable);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [choice, setChoice] = useState("");
  const lock = useRef(false);
  const polling = useRef(false);
  const generation = useRef(0);
  const participantInitialization = useRef<Promise<unknown> | null>(null);
  const refresh = useCallback(async (sid: string) => {
    if (polling.current || lock.current) return;
    polling.current = true;
    const started = generation.current;
    try { const data = await request(`/api/sessions/${sid}/event`); if (!lock.current && started === generation.current) { setState(data); setError(""); } }
    catch (e) { if (!lock.current && started === generation.current) setError((e as Error).message); }
    finally { polling.current = false; }
  }, []);
  useEffect(() => {
    let alive = true;
    async function initialize() {
      try {
        participantInitialization.current ??= request("/api/participants", {});
        await participantInitialization.current;
        const current = await request("/api/sessions/current");
        if (!current.session) throw new Error("로컬 테스트 회차가 없습니다. 테스트 실행기를 먼저 시작해 주세요.");
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const value = JSON.parse(saved) as Pending;
          if (value.url?.startsWith(`/api/sessions/${current.session.id}/event/`) || (value.url === "/api/choices" && value.body?.session_id === current.session.id)) setPending(value);
          else localStorage.removeItem(storageKey);
        }
        const entry = await request(`/api/sessions/${current.session.id}/profile`);
        if (!alive) return;
        setSession(current.session); setProfile(entry.profile); setDepartments(entry.departments);
      } catch (e) { if (alive) setError((e as Error).message); }
      finally { if (alive) setLoading(false); }
    }
    void initialize();
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!session || !profile) return;
    const read = () => { if (!document.hidden) void refresh(session.id); };
    read(); const timer = window.setInterval(read, 2500);
    window.addEventListener("online", read); document.addEventListener("visibilitychange", read);
    return () => { clearInterval(timer); window.removeEventListener("online", read); document.removeEventListener("visibilitychange", read); };
  }, [session, profile, refresh]);
  async function command(value: Pending) {
    if (lock.current || !session) return;
    lock.current = true; setBusy(true);
    generation.current++;
    try {
      localStorage.setItem(storageKey, JSON.stringify(value)); setPending(value);
      await request(value.url, value.body);
      localStorage.removeItem(storageKey); setPending(null); setChoice(""); setError("");
      setState(await request(`/api/sessions/${session.id}/event`));
      setMotionRefresh(previous => previous + 1);
    } catch (e) { setError((e as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  async function resetResponses() {
    if (lock.current || !session) return;
    if (!window.confirm("같은 프로필로 새 테스트를 시작할까요? 응답과 상황 진행은 처음부터 시작합니다.")) return;
    lock.current = true;
    setBusy(true);
    generation.current++;
    try {
      await request(`/api/sessions/${session.id}/event/reset`, {});
      localStorage.removeItem(storageKey);
      window.location.reload();
    } catch (e) {
      setError((e as Error).message);
      lock.current = false;
      setBusy(false);
    }
  }
  if (loading) return <main className={styles.page}><p role="status">로컬 테스트 준비 중…</p></main>;
  if (!session) return <main className={styles.page}><h1>v003 로컬 테스트</h1><p role="alert">{error}</p><button onClick={() => location.reload()}>다시 연결</button></main>;
  if (!profile) return <ProfileEntry session={session} departments={departments} onSaved={() => { }} onEntered={setProfile} onStale={() => location.reload()} />;
  const active = state?.phase === "ACTIVE" ? state.event : null;
  const result = state?.phase === "RESULT";
  const completed = state?.situations_remaining === 0 && !result;
  return <main className={styles.page}>
    <header><h1>SIM:US · 상황 로컬 테스트</h1><p>{profile.nickname}</p></header>
    <div className={styles.city}><UnityCity sessionId={session.id} onReady={setReady}
      onParkMusicAvailable={setParkMusicAvailable}
          onChoiceReactionsAvailable={setChoiceReactionsAvailable} onReactionFinished={choiceReaction.onFinished} motionRefresh={motionRefresh}
      eventCode={state ? state.event?.situation.code ?? null : undefined} /></div>
    <section className={styles.panel} aria-label="상황 플레이">
      <p role="status">{state?.phase === "CLOSED" ? "이벤트 접수가 마감되었습니다"
        : state?.waiting_for_crosswalk ? "횡단보도에 도착했어요. 보행 신호를 기다리고 있어요."
        : state?.phase === "GUIDING" ? "상황이 일어나는 장소로 이동 중이에요."
        : active?.trigger_kind === "LOCATION" ? "도착했어요. 캐릭터가 멈춰서 선택을 기다려요."
        : active ? "새로운 상황이 발생했어요."
        : result ? "선택이 도시에 반영되었어요. 확인하면 이동을 재개해요."
        : completed ? "이번 회차의 모든 상황에 응답했어요"
        : state?.plaza_completed ? "다음 상황에 응답할 수 있어요" : "내 캐릭터를 따라 도시를 둘러보세요."}</p>
      {error && <p role="alert">{error}</p>}
      {pending && <button disabled={busy} onClick={() => void command(pending)}>같은 요청으로 다시 확인</button>}
      {!completed && state?.phase === "WAITING" && <button disabled={!ready || busy || !!pending || !state.can_start || !!error}
        onClick={() => void command({ url: `/api/sessions/${session.id}/event/start`, body: { request_key: crypto.randomUUID() } })}>
        {state.plaza_completed ? "다음 상황" : "새로운 상황 만나기"}
      </button>}
      {state?.can_skip_travel && (state.phase === "GUIDING" || state.can_start) &&
        <button disabled={!ready || busy || !!pending} onClick={() => void command({
          url: `/api/sessions/${session.id}/event/start`,
          body: { request_key: crypto.randomUUID(), skip_travel: state.phase === "GUIDING" ? "guiding" : "start" },
        })}>{state.phase === "GUIDING" ? "이동 건너뛰기" : "다음 상황으로 바로 이동"}</button>}
      {!ready && <p>도시 연결을 마치면 시작할 수 있어요.</p>}
      {active && <SituationCard situation={active.situation} selectedChoiceId={choice} done={false} acceptingChoices={session.accepting_choices} submitting={busy} submissionInProgress={busy} retrying={false} hasPendingSubmission={!!pending} message="" onSelect={setChoice} onSubmit={() => void command({ url: "/api/choices", body: { session_id: session.id, event_id: active.id, situation_id: active.situation.id, choice_id: choice, request_key: crypto.randomUUID() } })} />}
      {result && <section aria-label="이 선택의 도시 변화">
        <h2>이 선택이 반영된 시점의 변화</h2>
        {state.outcome?.reaction && <p>{state.outcome.reaction.caption}</p>}
        {state.outcome ? <ul>{([['happiness', '행복'], ['safety', '치안'], ['cleanliness', '청결']] as const).map(([key, label]) =>
          <li key={key}>{label}: {state.outcome!.city[key] > 0 ? "+" : ""}{state.outcome!.city[key]}</li>)}</ul> : <p>도시 변화 정보를 확인하고 있어요.</p>}
        <button disabled={busy || !!pending || playingMusic || choiceReaction.playing}
          onClick={() => void command({ url: `/api/sessions/${session.id}/event/confirm`, body: { event_id: state.event!.id } })}>
          {playingMusic ? "스피커 반응을 보는 중…" : choiceReaction.playing ? "선택의 결과를 보는 중…" : "결과 확인"}
        </button>
      </section>}
      <button disabled={busy} onClick={() => void refresh(session.id)}>상태 새로고침</button>
      <button disabled={busy || state?.phase === "CLOSED"} onClick={() => void resetResponses()}>응답 초기화</button>
    </section>
  </main>;
}
