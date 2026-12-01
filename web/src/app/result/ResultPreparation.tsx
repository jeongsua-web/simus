import styles from "./[id]/result.module.css";

export function ResultPreparation({ error, onRetry, busy = false }: {
  error?: string; onRetry?: () => void; busy?: boolean;
}) {
  return <div className={styles.cityCover}>
    <section className={styles.prepareCard} aria-busy={!error || busy}>
      <span className={styles.prepareBrand} aria-label="SIM:US">SIM<span>:</span>US</span>
      {!error && <span className={styles.prepareActivity} aria-hidden="true"><i /><i /><i /></span>}
      <div role={error ? "alert" : "status"}>
        <h1>{error ? "결과를 불러오지 못했습니다" : "결과 리포트 준비 중"}</h1>
        <p>{error || "이번 회차의 선택과 도시 변화를 불러오고 있어요."}</p>
      </div>
      {error && onRetry && <button type="button" disabled={busy} onClick={onRetry}>다시 시도</button>}
    </section>
  </div>;
}
