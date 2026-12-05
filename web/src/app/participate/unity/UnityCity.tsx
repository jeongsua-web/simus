"use client";

import { useEffect, useRef, useState } from "react";
import { BRIDGE_CHANNEL, BRIDGE_VERSION, matchesOwnSnapshot, readUnityEvent } from "./unity-bridge";
import type { NpcSnapshot } from "../lib/npc-motion";
import styles from "../participate.module.css";
import { cityBuildBase, isRetiredCity, V003_MAP_VERSION } from "@/lib/city/city-builds";
import Population from "../components/Population";

type View = { phase: "loading" | "ready" | "error"; message: string; src?: string; zoomSupported?: boolean; parkMusic?: boolean; choiceReactions?: boolean };

export default function UnityCity({ sessionId, onReady, onParkMusicAvailable, onChoiceReactionsAvailable, onReactionFinished, motionRefresh = 0, eventCode }: {
  sessionId: string; onReady?: (ready: boolean) => void; onParkMusicAvailable?: (available: boolean) => void;
  onChoiceReactionsAvailable?: (available: boolean) => void; onReactionFinished?: (eventId: string) => void;
  motionRefresh?: number; eventCode?: string | null;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const blackoutLayer = useRef<HTMLDivElement>(null);
  const zoomCommand = useRef<((zoom: number) => void) | null>(null);
  const refreshMotion = useRef<(() => void) | null>(null);
  const [zoom, setZoom] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<View>({ phase: "loading", message: "도시를 준비하고 있습니다…" });
  const alarm = eventCode === "EXHIBITION_29";

  useEffect(() => { onReady?.(view.phase === "ready"); }, [view.phase, onReady]);
  useEffect(() => { onParkMusicAvailable?.(view.phase === "ready" && view.parkMusic === true); }, [view.phase, view.parkMusic, onParkMusicAvailable]);
  useEffect(() => { onChoiceReactionsAvailable?.(view.phase === "ready" && view.choiceReactions === true); }, [view.phase, view.choiceReactions, onChoiceReactionsAvailable]);
  useEffect(() => { if (motionRefresh) refreshMotion.current?.(); }, [motionRefresh]);
  useEffect(() => { refreshMotion.current?.(); }, [eventCode]);
  useEffect(() => {
    const layer = blackoutLayer.current;
    // A missing snapshot can occur while saving a choice or retrying a request.
    if (!layer || eventCode === undefined) return;
    if (eventCode === "EXHIBITION_26") layer.dataset.active = "true";
    else if (layer.dataset.active === "true") layer.dataset.active = "false";
  }, [eventCode]);
  useEffect(() => {
    if (!alarm || typeof AudioContext === "undefined") return;
    const context = new AudioContext();
    const pulse = () => {
      if (document.hidden || context.state !== "running") return;
      const now = context.currentTime;
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.frequency.setValueAtTime(600, now);
      tone.frequency.linearRampToValueAtTime(840, now + .31);
      volume.gain.setValueAtTime(0, now);
      volume.gain.linearRampToValueAtTime(.045, now + .035);
      volume.gain.linearRampToValueAtTime(0, now + .4);
      tone.connect(volume).connect(context.destination);
      tone.start(now);
      tone.stop(now + .4);
    };
    void context.resume().then(pulse).catch(() => {});
    const timer = window.setInterval(pulse, 1250);
    return () => { window.clearInterval(timer); void context.close(); };
  }, [alarm]);

  useEffect(() => {
    const controller = new AbortController();
    const bridgeId = crypto.randomUUID();
    let disposed = false, failed = false, ready = false, bound = false, busy = false, refreshQueued = false;
    let mapVersion = "", pathVersion = "", own: NpcSnapshot | null = null;
    const send = (type: string, payload: object = {}) => frame.current?.contentWindow?.postMessage({
      channel: BRIDGE_CHANNEL, version: BRIDGE_VERSION, bridge_id: bridgeId, type, ...payload,
    }, location.origin);
    zoomCommand.current = value => {
      if (bound && !failed && !disposed) send("SET_ZOOM", { zoom: value });
    };
    const fail = (message: string) => {
      if (disposed || failed) return;
      failed = true;
      controller.abort();
      // Removing the iframe also disposes a failed WebGL runtime.
      setView({ phase: "error", message });
    };
    const deadline = window.setTimeout(() => fail("도시 연결에 시간이 오래 걸리고 있습니다. 다시 시도해 주세요."), 180_000);
    async function sync(refresh = false) {
      if (disposed || failed || !ready || document.hidden) return;
      if (busy) {
        refreshQueued ||= refresh;
        return;
      }
      busy = true;
      try {
        const response = await fetch(`/api/sessions/${sessionId}/npc`, { cache: "no-store", signal: controller.signal });
        if (response.status === 401) { fail("참여 인증을 확인할 수 없습니다. 참여 화면을 새로고침해 주세요."); return; }
        if (!response.ok) throw new Error("NPC request failed");
        const data: unknown = await response.json();
        if (!matchesOwnSnapshot(data, sessionId, mapVersion)) {
          fail("이 회차의 도시와 캐릭터 정보를 연결할 수 없습니다. 잠시 후 다시 시도해 주세요."); return;
        }
        if (data.npcs[0].motion.path_version !== pathVersion) {
          fail("이 회차의 캐릭터 경로 버전이 변경되었습니다. 관리자에게 문의해 주세요."); return;
        }
        if (disposed || failed) return;
        if (own && own.npcs[0].npc_id !== data.npcs[0].npc_id) { fail("캐릭터 정보가 변경되었습니다. 다시 연결해 주세요."); return; }
        own = data;
        send(bound ? "SNAPSHOT" : "INIT", { session_id: sessionId, own_npc_id: data.npcs[0].npc_id, snapshot: data });
        if (bound) setView(v => ({ ...v, phase: "ready", message: data.frozen ? "회차가 끝나 캐릭터가 멈췄습니다." : "내 캐릭터를 따라가는 중" }));
      } catch {
        if (!disposed && !failed) setView(v => ({ ...v, message: "도시 연결을 확인하고 있습니다…" }));
      } finally {
        busy = false;
        if (refreshQueued) {
          refreshQueued = false;
          void sync();
        }
      }
    }
    refreshMotion.current = () => void sync(true);
    function receive(event: MessageEvent) {
      if (disposed || failed || event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      const message = readUnityEvent(event.data, bridgeId);
      if (!message) return;
      if (message.type === "REACTION_FINISHED" && bound && message.event_id) { onReactionFinished?.(message.event_id); return; }
      if (message.type === "ZOOM_CHANGED" && bound) { setZoom(message.zoom!); return; }
      if (message.type === "ERROR") { fail("도시를 표시하지 못했습니다. 다시 시도해 주세요."); return; }
      if (message.type === "READY") {
        if (message.map_version !== mapVersion) { fail("도시 버전이 맞지 않습니다. 잠시 후 다시 시도해 주세요."); return; }
        ready = true;
        setView(v => ({ ...v, zoomSupported: message.camera_zoom === true }));
        send("VISIBILITY", { visible: !document.hidden });
        void sync();
      }
      if (message.type === "BOUND" && own && message.session_id === sessionId && message.npc_id === own.npcs[0].npc_id) {
        bound = true;
        window.clearTimeout(deadline);
        setView(v => ({ ...v, phase: "ready", message: own!.frozen ? "회차가 끝나 캐릭터가 멈췄습니다." : "내 캐릭터를 따라가는 중" }));
      }
    }
    const resume = () => { if (ready) send("VISIBILITY", { visible: !document.hidden }); void sync(); };
    window.addEventListener("message", receive);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    const timer = window.setInterval(() => void sync(), 2500);
    async function prepare() {
      setZoom(1);
      setView({ phase: "loading", message: "도시를 준비하고 있습니다…" });
      try {
        const ownResponse = await fetch(`/api/sessions/${sessionId}/npc`, { cache: "no-store", signal: controller.signal });
        if (!ownResponse.ok) throw new Error("NPC unavailable");
        const initial = await ownResponse.json();
        const sessionMap = initial.npcs?.[0]?.motion?.map_version;
        if (typeof sessionMap !== "string" || !matchesOwnSnapshot(initial, sessionId, sessionMap)) throw new Error("Invalid NPC");
        if (isRetiredCity(sessionMap)) { fail("이 회차의 도시 버전은 종료되었습니다. 현재 회차에서 새 도시에 입장할 수 있어요."); return; }
        const base = cityBuildBase(sessionMap);
        let buildBase = base;
        const buildRequest = (root: string) => fetch(`${root}/build.json`, { cache: "no-store", signal: controller.signal });
        let response = await buildRequest(base + (initial.event_walks ? "/event-tests" : ""));
        if (initial.event_walks && response.ok) buildBase += "/event-tests";
        else if (initial.event_walks && response.status === 404) response = await buildRequest(base);
        if (response.status === 404) { fail("도시 화면을 준비 중입니다. 잠시 후 다시 시도해 주세요."); return; }
        if (!response.ok) throw new Error("Build unavailable");
        const build = await response.json();
        if (build.protocol_version !== BRIDGE_VERSION || typeof build.map_version !== "string" || !build.map_version.trim()) throw new Error("Invalid build");
        if (build.map_version !== sessionMap || build.npc_motion_enabled === false ||
          (sessionMap === V003_MAP_VERSION && (build.npc_motion_enabled !== true || !build.path_versions?.includes(initial.npcs[0].motion.path_version)))) {
          fail("회차의 도시 또는 경로 버전과 배포 빌드가 맞지 않습니다. 관리자에게 문의해 주세요."); return;
        }
        if (disposed || failed) return;
        mapVersion = build.map_version;
        pathVersion = initial.npcs[0].motion.path_version;
        own = initial;
        setView({ phase: "loading", message: "도시를 불러오고 있습니다…", parkMusic: build.park_music === true,
          choiceReactions: build.choice_reactions === true,
          src: `${buildBase}/index.html?bridge_id=${encodeURIComponent(bridgeId)}` });
      } catch { fail("도시를 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요."); }
    }
    void prepare();
    return () => {
      send("DISPOSE");
      disposed = true;
      zoomCommand.current = null;
      refreshMotion.current = null;
      controller.abort();
      window.clearTimeout(deadline);
      window.clearInterval(timer);
      window.removeEventListener("message", receive);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [sessionId, attempt, onReactionFinished]);

  return <section className={styles.cityTrack} aria-label="내 캐릭터를 따라가는 도시" aria-busy={view.phase === "loading"}>
    {view.src && <iframe key={view.src} ref={frame} src={view.src} title="SIM:US 도시" className={styles.cityFrame}
      style={{ visibility: view.phase === "ready" ? "visible" : "hidden" }} onError={() => setView({ phase: "error", message: "도시를 불러오지 못했습니다. 다시 시도해 주세요." })} />}
    <div ref={blackoutLayer} className={styles.blackout} aria-hidden="true" />
    {eventCode === "EXHIBITION_27" && <div className={styles.rain} aria-hidden="true" />}
    {alarm && <div className={styles.alarm} aria-hidden="true" />}
    <div className={styles.cityOverlay}>
      <Population key={sessionId} sessionId={sessionId} />
      <div className={styles.cityStatus} role={view.phase === "error" ? "alert" : "status"}>
        <p>{view.message}</p>
        {view.phase === "loading" && <span>처음 접속할 때는 시간이 걸릴 수 있어요.</span>}
        {view.phase === "error" && <button className={styles.secondaryButton} onClick={() => setAttempt(n => n + 1)}>도시 다시 연결</button>}
      </div>
      {view.phase === "ready" && view.zoomSupported && <div className={styles.cityZoom} role="group" aria-label="캐릭터 화면 확대·축소">
        <button type="button" aria-label="캐릭터 화면 축소" title="축소" disabled={zoom <= .5} onClick={() => zoomCommand.current?.(Math.max(.5, zoom / 1.25))}>−</button>
        <button type="button" aria-label="기본 배율로 되돌리기" title="기본 배율로 되돌리기" onClick={() => zoomCommand.current?.(1)}>{Math.round(zoom * 100)}%</button>
        <button type="button" aria-label="캐릭터 화면 확대" title="확대" disabled={zoom >= 4} onClick={() => zoomCommand.current?.(Math.min(4, zoom * 1.25))}>+</button>
      </div>}
    </div>
  </section>;
}
