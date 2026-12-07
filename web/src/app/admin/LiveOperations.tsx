"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { cityStatKeys, cityStatLabels, type CityStat } from "@/lib/city/admin-city-stats";
import LiveMap from "./LiveMap";
import type { LiveCity, LiveSession } from "./live-types";
import styles from "./admin.module.css";

const dateTime = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Seoul",
});
const formatTime = (time: string) => dateTime.format(new Date(time));

function formatElapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(unit => String(unit).padStart(2, "0")).join(":");
}

export default function LiveOperations({ session, token, onEnd, ending }: {
  session: { id: string; name: string; map_version: string | null; scheduled_end_at: string };
  token: string;
  onEnd: () => Promise<boolean>;
  ending: boolean;
}) {
  const [view, setView] = useState<{ data: LiveSession; receivedAt: number } | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [mapView, setMapView] = useState({ revision: 0, inspectCleanliness: false });
  const [pollError, setPollError] = useState("");
  const [endConfirmation, setEndConfirmation] = useState(false);
  const endpoint = `/api/admin/sessions/${session.id}/live`;

  useEffect(() => {
    const controller = new AbortController();
    let polling = false;
    async function poll() {
      if (polling || document.hidden || controller.signal.aborted) return;
      polling = true;
      try {
        const response = await fetch(endpoint + (target ? `?npc_id=${target}` : ""), {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store", signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message ?? "실시간 운영 정보를 불러오지 못했습니다.");
        if (controller.signal.aborted) return;
        const receivedAt = performance.now();
        setView(current => ({
          data: current?.data.stats && data.stats && BigInt(current.data.stats.version) > BigInt(data.stats.version)
            ? { ...data, stats: current.data.stats }
            : data,
          receivedAt,
        }));
        setPollError("");
        if (target && !data.participants.some((p: { npc_id: string }) => p.npc_id === target)) setTarget(null);
      } catch (error) {
        if (!controller.signal.aborted) setPollError(error instanceof Error ? error.message : "실시간 운영 정보를 불러오지 못했습니다.");
      } finally {
        polling = false;
      }
    }
    const refresh = () => void poll();
    refresh();
    const interval = window.setInterval(refresh, 2500);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [endpoint, token, target]);

  const data = view?.data;
  const participants = data?.participants ?? [];
  const selected = participants.find(p => p.npc_id === target);

  function applied(update: LiveCity, inspectCleanliness: boolean) {
    const receivedAt = performance.now();
    setView(current => current && (!current.data.stats || !update.stats || BigInt(current.data.stats.version) <= BigInt(update.stats.version))
      ? { data: { ...current.data, ...update }, receivedAt }
      : current);
    if (!target) setMapView(current => ({ revision: current.revision + 1, inspectCleanliness }));
  }

  return <section className={`${styles.card} ${styles.live}`} aria-label="실시간 회차 운영">
    <header className={styles.liveHeader}>
      <div><span className={styles.badge} data-status={data?.status ?? "RUNNING"}>{data?.status && data.status !== "RUNNING" ? "종료 처리" : "진행 중"}</span>
        <h2>{session.name}</h2></div>
      <div className={styles.liveTiming}>
        <div><span>맵 진행 시간</span><Elapsed view={view} /></div>
        <div><span>맵 마감일 · 한국 시간</span><time dateTime={session.scheduled_end_at}>{formatTime(session.scheduled_end_at)}</time></div>
        <button type="button" className={styles.dangerOutline} onClick={() => setEndConfirmation(true)}
          disabled={ending || (!!data && data.status !== "RUNNING")}>현재 회차 종료</button>
      </div>
    </header>
    {endConfirmation && <div className={styles.confirm} role="alert">
      <strong>“{session.name}” 회차를 종료할까요?</strong>
      <p>응답 접수가 즉시 닫히고, 저장된 도시 상태로 최종 결과 확정을 시작합니다.</p>
      <div><button type="button" className={styles.danger} disabled={ending || (!!data && data.status !== "RUNNING")}
        onClick={async () => { if (await onEnd()) setEndConfirmation(false); }}>{ending ? "종료 처리 중…" : "회차 종료 확정"}</button>
        <button type="button" className={styles.quiet} disabled={ending} onClick={() => setEndConfirmation(false)}>취소</button></div>
    </div>}
    {pollError && <p className={styles.liveError} role="status">{pollError} 마지막으로 불러온 정보를 표시합니다.</p>}
    <div className={styles.liveLayout}>
      <div>
        <LiveMap key={mapView.revision} sessionId={session.id} mapVersion={session.map_version} stats={data?.stats ?? null}
          participants={participants} snapshot={data?.snapshot ?? null} target={target}
          inspectCleanliness={mapView.inspectCleanliness} onSelect={setTarget} />
      </div>
      <aside className={styles.roster} aria-label="온라인 참가자">
        <h3>접속 중인 참가자 <span>{data ? participants.length : "—"}명</span></h3>
        {data && participants.length === 0 && <p>현재 접속 중인 참가자가 없습니다.</p>}
        <ul>
          {participants.map(p => <li key={p.npc_id}>
            <button type="button" aria-pressed={target === p.npc_id} onClick={() => setTarget(id => id === p.npc_id ? null : p.npc_id)}>
              <strong>{p.nickname}</strong><span>{p.department_name ?? "학과 미설정"} · 응답 {p.response_count}건</span>
            </button>
          </li>)}
        </ul>
        {selected && <div className={styles.participantDetail}>
          <h4>{selected.nickname} 상세 스탯</h4>
          <dl>
            <div><dt>성향 X 점수</dt><dd>{selected.x_score}</dd></div>
            <div><dt>성향 Y 점수</dt><dd>{selected.y_score}</dd></div>
            <div><dt>응답 수</dt><dd>{selected.response_count}</dd></div>
            <div><dt>MBTI</dt><dd>{selected.mbti ?? "—"}</dd></div>
            <div><dt>회차 입장</dt><dd>{formatTime(selected.joined_at)}</dd></div>
            <div><dt>마지막 접속 확인</dt><dd>{formatTime(selected.last_seen_at)}</dd></div>
          </dl>
        </div>}
      </aside>
    </div>
    <StatControls endpoint={endpoint} token={token} stats={data?.stats ?? null}
      editable={!!data?.editable && !pollError && !ending} onApplied={applied} />
  </section>;
}

function Elapsed({ view }: { view: { data: LiveSession; receivedAt: number } | null }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  if (!view?.data.starts_at) return <strong>—</strong>;
  const end = Date.parse(view.data.scheduled_end_at);
  const server = Date.parse(view.data.server_time) + Math.max(0, now - view.receivedAt);
  return <strong>{formatElapsed(Math.min(end, server) - Date.parse(view.data.starts_at))}</strong>;
}

function StatControls({ endpoint, token, stats, editable, onApplied }: {
  endpoint: string;
  token: string;
  stats: LiveCity["stats"];
  editable: boolean;
  onApplied: (city: LiveCity, inspectCleanliness: boolean) => void;
}) {
  const [draft, setDraft] = useState<Partial<Record<CityStat, number>>>({});
  const [saving, setSaving] = useState(false);
  const requestKey = useRef<string | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const dirty = Object.keys(draft).length > 0;

  async function apply(event: FormEvent) {
    event.preventDefault();
    if (!dirty || !editable || saving) return;
    setSaving(true);
    setMessage(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ request_key: requestKey.current, changes: draft }),
      });
      const update = await response.json();
      if (!response.ok) throw new Error(update.error?.message ?? "도시 스탯을 저장하지 못했습니다.");
      onApplied(update, draft.cleanliness !== undefined);
      setDraft({});
      requestKey.current = null;
      setMessage({ error: false, text: "현재 회차에 적용했습니다." });
    } catch (error) {
      setMessage({ error: true, text: error instanceof Error ? error.message : "도시 스탯을 저장하지 못했습니다." });
    } finally {
      setSaving(false);
    }
  }

  return <form className={styles.liveStats} onSubmit={apply}>
    <h3>도시 스탯</h3>
    <p>조절한 값은 진행 중인 도시와 회차 최종 결과에 반영됩니다.</p>
    <fieldset disabled={!editable || saving}>
      {cityStatKeys.map(key => {
        const current = stats?.[key];
        const value = draft[key] ?? current;
        return <label key={key}>
          <span>{cityStatLabels[key]} <strong>{current == null ? "—" : current.toFixed(1)}</strong></span>
          <input type="range" min={0} max={100} step={0.1}
            value={value == null ? 0 : Number(value.toFixed(1))} disabled={current == null}
            onChange={event => {
              requestKey.current = null;
              setDraft({ ...draft, [key]: Number(event.target.value) });
              setMessage(null);
            }} />
          {draft[key] !== undefined && <output>적용 값 {draft[key].toFixed(1)}</output>}
        </label>;
      })}
    </fieldset>
    <div className={styles.statActions}>
      <button type="submit" disabled={!editable || !dirty || saving}>{saving ? "적용 중…" : "도시 스탯 적용"}</button>
      {dirty && <button type="button" className={styles.quiet} disabled={saving} onClick={() => { requestKey.current = null; setDraft({}); }}>편집 취소</button>}
      {message && <span role={message.error ? "alert" : "status"}>{message.text}</span>}
    </div>
  </form>;
}
