"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "./result.module.css";

const motion = "(prefers-reduced-motion: reduce)";
const baseVideo = "/videos/city-background.mp4";

function subscribe(update: () => void) {
  const query = window.matchMedia(motion);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

export default function ResultBackdrop({ sessionId, version }: { sessionId: string; version?: string }) {
  const reduced = useSyncExternalStore(subscribe, () => window.matchMedia(motion).matches, () => true);
  const url = version ? `/api/sessions/${sessionId}/result-video/${encodeURIComponent(version)}` : "";
  const [ready, setReady] = useState("");
  const [playing, setPlaying] = useState("");
  const [failed, setFailed] = useState("");
  const [unavailable, setUnavailable] = useState("");
  const usingResult = Boolean(url && ready === url && playing === url && failed !== url);

  useEffect(() => {
    if (!url || reduced) return;
    const abort = new AbortController();
    let timer: number;
    async function check() {
      try {
        const response = await fetch(url, { method: "HEAD", cache: "no-store", signal: abort.signal });
        if (abort.signal.aborted) return;
        if (response.status === 200) { setReady(url); return; }
        if (response.status === 404 || response.status === 401) { setUnavailable(url); return; }
      } catch { /* Keep the base video playing while the result service is unavailable. */ }
      if (!abort.signal.aborted) timer = window.setTimeout(check, 8000);
    }
    void check();
    return () => { abort.abort(); window.clearTimeout(timer); };
  }, [url, reduced]);

  return <>
    <div className={styles.backdrop} aria-hidden="true">
      {!reduced && !usingResult && <video className={styles.videoPlaying} src={baseVideo} autoPlay muted loop playsInline />}
      {!reduced && url && ready === url && failed !== url && <video key={url}
        className={usingResult ? styles.videoPlaying : undefined}
        src={url} autoPlay muted loop playsInline
        onPlaying={() => setPlaying(url)} onError={() => setFailed(url)} />}
    </div>
    {!reduced && !usingResult && <p className={styles.backdropStatus} role="status">
      {url && failed !== url && unavailable !== url ? "회차 영상 준비 중 · 기본 도시" : "기본 도시 배경"}
    </p>}
  </>;
}
