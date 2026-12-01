import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";
import pg from "pg";

const web = fileURLToPath(new URL("../", import.meta.url));
nextEnv.loadEnvConfig(web, true);
const root = process.env.SIMUS_RESULT_VIDEO_DIR || path.join(tmpdir(), "simus-result-videos");
const project = path.resolve(process.env.SIMUS_VIDEO_UNITY_PROJECT || path.join(web, "../unity"));
const unity = process.env.SIMUS_VIDEO_UNITY_EDITOR || (process.platform === "win32"
  ? "C:/Program Files/Unity/Hub/Editor/6000.3.24f1/Editor/Unity.exe" : "");
const once = process.argv.includes("--once");
if (!unity || !process.env.DATABASE_URL) throw new Error("Configure SIMUS_VIDEO_UNITY_EDITOR and DATABASE_URL.");
await mkdir(root, { recursive: true });

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 5000 });
const shutdown = new AbortController();
let activeRender;
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {
  shutdown.abort();
  activeRender?.kill();
});
const retryAfter = new Map();

function runUnity(job, log) {
  return new Promise((resolve, reject) => {
    const render = spawn(unity, ["-batchmode", "-quit", "-projectPath", project,
      "-executeMethod", "SimusResultVideo.Render", "-simusVideoJob", job, "-logFile", log],
    { stdio: "ignore", windowsHide: true, env: Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !/^(DATABASE_URL|ADMIN_|SESSION_JOB_TOKEN)/i.test(key))) });
    activeRender = render;
    const timer = setTimeout(() => render.kill(), 20 * 60_000);
    render.once("error", reject);
    render.once("close", code => {
      clearTimeout(timer);
      activeRender = undefined;
      if (code === 0) resolve();
      else reject(new Error(`Unity exit ${code}. Log: ${log}`));
    });
  });
}

async function renderPending() {
  const db = await pool.connect();
  let locked = false;
  try {
    locked = (await db.query("SELECT pg_try_advisory_lock(hashtextextended('simus-result-video-worker',0)) AS locked")).rows[0].locked;
    if (!locked) return;
    const { rows } = await db.query(`SELECT s.id, r.final_state_version::text AS version,
      r.happiness::float8, r.safety::float8, r.cleanliness::float8, r.overall_pollution::float8 AS pollution,
      (r.rules_snapshot->'initial_city_state'->>'happiness')::float8 AS initial_happiness,
      (r.rules_snapshot->'initial_city_state'->>'safety')::float8 AS initial_safety,
      (r.rules_snapshot->'initial_city_state'->>'cleanliness')::float8 AS initial_cleanliness,
      (SELECT sum((r.rules_snapshot->'initial_region_pollution'->>g.code)::numeric * g.aggregation_weight)
        / nullif(sum(g.aggregation_weight),0) FROM simus.session_regions g WHERE g.session_id=s.id)::float8 AS initial_pollution
      FROM simus.session_results r JOIN simus.simulation_sessions s ON s.id=r.session_id
      WHERE s.status='FINALIZED' AND s.npc_motion->>'map_version'='city-masterplan-v003-local-v1'
      ORDER BY r.finalized_at DESC, s.id`);
    for (const row of rows) {
      if (shutdown.signal.aborted) break;
      const key = `${row.id}-${row.version}`;
      const output = path.join(root, `${key}.mp4`);
      if ((retryAfter.get(key) ?? 0) > Date.now() || (await stat(output).catch(() => null))?.size) continue;
      const stem = path.join(root, `.${key}-${randomUUID()}`);
      const partial = `${stem}.mp4`;
      const job = `${stem}.json`;
      const log = path.join(root, `${key}.log`);
      try {
        await writeFile(job, JSON.stringify({ ...row, output: partial }));
        await runUnity(job, log);
        if (!(await stat(partial)).size) throw new Error("Empty video.");
        await rename(partial, output);
        retryAfter.delete(key);
        console.log(`Result city video ready: ${key}`);
      } catch (error) {
        retryAfter.set(key, Date.now() + 5 * 60_000);
        console.error(error);
        if (once) throw error;
      } finally {
        await Promise.all([rm(job, { force: true }), rm(partial, { force: true })]);
      }
    }
  } finally {
    try {
      if (locked) await db.query("SELECT pg_advisory_unlock(hashtextextended('simus-result-video-worker',0))");
    } finally { db.release(); }
  }
}

try {
  do {
    try { await renderPending(); }
    catch (error) { if (once) throw error; console.error(error.message); }
    if (!once && !shutdown.signal.aborted) await delay(8000, undefined, { signal: shutdown.signal }).catch(() => {});
  } while (!once && !shutdown.signal.aborted);
} finally { await pool.end(); }
