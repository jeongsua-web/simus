"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CityStats, type City, type InitialCity } from "../../components/CityStats";
import { getCitizenCharacter } from "@/lib/npc/citizen-characters";
import { AlignmentChart } from "../AlignmentChart";
import { alignmentNames } from "../alignment-names";
import { resultRequest } from "../request";
import ResultBackdrop from "./ResultBackdrop";
import { V003_MAP_VERSION } from "@/lib/city/city-builds";
import styles from "./result.module.css";

type SessionInfo = { id: string; name: string; status: "DRAFT" | "RUNNING" | "CLOSING" | "FINALIZED"; situation_count: number; map_version?: string | null };
type Result = { session_id: string; x_score: string; y_score: string; response_count: string; alignment_code: string; interpretation: string; finalized_at: string };
type Profile = { nickname: string; department_name: string; mbti: string; citizen_no: string; character_id: string; glasses_id: string };
type ResultPayload = {
  session: { id: string; name: string; situation_count: number; map_version: string | null };
  result: Result | null;
  city_state: City | null;
  initial_city_state: InitialCity | null;
  profile: Profile | null;
  result_kind: "SCORED" | "NO_RESPONSE" | "NOT_JOINED";
  response_count: number;
};

function CitizenCard({ profile, alignment }: { profile: Profile | null; alignment?: string }) {
  const character = getCitizenCharacter(profile?.character_id, profile?.glasses_id);
  return <section className={styles.citizenCard} aria-labelledby="citizen-card-title">
    <div className={styles.portrait}>
      {character ? <Image src={character.portrait} width={240} height={240} sizes="112px" alt={`${character.label} 시민 캐릭터`} /> : <span aria-hidden="true">SIM:US</span>}
    </div>
    <div className={styles.citizenInfo}>
      <p>SIM:US 시민증</p>
      <h2 id="citizen-card-title">{profile?.nickname ?? "프로필 미설정"}</h2>
      <dl>
        <div><dt>시민번호</dt><dd>{profile?.citizen_no ?? "미설정"}</dd></div>
        <div><dt>학과</dt><dd>{profile?.department_name ?? "미설정"}</dd></div>
        <div><dt>MBTI</dt><dd>{profile?.mbti ?? "미설정"}</dd></div>
        <div><dt>최종 성향</dt><dd>{alignment ?? "응답 없음"}</dd></div>
      </dl>
    </div>
  </section>;
}

