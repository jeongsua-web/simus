"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { City, InitialCity } from "../../components/CityStats";
import { ResultPreparation } from "../ResultPreparation";
import { ResultReport, type ReportKind, type ReportScore, type ResultCitizen } from "../ResultReport";
import { StatisticsContent } from "../../statistics/[id]/StatisticsClient";
import { resultRequest } from "../request";
import ResultBackdrop, { ResultPanelFooter, useResultPanel } from "./ResultBackdrop";
import { V003_MAP_VERSION } from "@/lib/city/city-builds";
import styles from "./result.module.css";

type SessionInfo = { id: string; name: string; status: "DRAFT" | "RUNNING" | "CLOSING" | "FINALIZED"; situation_count: number; map_version?: string | null };
type ResultPayload = {
  session: { id: string; name: string; situation_count: number; map_version: string | null };
  result: ReportScore | null;
  city_state: City | null;
  initial_city_state: InitialCity | null;
  profile: ResultCitizen | null;
  result_kind: ReportKind;
  response_count: number;
};

function StatisticsAction({ sessionId }: { sessionId: string }) {
  const show = useResultPanel()?.showStatistics;
  return show ? <button type="button" onClick={show}>학과별 통계</button>
    : <Link href={`/statistics/${sessionId}`}>학과별 통계</Link>;
}

function StatisticsPanel({ sessionId }: { sessionId: string }) {
  const panel = useResultPanel();
  return <section className={styles.card}>
    <StatisticsContent sessionId={sessionId} onBack={panel?.showReport} />
    <ResultPanelFooter />
  </section>;
}

