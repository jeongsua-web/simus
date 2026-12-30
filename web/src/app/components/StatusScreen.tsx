import type { ReactNode } from "react";
import styles from "./StatusScreen.module.css";

export function StatusScreen({ children, overlay = false }: { children: ReactNode; overlay?: boolean }) {
  const Surface = overlay ? "div" : "main";
  return <Surface className={`${styles.surface} ${overlay ? styles.overlay : ""}`}>
    <div className={styles.stack}>{children}</div>
  </Surface>;
}

export function StatusPanel({ title, description, loading, error, actions, children }: {
  title: string;
  description?: string;
  loading?: boolean;
  error?: boolean;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return <section className={styles.panel} aria-labelledby="status-heading">
    <span className={styles.brand}>SIM<span>:</span>US</span>
    {loading && <span className={styles.activity} aria-hidden="true"><i /><i /><i /></span>}
    <div className={styles.message} role={error ? "alert" : loading ? "status" : undefined}>
      <h1 id="status-heading">{title}</h1>
      {description && <p>{description}</p>}
    </div>
    {actions && <div className={styles.actions}>{actions}</div>}
    {children}
  </section>;
}
