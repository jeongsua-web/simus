"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { City, InitialCity } from "../components/CityStats";
import { V003_MAP_VERSION } from "@/lib/city/city-builds";
import { resultRequest, ResultRequestError } from "../result/request";
import { ResultPreparation } from "../result/ResultPreparation";
import { ResultReport, type ReportKind, type ReportScore, type ResultCitizen } from "../result/ResultReport";
import ResultBackdrop, { ResultPanelFooter } from "../result/[id]/ResultBackdrop";
import styles from "../result/[id]/result.module.css";

type Shared = {
  session: { id: string; name: string; map_version: string | null };
  result_kind: ReportKind; response_count: number;
  result: ReportScore | null;
  citizen?: ResultCitizen | null;
  city_state: City | null; initial_city_state: InitialCity | null
};

export default function SharedResultPage() {
  const [data, setData] = useState<Shared | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [retryable, setRetryable] = useState(false);
  const generation = useRef(0);
  const invalidate = useCallback(() => { generation.current++; }, []);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true); setError(""); setData(null); setPending(false); setRetryable(false);
    const token = location.hash.slice(1);
    try {
      if (!/^[0-9a-f]{64}$/.test(token)) throw new ResultRequestError("결과 링크가 없거나 형식이 올바르지 않습니다. 전달받은 전체 링크를 다시 열어 주세요.", "INVALID_TOKEN");
      const payload = await resultRequest<Shared>("/api/shared-result", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
      if (current !== generation.current) return;
      if (payload.result_kind === "SCORED" && !payload.result) throw new Error("개인 결과를 확인하지 못했습니다. 다시 시도해 주세요.");
      setData(payload);
    } catch (reason) {
      if (current !== generation.current) return;
      const code = reason instanceof ResultRequestError ? reason.code : undefined;
      setPending(code === "RESULT_NOT_FINALIZED");
      setRetryable(code !== "INVALID_TOKEN" && code !== "LINK_NOT_FOUND");
      setError(code === "LINK_NOT_FOUND" ? "결과 링크가 만료되었거나 재발급으로 무효가 되었습니다. 참여했던 기기에서 새 링크를 발급받아 주세요." : reason instanceof Error ? reason.message : "결과를 불러오지 못했습니다.");
    } finally { if (current === generation.current) setLoading(false); }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    const changed = () => void load();
    window.addEventListener("hashchange", changed);
    return () => { window.clearTimeout(timer); invalidate(); window.removeEventListener("hashchange", changed); };
  }, [invalidate, load]);
  return <>
    <meta name="referrer" content="no-referrer" />
    {data ? <ResultBackdrop key={`${data.session.id}:${data.city_state?.version ?? "legacy"}`}
      city={data.session.map_version === V003_MAP_VERSION ? data.city_state : null}>
      <ResultReport shared name={data.session.name} kind={data.result_kind} score={data.result} citizen={data.citizen}
        count={data.response_count} city={data.city_state} initialCity={data.initial_city_state}>
        <ResultPanelFooter />
      </ResultReport>
    </ResultBackdrop> : <main className={styles.page}>
      {pending ? <section className={styles.card}>
        <h1>결과 준비 중</h1><p role="status">개인 점수와 성향은 회차가 종료되고 결과가 확정된 뒤 공개됩니다.</p>
        <button type="button" disabled={loading} onClick={() => void load()}>결과 다시 확인</button>
      </section> : <ResultPreparation error={error || undefined} busy={loading}
        onRetry={retryable ? () => void load() : undefined} />}
    </main>}
  </>;
}
