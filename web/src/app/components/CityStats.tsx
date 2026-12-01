"use client";

import { useEffect, useState } from "react";
import styles from "./CityStats.module.css";

export type City = { session_id?: string; version: string; happiness: number; safety: number; cleanliness: number; overall_pollution: number | null };
export type InitialCity = Omit<City, "version" | "session_id">;
type MetricKey = "happiness" | "safety" | "cleanliness" | "overall_pollution";

const metrics: { key: MetricKey; label: string; icon: string; inverse?: boolean }[] = [
  { key: "happiness", label: "행복도", icon: "☺" },
  { key: "safety", label: "치안", icon: "◇" },
  { key: "cleanliness", label: "청결도", icon: "✦" },
  { key: "overall_pollution", label: "오염도", icon: "◌", inverse: true },
];

export function cityStatus(key: MetricKey, value: number) {
  const band = value <= 20 ? 0 : value <= 40 ? 1 : value <= 60 ? 2 : value <= 80 ? 3 : 4;
  const labels: Record<MetricKey, string[]> = {
    happiness: ["침체", "우울", "보통", "활기", "축제 분위기"],
    safety: ["매우 위험", "위험", "보통", "안전", "매우 안전"],
    cleanliness: ["매우 더러움", "더러움", "보통", "깨끗함", "매우 깨끗함"],
    overall_pollution: ["매우 깨끗한 환경", "양호", "보통", "오염 심화", "심각한 오염"],
  };
  return labels[key][band];
}

function display(value: number, pollution: boolean) {
  return `${value.toFixed(1)}${pollution ? "%" : ""}`;
}

export function CityStats({ city, initialCity, title = "함께 만든 도시" }: { city: City; initialCity?: InitialCity | null; title?: string }) {
  return <section className={styles.card} aria-label={title}>
    <div className={styles.heading}><div><p>도시 변화 리포트</p><h2>{title}</h2></div>{initialCity && <span>처음 → 최종</span>}</div>
    <div className={styles.stats}>
      {metrics.map(metric => {
        const finalValue = city[metric.key];
        const initialValue = initialCity?.[metric.key] ?? null;
        if (finalValue === null) return <article className={styles.metric} key={metric.key}><div className={styles.metricTitle}><span>{metric.icon}</span><h3>{metric.label}</h3></div><strong>집계 없음</strong></article>;
        const delta = initialValue === null ? null : finalValue - initialValue;
        const positive = delta === null || delta === 0 ? null : metric.inverse ? delta < 0 : delta > 0;
        return <article className={styles.metric} key={metric.key}>
          <div className={styles.metricTitle}><span aria-hidden="true">{metric.icon}</span><h3>{metric.label}</h3></div>
          <p className={styles.status}>{cityStatus(metric.key, finalValue)}</p>
          <div className={styles.values}>
            {initialValue !== null && <><span><small>처음</small>{display(initialValue, Boolean(metric.inverse))}</span><b aria-hidden="true">→</b></>}
            <span><small>최종</small><strong>{display(finalValue, Boolean(metric.inverse))}</strong></span>
          </div>
          {delta !== null && <p className={`${styles.delta} ${positive === true ? styles.positive : positive === false ? styles.negative : styles.unchanged}`}>
            {delta === 0 ? "변화 없음" : `${delta > 0 ? "▲" : "▼"} ${Math.abs(delta).toFixed(1)} · ${positive ? "긍정적 변화" : "주의가 필요한 변화"}`}
          </p>}
        </article>;
      })}
    </div>
    {initialCity && <p className={styles.pollutionNote}>오염도는 낮아질수록 더 좋은 변화입니다.</p>}
  </section>;
}

export function LiveCityStats({ sessionId }: { sessionId: string }) {
  const [city, setCity] = useState<City | null>(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let active = true, busy = false;
    const controller = new AbortController();
    async function poll() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const response = await fetch("/api/city-state", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("City unavailable");
        const data = await response.json();
        if (active) { setCity(data.city_state?.session_id === sessionId ? data.city_state : null); setOffline(false); }
      } catch { if (active) setOffline(true); }
      finally { busy = false; }
    }
    void poll();
    const timer = window.setInterval(poll, 1000);
    return () => { active = false; controller.abort(); window.clearInterval(timer); };
  }, [sessionId]);
  return <>{city?.session_id === sessionId && <CityStats city={city} />}{offline && <p role="status">도시 연결을 확인하고 있습니다. 마지막으로 확인한 수치입니다.</p>}</>;
}
