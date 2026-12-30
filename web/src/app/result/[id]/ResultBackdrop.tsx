"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { City } from "../../components/CityStats";
import { V003_BUILD_BASE, V003_MAP_VERSION } from "@/lib/city/city-builds";
import { BRIDGE_CHANNEL, BRIDGE_VERSION } from "../../participate/unity/unity-bridge";
import { ResultPreparation } from "../ResultPreparation";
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

const PanelContext = createContext<{
  foldControl: ReactNode; showStatistics?: () => void; showReport: () => void;
} | null>(null);

export function useResultPanel() {
  return useContext(PanelContext);
}

export function ResultPanelFooter() {
  return useResultPanel()?.foldControl ?? null;
}

export default function ResultBackdrop({ city, children, statistics }: {
  city: City | null; children: ReactNode; statistics?: ReactNode;
}) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [folded, setFolded] = useState(false);
  const [panel, setPanel] = useState<"report" | "statistics">("report");
  const frame = useRef<HTMLIFrameElement>(null);
  const report = useRef<HTMLDivElement>(null);
  const scrollPosition = useRef({ report: 0, statistics: 0 });
  const panelChanged = useRef(false);
  const toggleFocus = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const sendCamera = useRef<((input: CameraInput) => void) | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const panMouse = useRef(false);
  const inputArea = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const iframe = frame.current;
    if (!iframe || !city) return;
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
    const start = window.setTimeout(() => {
      iframe.src = `${V003_BUILD_BASE}/index.html?mode=result&bridge_id=${id}`;
    }, 0);
    return () => {
      phase = "stopped";
      clearTimeout(start);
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
    if (panelChanged.current) {
      panelChanged.current = false;
      if (report.current) {
        report.current.scrollTop = scrollPosition.current[panel];
        const heading = report.current.querySelector("h1");
        if (heading) {
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
        }
      }
    }
    if (!toggleFocus.current) return;
    toggleFocus.current = false;
    if (folded) {
      openButton.current?.focus({ preventScroll: true });
    } else {
      if (report.current) report.current.scrollTop = scrollPosition.current[panel];
      closeButton.current?.focus({ preventScroll: true });
    }
  }, [folded, panel]);

  function selectPanel(next: "report" | "statistics") {
    scrollPosition.current[panel] = report.current?.scrollTop ?? 0;
    panelChanged.current = true;
    setPanel(next);
  }

  function toggle() {
    if (!folded) scrollPosition.current[panel] = report.current?.scrollTop ?? 0;
    toggleFocus.current = true;
    setFolded(value => !value);
  }

  const ready = !city || status === "ready";
  const foldControl = <footer className={styles.reportFold}>
    <button className={styles.reportArrow} ref={closeButton} type="button" onClick={toggle}
      aria-label="리포트 접기" aria-controls="result-report-panel" aria-expanded="true">
      <span aria-hidden="true" />
    </button>
  </footer>;
  return <main className={`${styles.page} ${styles.finalized} ${styles.resultWorld}`}>
    {city && status !== "error" && <iframe key={attempt} ref={frame} className={styles.cityFrame} title="회차 최종 3D 도시" tabIndex={-1} />}
    {ready && <>
      {city && <div ref={inputArea} className={styles.cityInput} aria-hidden="true"
        onPointerDown={down} onPointerMove={move}
        onPointerUp={event => pointers.current.delete(event.pointerId)}
        onPointerCancel={event => pointers.current.delete(event.pointerId)}
        onLostPointerCapture={event => pointers.current.delete(event.pointerId)}
        onContextMenu={event => event.preventDefault()} />}
      <div className={styles.reportScroll} id="result-report-panel" ref={report} hidden={folded}>
        <PanelContext.Provider value={{ foldControl,
          showStatistics: statistics ? () => selectPanel("statistics") : undefined,
          showReport: () => selectPanel("report"),
        }}>
          {panel === "statistics" && statistics ? statistics : children}
        </PanelContext.Provider>
      </div>
      {folded && <button className={`${styles.reportArrow} ${styles.reportReopen}`} ref={openButton}
        type="button" onClick={toggle} aria-label="리포트 다시 열기" aria-controls="result-report-panel" aria-expanded="false">
        <span aria-hidden="true" />
      </button>}
    </>}
    {!ready && <ResultPreparation error={status === "error" ? "도시를 불러오지 못했습니다" : undefined}
      onRetry={() => { setStatus("loading"); setAttempt(value => value + 1); }} />}
  </main>;
}
