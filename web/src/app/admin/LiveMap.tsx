"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { cityBuildBase, V003_MAP_VERSION } from "@/lib/city/city-builds";
import { motionTime, npcPosition, type NpcSnapshot } from "../participate/lib/npc-motion";
import { BRIDGE_CHANNEL, BRIDGE_VERSION, matchesOwnSnapshot } from "../participate/unity/unity-bridge";
import { frameTrashPlacement, frameWholeCity, initialCamera, moveOverview, projectCitizen, type CameraMove } from "./overview-camera";
import type { LiveCity, Participant } from "./live-types";
import styles from "./admin.module.css";

type Props = {
  sessionId: string;
  mapVersion: string | null;
  stats: LiveCity["stats"];
  snapshot: NpcSnapshot | null;
  participants: Participant[];
  target: string | null;
  inspectCleanliness: boolean;
  onSelect: (id: string | null) => void;
};

export default function LiveMap(props: Props) {
  const [overviewAttempt, setOverviewAttempt] = useState(0);
  const [followAttempt, setFollowAttempt] = useState(0);
  if (props.mapVersion !== V003_MAP_VERSION) return <p>이 회차에서 사용할 수 있는 도시 지도가 없습니다.</p>;
  if (!props.stats) return <p>도시 상태를 불러오고 있습니다…</p>;
  return <>
    <div hidden={props.target !== null}>
      <MapFrame key={`${props.sessionId}:${overviewAttempt}`} {...props} target={null}
        snapshot={props.target === null ? props.snapshot : null}
        onRetry={() => setOverviewAttempt(n => n + 1)} />
    </div>
    {props.target && <MapFrame key={`${props.sessionId}:${props.target}:${followAttempt}`} {...props}
      onRetry={() => setFollowAttempt(n => n + 1)} />}
  </>;
}

