import type { ReactNode } from "react";
import Image from "next/image";
import { getCitizenCharacter } from "@/lib/npc/citizen-characters";
import { CityStats, type City, type InitialCity } from "../components/CityStats";
import { AlignmentChart } from "./AlignmentChart";
import { alignmentNames } from "./alignment-names";
import styles from "./[id]/result.module.css";

export type ReportScore = { alignment_code: string; interpretation: string; x_score: string; y_score: string };
export type ReportKind = "SCORED" | "NO_RESPONSE" | "NOT_JOINED";
export type ResultCitizen = Partial<Record<"nickname" | "department_name" | "mbti" | "citizen_no" | "character_id" | "glasses_id", string | null>>;

function CitizenCard({ profile, alignment, shared }: {
  profile: ResultCitizen | null; alignment?: string; shared?: boolean;
}) {
  const character = getCitizenCharacter(profile?.character_id, profile?.glasses_id);
  const fields = [
    { label: "시민번호", value: profile?.citizen_no },
    { label: "학과", value: profile?.department_name },
    { label: "MBTI", value: profile?.mbti },
    { label: "최종 성향", value: alignment ?? "응답 없음" },
  ];
  return <section className={styles.citizenCard} aria-label="SIM:US 시민증">
    <div className={styles.portrait}>
      {character ? <Image src={character.portrait} width={240} height={240} sizes="112px" alt={`${character.label} 시민 캐릭터`} /> : <span aria-hidden="true">SIM:US</span>}
    </div>
    <div className={styles.citizenInfo}>
      <p>SIM:US 시민증</p>
      {(profile?.nickname || !shared) && <h2>{profile?.nickname || "프로필 미설정"}</h2>}
      <dl>{fields.filter(field => field.value || !shared).map(field =>
        <div key={field.label}><dt>{field.label}</dt><dd>{field.value || "미설정"}</dd></div>)}</dl>
    </div>
  </section>;
}

export function ResultReport({
  name, shared, notice, citizen, kind, score, city, initialCity, count = 0, total = 0, children,
}: {
  name?: string; shared?: boolean; notice?: ReactNode; citizen?: ResultCitizen | null;
  kind?: ReportKind; score?: ReportScore | null; city?: City | null; initialCity?: InitialCity | null;
  count?: number; total?: number; children?: ReactNode;
}) {
  const owner = shared && citizen?.nickname ? `${citizen.nickname}님의` : shared ? "" : "나의";
  const alignment = score ? alignmentNames[score.alignment_code] ?? score.alignment_code : undefined;
  return <section className={styles.card}>
    <header className={styles.reportHeader}>
      <p className={styles.eyebrow}>{shared ? "SIM:US 공유 결과" : "SIM:US 개인 결과"}</p>
      <p className={styles.sessionName}>{name}</p>
      <h1>{shared && !owner ? "공유된 도시 결과" : kind ? `${owner} 도시 결과 리포트` : "도시의 이야기는 계속됩니다"}</h1>
    </header>
    {notice}
    {kind && kind !== "NOT_JOINED" && (!shared || citizen) &&
      <CitizenCard profile={citizen ?? null} alignment={alignment} shared={shared} />}
    {kind === "SCORED" && score && <>
      <section className={styles.result} aria-labelledby="alignment-title">
        <p>{owner ? `${owner} 도시 성향` : "도시 성향"}</p><h2 id="alignment-title">{alignment}</h2>
        <p className={styles.interpretation}>{score.interpretation}</p>
      </section>
      <AlignmentChart xScore={score.x_score} yScore={score.y_score} positionLabel={owner ? `${owner} 위치` : "성향 위치"} />
      <p className={styles.disclaimer}>이 결과는 전시 상황에서 선택한 응답의 경향을 나타내며, 실제 성격이나 도덕성을 판단하는 결과가 아닙니다.</p>
    </>}
    {kind === "NO_RESPONSE" && <div className={styles.pending}><div>
      <strong>참여한 선택 없음</strong><p>이 회차에 입장했지만 제출한 선택은 없습니다. 개인 성향 점수는 표시하지 않습니다.</p>
    </div></div>}
    {kind === "NOT_JOINED" && <div className={styles.pending}><div>
      <strong>이 회차의 참여 기록이 없습니다</strong>
      <p>{shared ? "참여했던 기기에서 확인해 주세요." : "이 브라우저의 참여 기록이 없습니다. 참여했던 기기·브라우저에서 확인하거나 발급받은 결과 링크를 열어 주세요."}</p>
    </div></div>}
    {kind && kind !== "NOT_JOINED" && <section className={styles.participation} aria-labelledby="participation-title">
      <div><p>{owner ? `${owner} 참여` : "참여"}</p><h2 id="participation-title">응답 참여 요약</h2></div>
      <dl><div><dt>응답</dt><dd>{count}</dd></div>
        {!shared && total > 0 && <><div><dt>미응답</dt><dd>{Math.max(0, total - count)}</dd></div><div><dt>전체</dt><dd>{total}</dd></div></>}
      </dl>
    </section>}
    {city && <CityStats city={city} initialCity={initialCity} title="이 회차의 최종 도시" />}
    {children}
  </section>;
}
