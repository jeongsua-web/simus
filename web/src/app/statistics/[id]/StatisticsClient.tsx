"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { resultRequest } from "../../result/request";
import { alignmentNames } from "../../result/alignment-names";
import resultStyles from "../../result/[id]/result.module.css";
import styles from "./statistics.module.css";

const metrics = {
  happiness: { label: "행복도", title: "행복도 개선 기여" },
  safety: { label: "치안", title: "치안 개선 기여" },
  cleanliness: { label: "청결도", title: "청결도 개선 기여" },
  pollution: { label: "오염도", title: "오염 감소 기여" },
};
type Metric = keyof typeof metrics;
const metricKeys = Object.keys(metrics) as Metric[];

type Choice = { id: string; label: string; count: number; ratio: number };
type Situation = { id: string; title: string; respondent_count: number; suppressed: boolean; choices: Choice[] | null };
type Alignment = { respondent_count: number; no_response_count: number; suppressed: boolean; distribution: Record<string, number> | null };
type CityRanking = { average: number; response_count: number; rank: number; tied: boolean };
type Department = {
  id: string; faculty: string; name: string; participant_count: number; response_count: number; situations: Situation[];
  alignment: Alignment | null; choice_ranking: { good_ratio: number; evil_ratio: number } | null;
  city_rankings: Partial<Record<Metric, CityRanking>>;
};
type Statistics = { status: string; minimum_public_group: number; departments: Department[] };

const choicePercent = new Intl.NumberFormat("ko-KR", { style: "percent", maximumFractionDigits: 2 });
const points = new Intl.NumberFormat("ko-KR", { signDisplay: "exceptZero", maximumFractionDigits: 4 });
const smallPoints = new Intl.NumberFormat("ko-KR", { signDisplay: "always", notation: "scientific", maximumFractionDigits: 2 });
function formatPoints(value: number) {
  return `${(value !== 0 && Math.abs(value) < .0001 ? smallPoints : points).format(value)}점`;
}

function CityRankings({ data, metric, onMetricChange, onDepartment }: {
  data: Statistics; metric: Metric; onMetricChange: (metric: Metric) => void; onDepartment: (id: string, button: HTMLButtonElement) => void;
}) {
  const ranking = data.departments.flatMap(department => {
    const entry = department.city_rankings[metric];
    return entry ? [{ department, entry }] : [];
  }).sort((a, b) => a.entry.rank - b.entry.rank);

  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>) {
    const index = metricKeys.indexOf(metric);
    const targets = { ArrowLeft: (index + 3) % 4, ArrowRight: (index + 1) % 4, Home: 0, End: 3 };
    const next = targets[event.key as keyof typeof targets];
    if (next === undefined) return;
    event.preventDefault();
    onMetricChange(metricKeys[next]);
    event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
  }

  return <>
    <div className={styles.tabs} role="tablist" aria-label="도시 스탯">
      {metricKeys.map(key => <button key={key} id={`stat-tab-${key}`} type="button" role="tab" aria-selected={metric === key}
        aria-controls="department-rankings" tabIndex={metric === key ? 0 : -1}
        onClick={() => onMetricChange(key)} onKeyDown={navigateTabs}>{metrics[key].label}</button>)}
    </div>
    <section className={styles.card} id="department-rankings" role="tabpanel" aria-labelledby={`stat-tab-${metric}`}>
      <h2>{metrics[metric].title}</h2>
      <p>응답 1건당 평균 {metric === "pollution" ? "오염 감소량" : "변화량"}</p>
      {ranking.length ? <ol className={styles.rankingList}>
        {ranking.map(({ department, entry }) => <li key={department.id}>
          <div className={styles.rankingRow}>
            <span className={styles.rank}>{entry.tied ? "공동 " : ""}{entry.rank}위</span>
            <strong>{department.name}</strong>
            <span className={styles.value}>{formatPoints(entry.average)}</span>
          </div>
          <div className={styles.rankingRow}>
            <p>참여 {department.participant_count}명 · 유효 응답 {entry.response_count}건</p>
            <button id={`department-details-${department.id}`} type="button" className={styles.detailButton} aria-label={`${department.name} 자세히 보기`}
              onClick={event => onDepartment(department.id, event.currentTarget)}>자세히 보기</button>
          </div>
        </li>)}
      </ol> : <p>{data.status === "FINALIZED" ? "이 지표에 집계할 응답이 없습니다." : "회차 결과가 확정된 뒤 순위를 공개합니다."}</p>}
    </section>
  </>;
}