function MapFrame({ sessionId, mapVersion, stats, snapshot, participants, target, inspectCleanliness, onSelect, onRetry }: Props & { onRetry: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const latest = useRef({ stats, snapshot });
  const sendSnapshot = useRef<null | (() => void)>(null);
  const commands = useRef<null | ((type: string, fields?: object) => void)>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [camera, setCamera] = useState(() => inspectCleanliness
    ? frameTrashPlacement.reduce(moveOverview, initialCamera) : moveOverview(initialCamera, frameWholeCity));
  const [zoom, setZoom] = useState(1);
  const [following, setFollowing] = useState(false);

  useEffect(() => {
    latest.current = { stats, snapshot };
    sendSnapshot.current?.();
  }, [stats, snapshot]);

  useEffect(() => {
    const iframe = frame.current;
    if (!iframe || !mapVersion) return;
    const id = crypto.randomUUID();
    let mode: "starting" | "binding" | "ready" | "stopped" = "starting";
    let lastSnapshot: NpcSnapshot | null = null;
    let resultVersion: string | undefined;
    const send = (type: string, fields = {}) => iframe.contentWindow?.postMessage({
      channel: BRIDGE_CHANNEL, version: BRIDGE_VERSION, bridge_id: id, type, ...fields,
    }, location.origin);
    const stop = () => {
      if (mode === "stopped") return;
      mode = "stopped";
      sendSnapshot.current = null;
      commands.current = null;
      send("DISPOSE");
    };
    const fail = () => {
      if (mode === "stopped") return;
      stop();
      setPhase("error");
    };
    const timeout = window.setTimeout(fail, 180_000);
    const ready = () => {
      window.clearTimeout(timeout);
      mode = "ready";
      commands.current = send;
      setPhase("ready");
    };
    const visibility = () => { if (target) send("VISIBILITY", { visible: !document.hidden }); };
    function receive(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== iframe?.contentWindow || mode === "stopped") return;
      const data = event.data;
      if (data?.channel !== BRIDGE_CHANNEL || data.version !== BRIDGE_VERSION || data.bridge_id !== id) return;
      if (data.type === "ERROR") { fail(); return; }
      if (data.type === "READY" && mode === "starting") {
        if (data.map_version !== mapVersion || (target ? !data.camera_zoom : !data.result_view)) { fail(); return; }
        mode = "binding";
        if (target) {
          visibility();
          sendSnapshot.current = () => {
            const next = latest.current.snapshot;
            if (!matchesOwnSnapshot(next, sessionId, mapVersion!) || next.npcs[0].npc_id !== target || lastSnapshot === next) return;
            lastSnapshot = next;
            send(mode === "binding" ? "INIT" : "SNAPSHOT", { session_id: sessionId, own_npc_id: target, snapshot: next });
          };
          sendSnapshot.current();
        } else {
          const city = latest.current.stats;
          if (!city) { fail(); return; }
          resultVersion = city.version;
          send("SET_RESULT_CITY", { payload: { ...city, map_version: mapVersion } });
        }
      }
      if (mode === "binding" && !target && data.type === "RESULT_FRAME" && data.result_version === resultVersion) {
        const moves = inspectCleanliness ? frameTrashPlacement : [frameWholeCity];
        for (const payload of moves) send("RESULT_CAMERA", { payload });
        ready();
      }
      if (mode === "binding" && target && data.type === "BOUND" && data.session_id === sessionId && data.npc_id === target) {
        setFollowing(true);
        ready();
      }
      if (mode === "ready" && target && data.type === "ZOOM_CHANGED" && Number.isFinite(data.zoom)) setZoom(data.zoom);
    }
    window.addEventListener("message", receive);
    document.addEventListener("visibilitychange", visibility);
    iframe.src = `${cityBuildBase(mapVersion)}/index.html?bridge_id=${id}${target ? "" : "&mode=result"}`;
    return () => {
      stop();
      clearTimeout(timeout);
      window.removeEventListener("message", receive);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [sessionId, mapVersion, target, inspectCleanliness]);

  function inspectTrashPlacement() {
    if (phase !== "ready" || !commands.current) return;
    for (const payload of frameTrashPlacement) commands.current("RESULT_CAMERA", { payload });
    setCamera(frameTrashPlacement.reduce(moveOverview, initialCamera));
  }

  function move(input: CameraMove) {
    if (phase !== "ready" || !commands.current) return;
    commands.current("RESULT_CAMERA", { payload: input });
    if (input.reset) commands.current("RESULT_CAMERA", { payload: frameWholeCity });
    setCamera(current => moveOverview(input.reset ? initialCamera : current, input.reset ? frameWholeCity : input));
  }

  useEffect(() => {
    const area = surface.current;
    if (!area || target || phase !== "ready") return;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? area!.clientHeight : 1);
      const input = { zoom: -Math.max(-150, Math.min(150, pixels)) * .003 };
      commands.current?.("RESULT_CAMERA", { payload: input });
      setCamera(current => moveOverview(current, input));
    }
    area.addEventListener("wheel", wheel, { passive: false });
    return () => area.removeEventListener("wheel", wheel);
  }, [phase, target]);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current || event.target instanceof HTMLButtonElement) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }
  function pan(event: PointerEvent<HTMLDivElement>) {
    const previous = drag.current;
    if (previous?.id !== event.pointerId) return;
    const unit = Math.max(1, event.currentTarget.clientHeight);
    move({ panX: (event.clientX - previous.x) / unit, panY: (event.clientY - previous.y) / unit });
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }
  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }
  function changeZoom(factor: number) {
    if (target) commands.current?.("SET_ZOOM", { zoom: Math.max(.5, Math.min(4, zoom * factor)) });
    else move({ zoom: Math.log(factor) });
  }

  return <>
    <div className={styles.mapViewport} aria-busy={phase === "loading"}>
      <iframe ref={frame} hidden={phase === "error"} title={target ? "참가자 추적 지도" : "도시 전체 지도"} />
      {phase !== "ready" && <div className={styles.mapNotice} role={phase === "error" ? "alert" : "status"}>
        {phase === "loading" ? (target ? "참가자 추적 화면을 연결하고 있습니다…" : "도시 전체 지도를 불러오고 있습니다…") : "도시 지도를 연결하지 못했습니다."}
        {phase === "error" && <button type="button" onClick={onRetry}>지도 다시 연결</button>}
      </div>}
      {!target && phase === "ready" && <div ref={surface} className={styles.mapSurface} role="group" tabIndex={0}
        aria-label="도시 지도. 드래그 또는 방향키로 이동"
        onPointerDown={startDrag} onPointerMove={pan} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return;
          const moves: Record<string, CameraMove> = {
            ArrowLeft: { panX: .08 }, ArrowRight: { panX: -.08 }, ArrowUp: { panY: .08 }, ArrowDown: { panY: -.08 },
          };
          if (moves[event.key]) { event.preventDefault(); move(moves[event.key]); }
        }}>
        <CitizenPins area={surface} camera={camera} snapshot={snapshot} participants={participants} onSelect={onSelect} />
      </div>}
    </div>
    <div className={styles.mapTools}>
      <span>{target ? (following ? `${participants.find(p => p.npc_id === target)?.nickname ?? "참가자"} 추적 중` : "추적 연결 중") : "드래그하여 이동 · 참가자 표식을 눌러 추적"}</span>
      <div role="group" aria-label="지도 조작">
        {!target && <button className={styles.quiet} type="button" onClick={inspectTrashPlacement}
          disabled={phase !== "ready"}>쓰레기 배치 보기</button>}
        <button className={styles.quiet} type="button" onClick={() => changeZoom(1 / 1.25)} disabled={phase !== "ready" || (target ? zoom <= .5 : camera.size >= 190)} aria-label="지도 축소">−</button>
        <button className={styles.quiet} type="button" onClick={() => changeZoom(1.25)} disabled={phase !== "ready" || (target ? zoom >= 4 : camera.size <= 12)} aria-label="지도 확대">+</button>
        <button className={styles.quiet} type="button" onClick={() => target ? onSelect(null) : move({ reset: true })}
          disabled={!target && phase !== "ready"}>{target ? "추적 해제 · 전체 보기" : "전체 보기"}</button>
      </div>
    </div>
  </>;
}