export default function ResultClient({ sessionId }: { sessionId: string }) {
  const [city, setCity] = useState<City | null>(null);
  const [initialCity, setInitialCity] = useState<InitialCity | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [result, setResult] = useState<Result | null>(null);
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
      const data = await resultRequest<{ token: string }>(`/api/sessions/${sessionId}/result-link`, { method: "POST" });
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
  if (loading) return <main className={styles.page}><section className={styles.card} role="status">결과 리포트 준비 중</section></main>;
  if (error) return <main className={styles.page}><section className={styles.card}><h1>결과를 불러오지 못했습니다</h1><p role="alert">{error}</p><button disabled={refreshing} onClick={() => void load()}>{refreshing ? "확인 중…" : "다시 시도"}</button><Link href="/participate">참여 화면으로</Link></section></main>;
  const finalized = session?.status === "FINALIZED";
  const alignment = result ? alignmentNames[result.alignment_code] ?? result.alignment_code : undefined;
  const totalCount = session?.situation_count ?? 0;
  const unansweredCount = Math.max(0, totalCount - responseCount);
  const report = (foldControl?: ReactNode) => <section className={styles.card}>
    <header className={styles.reportHeader}><p className={styles.eyebrow}>SIM:US 개인 결과</p><p className={styles.sessionName}>{session?.name}</p><h1>{finalized ? "나의 도시 결과 리포트" : "도시의 이야기는 계속됩니다"}</h1></header>
    {!finalized && <div className={styles.pending}><span className={styles.pulse} /><div><strong>{session?.status === "CLOSING" ? "결과 준비 중" : session?.status === "DRAFT" ? "회차 시작 전" : "회차 진행 중"}</strong><p>나의 성향은 회차가 끝나면 공개돼요.</p></div></div>}
    {finalized && resultKind !== "NOT_JOINED" && <CitizenCard profile={profile} alignment={alignment} />}
    {finalized && resultKind === "SCORED" && result && <>
      <section className={styles.result} aria-labelledby="alignment-title">
        <p>나의 도시 성향</p><h2 id="alignment-title">{alignment}</h2>
        <p className={styles.interpretation}>{result.interpretation}</p>
      </section>
      <AlignmentChart xScore={result.x_score} yScore={result.y_score} />
      <p className={styles.disclaimer}>이 결과는 전시 상황에서 선택한 응답의 경향을 나타내며, 실제 성격이나 도덕성을 판단하는 결과가 아닙니다.</p>
    </>}
    {finalized && resultKind === "NO_RESPONSE" && <div className={styles.pending}><div><strong>참여한 선택 없음</strong><p>이 회차에 입장했지만 제출한 선택은 없습니다. 개인 성향 점수는 표시하지 않습니다.</p></div></div>}
    {finalized && resultKind === "NOT_JOINED" && <div className={styles.pending}><div><strong>이 회차의 참여 기록이 없습니다</strong><p>이 브라우저의 참여 기록이 없습니다. 참여했던 기기·브라우저에서 확인하거나 발급받은 결과 링크를 열어 주세요.</p></div></div>}
    {finalized && resultKind !== "NOT_JOINED" && <section className={styles.participation} aria-labelledby="participation-title"><div><p>나의 참여</p><h2 id="participation-title">응답 참여 요약</h2></div><dl><div><dt>응답</dt><dd>{responseCount}</dd></div>{totalCount > 0 && <><div><dt>미응답</dt><dd>{unansweredCount}</dd></div><div><dt>전체</dt><dd>{totalCount}</dd></div></>}</dl></section>}
    {finalized && city && <CityStats city={city} initialCity={initialCity} title="이 회차의 최종 도시" />}
    {finalized && (resultKind === "SCORED" || resultKind === "NO_RESPONSE") && <details className={styles.share}><summary>결과 링크 만들기</summary><div className={styles.shareContent} aria-busy={issuing}>
      <button disabled={issuing || copying} onClick={() => void createShareLink()}>{issuing ? "만드는 중…" : shareUrl ? "새 링크 만들기" : "결과 링크 만들기"}</button>
      <p>링크를 가진 사람은 성향과 도시 결과를 볼 수 있습니다. 시민번호·학과·MBTI는 공유되지 않습니다. 유효 기간은 발급 후 30일입니다.</p>
      {shareUrl && <><label htmlFor="result-share-url">다른 기기용 결과 링크</label><textarea id="result-share-url" readOnly rows={3} value={shareUrl} onFocus={event => event.currentTarget.select()} /><button disabled={copying || issuing} onClick={() => void copyShareLink(shareUrl)}>{copying ? "복사 중…" : "링크 복사"}</button></>}
      <p role="status" aria-live="polite">{shareMessage}</p>
    </div></details>}
    <div className={styles.actions}>{!finalized && <button disabled={refreshing} onClick={() => void load()}>{refreshing ? "확인 중…" : "상태 새로고침"}</button>}<Link href={`/statistics/${sessionId}`}>학과별 통계</Link><Link href="/participate">참여 화면으로</Link></div>
    {foldControl}
  </section>;
  if (finalized && city && session?.map_version === V003_MAP_VERSION) {
    return <ResultBackdrop key={`${sessionId}:${city.version}`} city={city}>{report}</ResultBackdrop>;
  }
  return <main className={`${styles.page} ${finalized ? styles.finalized : ""}`}>{report()}</main>;
}