function DepartmentDetails({ department, minimumGroup }: { department: Department; minimumGroup: number }) {
  const { alignment, choice_ranking: choiceRanking } = department;
  return <>
    <section className={styles.card}>
      <h2>도시 스탯별 기여</h2>
      <p>참여 {department.participant_count}명 · 유효 응답 {department.response_count}건</p>
      <dl className={styles.summary}>
        {metricKeys.map(key => {
          const entry = department.city_rankings[key];
          return <div key={key}><dt>{metrics[key].title}</dt>
            <dd>{entry ? `평균 ${formatPoints(entry.average)} · ${entry.response_count}건` : "집계 데이터 없음"}</dd></div>;
        })}
      </dl>
    </section>
    <section className={styles.card}><h2>상황별 선택</h2>
      {department.situations.map(situation => <div className={styles.situation} key={situation.id}>
        <h3>{situation.title}</h3><p>응답자 {situation.respondent_count}명</p>
        {situation.respondent_count === 0 ? <p>응답 없음</p> : situation.suppressed ?
          <p>{minimumGroup}명 미만이어서 상세 선택은 표시하지 않습니다.</p> :
          <ul>{situation.choices?.map(choice => <li key={choice.id}>
            <span>{choice.label}</span><strong>{Math.round(choice.ratio * 100)}% · {choice.count}명</strong>
          </li>)}</ul>}
      </div>)}
    </section>
    <section className={styles.card}><h2>선택 성향</h2>
      {choiceRanking ? <dl className={styles.summary}>
        <div><dt>선 방향 선택 비율</dt><dd>{choicePercent.format(choiceRanking.good_ratio)}</dd></div>
        <div><dt>악 방향 선택 비율</dt><dd>{choicePercent.format(choiceRanking.evil_ratio)}</dd></div>
      </dl> : <p>유효 응답자가 {minimumGroup}명 이상인 학과의 선택 성향을 표시합니다.</p>}
      <h3 className={styles.subheading}>최종 성향 분포</h3>
      {!alignment ? <p>회차 결과가 확정된 뒤 공개됩니다.</p> : <>
        <p>유효 응답자 {alignment.respondent_count}명 · 미응답자 {alignment.no_response_count}명</p>
        {alignment.suppressed ? <p>{minimumGroup}명 미만이어서 성향 상세는 표시하지 않습니다.</p> :
          <ul className={styles.distribution}>{Object.entries(alignmentNames).map(([code, name]) =>
            <li key={code}><span>{name}</span><strong>{alignment.distribution?.[code] ?? 0}명</strong></li>)}</ul>}
      </>}
    </section>
  </>;
}

export function StatisticsContent({ sessionId, onBack }: { sessionId: string; onBack?: () => void }) {
  const [data, setData] = useState<Statistics | null>(null);
  const [metric, setMetric] = useState<Metric>("happiness");
  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const rankingPosition = useRef<{ scrollTop: number; departmentId: string } | null>(null);
  const load = useCallback(async () => {
    setError("");
    try {
      setData(await resultRequest<Statistics>(`/api/sessions/${sessionId}/department-statistics`));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "통계를 불러오지 못했습니다."); }
  }, [sessionId]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  function openDepartment(id: string, button: HTMLButtonElement) {
    const scroller = button.closest("#result-report-panel") ?? document.scrollingElement;
    rankingPosition.current = { scrollTop: scroller?.scrollTop ?? 0, departmentId: id };
    setDepartmentId(id);
  }

  useLayoutEffect(() => {
    const position = rankingPosition.current;
    if (!position) return;
    const scroller = root.current?.closest("#result-report-panel") ?? document.scrollingElement;
    if (departmentId) {
      heading.current?.focus({ preventScroll: true });
      if (scroller) scroller.scrollTop = 0;
      return;
    }
    const button = document.getElementById(`department-details-${position.departmentId}`);
    (button ?? heading.current)?.focus({ preventScroll: true });
    if (scroller) scroller.scrollTop = position.scrollTop;
    rankingPosition.current = null;
  }, [departmentId]);

  const department = data?.departments.find(item => item.id === departmentId);
  return <div ref={root} className={onBack ? styles.embedded : styles.content}>
    {(department || onBack) && <div className={resultStyles.actions}>
      {department ? <button type="button" onClick={() => setDepartmentId(null)}>순위로 돌아가기</button> :
        <button type="button" onClick={onBack}>결과 리포트로 돌아가기</button>}
    </div>}
    <header className={styles.header}>
      <h1 ref={heading} tabIndex={-1}>{department?.name ?? "학과별 순위"}</h1>
      {department && <p>{department.faculty}</p>}
    </header>
    {error && <section className={styles.card} role="alert">{error} <button onClick={() => void load()}>다시 시도</button></section>}
    {!data && !error && <section className={styles.card} role="status">통계를 불러오는 중입니다…</section>}
    {data && (department ? <DepartmentDetails department={department} minimumGroup={data.minimum_public_group} /> :
      <CityRankings data={data} metric={metric} onMetricChange={setMetric} onDepartment={openDepartment} />)}
  </div>;
}

export default function StatisticsClient({ sessionId }: { sessionId: string }) {
  return <main className={styles.page}><div className={styles.container}>
    <StatisticsContent sessionId={sessionId} />
    <nav className={styles.nav}><Link href={`/result/${sessionId}`}>결과 리포트로 돌아가기</Link><Link href="/participate">참여 화면으로</Link></nav>
  </div></main>;
}