function CitizenPins({ area, camera, snapshot, participants, onSelect }: Pick<Props, "snapshot" | "participants" | "onSelect"> & {
  area: React.RefObject<HTMLDivElement | null>;
  camera: typeof initialCamera;
}) {
  const [clock, setClock] = useState({ receivedAt: 0, now: 0, snapshot: null as NpcSnapshot | null });
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [area]);
  useEffect(() => {
    if (!snapshot?.npcs.length) return;
    const receivedAt = performance.now();
    const timer = window.setInterval(() => setClock({ receivedAt, now: performance.now(), snapshot }), 100);
    return () => clearInterval(timer);
  }, [snapshot]);
  if (!snapshot || !size.width || !size.height) return null;
  const at = clock.snapshot === snapshot ? motionTime(snapshot, clock.receivedAt, clock.now) : Date.parse(snapshot.motion_time);
  const names = new Map(participants.map(p => [p.npc_id, p.nickname]));
  return snapshot.npcs.map(npc => {
    const name = names.get(npc.npc_id);
    const point = name && npcPosition(npc, at);
    if (!point) return null;
    const pin = projectCitizen(camera, point, size.width, size.height);
    if (pin.x < 0 || pin.x > 100 || pin.y < 0 || pin.y > 100) return null;
    return <button type="button" className={styles.mapPin} key={npc.npc_id} style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
      onClick={() => onSelect(npc.npc_id)} aria-label={`${name} 지도에서 추적`}>{name}</button>;
  });
}