export default function ResultClient({ sessionId }: { sessionId: string }) {
  const [city, setCity] = useState<City | null>(null);
  const [initialCity, setInitialCity] = useState<InitialCity | null>(null);
  const [profile, setProfile] = useState<ResultCitizen | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [result, setResult] = useState<ReportScore | null>(null);
  const [responseCount, setResponseCount] = useState(0);
  const [resultKind, setResultKind] = useState<ResultPayload["result_kind"]>("NOT_JOINED");
  const [shareUrl, setShareUrl] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const shareLock = useRef(false);
  const loadLock = useRef(false);
  const [issuing, setIssuing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copying, setCopying] = useState(false);
  const copyLock = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (loadLock.current) return;
    loadLock.current = true; setRefreshing(true);
    try {
      setError("");
      const own = await resultRequest<{ session: SessionInfo }>(`/api/sessions/${sessionId}/responses`);
      setSession(own.session);
      if (own.session.status === "FINALIZED") {
        const data = await resultRequest<ResultPayload>(`/api/sessions/${sessionId}/result`);
        if (data.result_kind === "SCORED" && !data.result) throw new Error("개인 결과를 확인하지 못했습니다. 다시 시도해 주세요.");
        setResult(data.result); setCity(data.city_state); setInitialCity(data.initial_city_state); setProfile(data.profile);
        setResponseCount(data.response_count); setResultKind(data.result_kind);
        setSession(current => current ? { ...current, ...data.session } : current);
      } else {
        setResult(null); setCity(null); setInitialCity(null); setProfile(null); setResponseCount(0);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "결과를 불러오지 못했습니다."); }
    finally { loadLock.current = false; setRefreshing(false); setLoading(false); }
  }, [sessionId]);
  async function copyShareLink(url: string) {
    if (copyLock.current) return;
    copyLock.current = true; setCopying(true);
    try { await navigator.clipboard.writeText(url); setShareMessage("결과 링크를 복사했습니다."); }
    catch { setShareMessage("복사하지 못했습니다. 링크 복사를 다시 누르거나 아래 링크를 길게 눌러 직접 복사해 주세요."); }
    finally { copyLock.current = false; setCopying(false); }
  }
  async function createShareLink() {
    if (shareLock.current) return;
    shareLock.current = true; setIssuing(true); setShareMessage(""); setShareUrl("");
    try {
      const data = await resultRequest<{ token: string }>(`/api/sessions/${sessionId}/result-link`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ include_citizen: true }),
      });
      if (!/^[0-9a-f]{64}$/.test(data.token)) throw new Error("서버 응답을 확인하지 못했습니다.");
      const url = `${location.origin}/shared-result#${data.token}`;
      setShareUrl(url);
      setShareMessage("새 결과 링크를 만들었습니다. 링크 복사 버튼을 눌러 주세요. 이전 링크는 무효입니다.");
    } catch (e) {
      setShareMessage(`${e instanceof Error ? e.message : "링크 발급에 실패했습니다."} 발급 여부를 확인할 수 없어 이전 링크도 사용할 수 없을 수 있습니다. 링크 발급을 다시 시도해 주세요.`);
    } finally { shareLock.current = false; setIssuing(false); }
  }
  useEffect(() => { const first = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(first); }, [load]);
  useEffect(() => {
    if (loading || refreshing || error || !session || session.status === "FINALIZED") return;
    const timer = window.setTimeout(() => void load(), 5000);
    return () => window.clearTimeout(timer);
  }, [loading, refreshing, error, session, load]);
  if (loading || error) return <main className={styles.page}>
    <ResultPreparation error={error || undefined} busy={refreshing} onRetry={() => void load()} />
  </main>;
  const finalized = session?.status === "FINALIZED";
  const totalCount = session?.situation_count ?? 0;
  const report = <ResultReport
    name={session?.name} kind={finalized ? resultKind : undefined} score={result}
    count={responseCount} total={totalCount} city={finalized ? city : null} initialCity={initialCity}
    notice={!finalized && <div className={styles.pending}><span className={styles.pulse} /><div><strong>{session?.status === "CLOSING" ? "결과 준비 중" : session?.status === "DRAFT" ? "회차 시작 전" : "회차 진행 중"}</strong><p>나의 성향은 회차가 끝나면 공개돼요.</p></div></div>}
    citizen={profile}>
    {finalized && (resultKind === "SCORED" || resultKind === "NO_RESPONSE") && <details className={styles.share}><summary>결과 링크 만들기</summary><div className={styles.shareContent} aria-busy={issuing}>
      <p id="result-share-disclosure">이 링크를 가진 사람은 닉네임, 캐릭터, 시민번호, 학과, MBTI를 볼 수 있습니다. 링크는 발급 후 30일 동안 유효합니다.</p>
      <button aria-describedby="result-share-disclosure" disabled={issuing || copying} onClick={() => void createShareLink()}>{issuing ? "만드는 중…" : shareUrl ? "새 링크 만들기" : "결과 링크 만들기"}</button>
      {shareUrl && <><label htmlFor="result-share-url">다른 기기용 결과 링크</label><textarea id="result-share-url" readOnly rows={3} value={shareUrl} onFocus={event => event.currentTarget.select()} /><button disabled={copying || issuing} onClick={() => void copyShareLink(shareUrl)}>{copying ? "복사 중…" : "링크 복사"}</button></>}
      <p role="status" aria-live="polite">{shareMessage}</p>
    </div></details>}
    <div className={styles.actions}>
      {!finalized && <button disabled={refreshing} onClick={() => void load()}>{refreshing ? "확인 중…" : "상태 새로고침"}</button>}
      <StatisticsAction sessionId={sessionId} />
      <Link href="/participate">참여 화면으로</Link>
    </div>
    <ResultPanelFooter />
  </ResultReport>;
  if (finalized) {
    return <ResultBackdrop key={`${sessionId}:${city?.version ?? "legacy"}`}
      city={session?.map_version === V003_MAP_VERSION ? city : null}
      statistics={<StatisticsPanel sessionId={sessionId} />}>
      {report}
    </ResultBackdrop>;
  }
  return <main className={styles.page}>{report}</main>;
}
