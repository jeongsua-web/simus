"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { City } from "../../components/CityStats";
import { V003_BUILD_BASE, V003_MAP_VERSION } from "@/lib/city/city-builds";
import { BRIDGE_CHANNEL, BRIDGE_VERSION } from "../../participate/unity/unity-bridge";
import styles from "./result.module.css";

type Point = { x: number; y: number };
type CameraInput = { orbitX?: number; orbitY?: number; panX?: number; panY?: number; zoom?: number };
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function bridgeId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export default function ResultBackdrop({ city, children }: { city: City; children: (foldControl: ReactNode) => ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [folded, setFolded] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const report = useRef<HTMLDivElement>(null);
  const scrollPosition = useRef(0);
  const toggleFocus = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const sendCamera = useRef<((input: CameraInput) => void) | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const panMouse = useRef(false);
  const inputArea = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const iframe = frame.current;
    if (!iframe) return;
    const id = bridgeId();
    let phase: "starting" | "applying" | "ready" | "stopped" = "starting";
    let animation = 0;
    const post = (type: string, payload?: object) => iframe.contentWindow?.postMessage({
      channel: BRIDGE_CHANNEL, version: BRIDGE_VERSION, bridge_id: id, type, payload,
    }, location.origin);
    const fail = () => {
      if (phase === "stopped") return;
      phase = "stopped";
      clearTimeout(deadline);
      sendCamera.current = null;
      post("DISPOSE");
      setStatus("error");
    };
    const deadline = window.setTimeout(fail, 180_000);
    const receive = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== iframe.contentWindow) return;
      const data = event.data;
      if (!data || data.channel !== BRIDGE_CHANNEL || data.version !== BRIDGE_VERSION || data.bridge_id !== id) return;
      if (data.type === "ERROR") fail();
      if (data.type === "READY" && phase === "starting") {
        if (!data.result_view || data.map_version !== V003_MAP_VERSION) { fail(); return; }
        phase = "applying";
        post("SET_RESULT_CITY", {
          version: city.version, map_version: V003_MAP_VERSION, happiness: city.happiness,
          safety: city.safety, cleanliness: city.cleanliness, pollution: city.overall_pollution,
        });
      }
      if (data.type === "RESULT_FRAME" && phase === "applying" && data.result_version === city.version) {
        phase = "ready";
        // The Unity message is emitted at end-of-frame. Let the iframe be composited before removing the cover.
        animation = requestAnimationFrame(() => {
          animation = requestAnimationFrame(() => {
            if (phase !== "ready") return;
            clearTimeout(deadline);
            sendCamera.current = input => post("RESULT_CAMERA", input);
            setStatus("ready");
          });
        });
      }
    };
    window.addEventListener("message", receive);
    iframe.src = `${V003_BUILD_BASE}/index.html?mode=result&bridge_id=${id}`;
    return () => {
      phase = "stopped";
      clearTimeout(deadline);
      cancelAnimationFrame(animation);
      window.removeEventListener("message", receive);
      sendCamera.current = null;
      post("DISPOSE");
    };
  }, [attempt, city]);

  useEffect(() => {
    const element = inputArea.current;
    if (!element || status !== "ready") return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
      sendCamera.current?.({ zoom: -Math.max(-150, Math.min(150, pixels)) * .002 });
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [status]);

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch" && event.button !== 0 && event.button !== 2) return;
    if (pointers.current.size >= 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (event.pointerType !== "touch") panMouse.current = event.button === 2;
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = Array.from(pointers.current.entries()).find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, next);
    const unit = Math.max(1, Math.min(event.currentTarget.clientWidth, event.currentTarget.clientHeight));
    if (other) {
      const from = midpoint(previous, other), to = midpoint(next, other);
      sendCamera.current?.({ panX: (to.x - from.x) / unit, panY: (to.y - from.y) / unit,
        zoom: Math.log(Math.max(1, distance(next, other)) / Math.max(1, distance(previous, other))) });
      return;
    }
    const x = (next.x - previous.x) / unit, y = (next.y - previous.y) / unit;
    sendCamera.current?.(panMouse.current && event.pointerType !== "touch" ? { panX: x, panY: y } : { orbitX: x, orbitY: y });
  }

  useLayoutEffect(() => {
    if (!toggleFocus.current) return;
    toggleFocus.current = false;
    if (folded) {
      openButton.current?.focus({ preventScroll: true });
    } else {
      if (report.current) report.current.scrollTop = scrollPosition.current;
      closeButton.current?.focus({ preventScroll: true });
    }
  }, [folded]);

  function toggle() {
    if (!folded) scrollPosition.current = report.current?.scrollTop ?? 0;
    toggleFocus.current = true;
    setFolded(value => !value);
  }

  const ready = status === "ready";
  return <main className={`${styles.page} ${styles.finalized} ${styles.resultWorld}`}>
    {status !== "error" && <iframe key={attempt} ref={frame} className={styles.cityFrame} title="회차 최종 3D 도시" tabIndex={-1} />}
    {ready && <>
      <div ref={inputArea} className={styles.cityInput} aria-hidden="true"
        onPointerDown={down} onPointerMove={move}
        onPointerUp={event => pointers.current.delete(event.pointerId)}
        onPointerCancel={event => pointers.current.delete(event.pointerId)}
        onLostPointerCapture={event => pointers.current.delete(event.pointerId)}
        onContextMenu={event => event.preventDefault()} />
      <div className={styles.reportScroll} id="result-report-panel" ref={report} hidden={folded}>
        {children(<footer className={styles.reportFold}>
          <button className={styles.reportArrow} ref={closeButton} type="button" onClick={toggle}
            aria-label="리포트 접기" aria-controls="result-report-panel" aria-expanded="true">
            <span aria-hidden="true" />
          </button>
        </footer>)}
      </div>
      {folded && <button className={`${styles.reportArrow} ${styles.reportReopen}`} ref={openButton}
        type="button" onClick={toggle} aria-label="리포트 다시 열기" aria-controls="result-report-panel" aria-expanded="false">
        <span aria-hidden="true" />
      </button>}
    </>}
    {!ready && <div className={styles.cityCover}>
      <p role={status === "error" ? "alert" : "status"}>
        {status === "error" ? "도시를 불러오지 못했습니다" : "결과 리포트 준비 중"}
      </p>
      {status === "error" && <button type="button" onClick={() => { setStatus("loading"); setAttempt(value => value + 1); }}>다시 시도</button>}
    </div>}
  </main>;
}
