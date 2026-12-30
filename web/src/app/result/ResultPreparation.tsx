import { StatusPanel, StatusScreen } from "../components/StatusScreen";
import styles from "../components/StatusScreen.module.css";

export function ResultPreparation({ error, onRetry, busy = false }: {
  error?: string; onRetry?: () => void; busy?: boolean;
}) {
  return <StatusScreen overlay>
    <StatusPanel title={error ? "결과를 불러오지 못했습니다" : "결과 리포트 준비 중"}
      description={error || "이번 회차의 선택과 도시 변화를 불러오고 있어요."}
      loading={!error} error={Boolean(error)}
      actions={error && onRetry && <button className={styles.primary} type="button" disabled={busy} onClick={onRetry}>다시 시도</button>} />
  </StatusScreen>;
}
