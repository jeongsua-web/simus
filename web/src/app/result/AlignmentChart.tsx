import styles from "./AlignmentChart.module.css";

function finiteScore(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function AlignmentChart({ xScore, yScore, positionLabel = "나의 위치" }: { xScore: string; yScore: string; positionLabel?: string }) {
  const x = finiteScore(xScore);
  const y = finiteScore(yScore);
  const extent = Math.max(5, Math.abs(x), Math.abs(y));
  const pointX = 50 + (x / extent) * 40;
  const pointY = 50 - (y / extent) * 40;
  const description = `질서·혼돈 축 ${x}, 선·악 축 ${y}. 현재 위치는 ${x < -2 ? "혼돈" : x > 2 ? "질서" : "중립"}, ${y < -2 ? "악" : y > 2 ? "선" : "중립"} 영역입니다.`;

  return <section className={styles.card} aria-labelledby="alignment-chart-title">
    <div className={styles.heading}>
      <div><p>선택 성향 지도</p><h3 id="alignment-chart-title">{positionLabel}</h3></div>
      <span>중앙은 중립 구역</span>
    </div>
    <div className={styles.chart} role="img" aria-label={description}>
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <rect className={styles.neutral} x="42" y="42" width="16" height="16" rx="3" />
        <line className={styles.axis} x1="8" y1="50" x2="92" y2="50" />
        <line className={styles.axis} x1="50" y1="8" x2="50" y2="92" />
        <circle className={styles.pointHalo} cx={pointX} cy={pointY} r="6" />
        <circle className={styles.point} cx={pointX} cy={pointY} r="3.2" />
      </svg>
      <span className={`${styles.label} ${styles.good}`}>선</span>
      <span className={`${styles.label} ${styles.evil}`}>악</span>
      <span className={`${styles.label} ${styles.chaotic}`}>혼돈</span>
      <span className={`${styles.label} ${styles.lawful}`}>질서</span>
    </div>
    <dl className={styles.scores}>
      <div><dt>혼돈 ↔ 질서</dt><dd>{xScore}</dd></div>
      <div><dt>악 ↔ 선</dt><dd>{yScore}</dd></div>
    </dl>
    <p className={styles.srDescription}>{description}</p>
  </section>;
}
