// Real-time checks against scripts/dev/v003-local.mjs only. No clock/route edits.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
import { npcPosition } from '../src/app/participate/lib/npc-motion.ts';

const local = JSON.parse(await readFile(process.argv[2], 'utf8'));
assert.match(local.root, /simus-v003-local-/);
const base = new URL(local.url).origin;
assert.equal(new URL(base).hostname, '127.0.0.1');
const sid = local.session_id;
const pool = new pg.Pool({ connectionString: `postgresql://postgres@127.0.0.1:${local.pgPort}/simus_v003_local` });
const output = process.env.V003_ALL_EVENTS_EVIDENCE || '/tmp/simus-v003-all-events-api.json';
const evidence = { started_at: new Date().toISOString(), base, scope: 'Real API/DB only; no renderer or physical-device claim', results: [] };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const routes = JSON.parse(await readFile(new URL('../src/lib/routes/data/v003-event-routes.json', import.meta.url), 'utf8'));
const plaza = JSON.parse(await readFile(new URL('../src/lib/routes/data/v003-local-route.json', import.meta.url), 'utf8'));
const plazaCode = 'EXHIBITION_30';
const litterCode = 'EXHIBITION_01';

async function check(situation, previous) {
  const row = { code: situation.code, kind: situation.code === litterCode ? 'litter' :
    routes.routes[situation.code]?.kind ?? (situation.code === plazaCode ? 'plaza' : 'manual'), status: 'RUNNING' };
  if (previous) evidence.chained_plaza = row;
  else evidence.results.push(row);
  let cookie = previous?.cookie;
  async function call(path, data) {
    const response = await fetch(base + path, { method: data ? 'POST' : 'GET', headers: {
      origin: base, 'content-type': 'application/json', ...(cookie ? { cookie } : {}),
    }, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(20000) });
    const body = await response.json();
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    return { status: response.status, body };
  }
  const event = () => call(`/api/sessions/${sid}/event`);
  const npc = () => call(`/api/sessions/${sid}/npc`);
  try {
    if (!previous) {
      assert.equal((await call('/api/participants', {})).status, 201);
      assert.equal((await call(`/api/sessions/${sid}/profile`, {
        nickname: `상황검사${situation.code.slice(-2)}`, department_id: 'dept-23', mbti: 'INFP', character_id: 'npc_01', glasses_id: 'none',
      })).status, 201);
    }
    const waiting = (await event()).body;
    assert.equal(waiting.phase, 'WAITING');
    assert.equal(waiting.test_situations.some(item => item.id === situation.id), row.kind !== 'litter');
    const startBody = { request_key: randomUUID(), ...(previous ? {} : { situation_id: situation.id }) };
    const startAt = Date.now();
    let active = waiting;
    if (row.kind !== 'litter') {
      const start = await call(`/api/sessions/${sid}/event/start`, startBody);
      assert.equal(start.status, 200, JSON.stringify(start.body));
      assert.ok(['GUIDING', 'ACTIVE'].includes(start.body.phase));
      const replay = await call(`/api/sessions/${sid}/event/start`, startBody);
      assert.equal(replay.status, 200);
      active = replay.body;
    }
    const approach = (await npc()).body;
    let queueCutter;
    if (row.code === 'EXHIBITION_04') {
      const queue = approach.event_npcs.filter(actor => actor.event_role === 'bus_passenger');
      assert.equal(queue.length, 3);
      assert.ok(queue.every(actor => actor.motion.speed_mps === 0));
      queueCutter = approach.event_npcs.find(actor => actor.event_role === 'queue_cutter');
      assert.ok(queueCutter);
      assert.ok(Date.parse(queueCutter.epoch) > Date.parse(approach.motion_time), 'the cutter waits for the participant');
      assert.ok(queueCutter.motion.points.at(-1)[0] > Math.max(...queue.map(actor => actor.motion.points[0][0])));
    }
    if (row.kind === 'plaza') {
      assert.equal(active.phase, 'GUIDING');
      assert.equal(active.speed_multiplier, 4);
      assert.equal(approach.npcs[0].motion.speed_mps, plaza.speed_mps * 4);
      if (previous) {
        row.from = previous.code;
        assert.ok(distance(approach.npcs[0].motion.points[0], plaza.points[0]) > 20, 'plaza walk starts away from spawn after the previous event');
      }
    }
    while (active.phase !== 'ACTIVE' && Date.now() - startAt < 120000) {
      await pause(500);
      active = (await event()).body;
    }
    assert.equal(active.phase, 'ACTIVE', 'real arrival within 120s');
    assert.equal(active.event.situation.code, situation.code);
    assert.equal(active.event.trigger_kind, row.kind === 'manual' ? 'MANUAL' : 'LOCATION');
    assert.equal(active.event.situation.choices.length, situation.choice_count);
    if (queueCutter) {
      const points = queueCutter.motion.points;
      const cutDistance = points.slice(1).reduce((sum, point, index) => sum + distance(point, points[index]), 0);
      const cutFinish = Date.parse(queueCutter.epoch) + cutDistance / queueCutter.motion.speed_mps * 1000;
      assert.ok(Date.parse(active.event.started_at) >= cutFinish, 'choices open after the cutter reaches the front');
    }
    row.arrival_ms = Date.now() - startAt;
    row.event_id = active.event.id;
    const stopped = (await npc()).body;
    const own = stopped.npcs[0];
    assert.equal(own.motion.speed_mps, 0);
    assert.equal(own.hidden === true, row.kind === 'entrance');
    row.hidden_at_event = own.hidden === true;
    row.stop = own.motion.points[0];
    if (row.kind === 'litter') {
      assert.deepEqual(approach.litter_point, plaza.points[1]);
      assert.equal(active.event.place_id, 'V003_PATROL_LITTER');
      assert.ok(distance(row.stop, approach.litter_point) <= 1.2);
    }
    if (row.kind === 'plaza') {
      assert.equal(active.event.place_id, plaza.event_location.place_id);
      assert.ok(distance(row.stop, plaza.interaction.point) <= plaza.interaction.radius_m);
    }
    if (row.kind === 'encounter') {
      assert.equal(stopped.event_npcs.length, situation.code === 'EXHIBITION_21' ? 2 : 1);
      const at = Date.parse(active.event.started_at);
      row.encounter_distance_m = Math.min(...stopped.event_npcs.map(target => distance(row.stop, npcPosition(target, at))));
      assert.ok(row.encounter_distance_m <= 1.351, 'participant reached the moving encounter NPC');
      row.encounter_roles = stopped.event_npcs.map(target => target.event_role);
      assert.ok(stopped.event_npcs.every(target => target.motion.speed_mps === 0), 'encounter partners stop for the open dialog');
    }
    if (row.kind === 'road') {
      const points = routes.routes[situation.code].points;
      row.distance_from_hazard_m = distance(row.stop, points.at(-1));
      assert.ok(row.distance_from_hazard_m >= 2.999, 'stop before road hazard');
    }
    if (row.kind === 'manual') assert.deepEqual(row.stop, approach.npcs[0].motion.points[0]);
    await pause(150);
    assert.deepEqual((await npc()).body.npcs[0].motion.points, own.motion.points);
    const payload = { session_id: sid, event_id: active.event.id, situation_id: situation.id,
      choice_id: active.event.situation.choices[0].id, request_key: randomUUID() };
    const saved = await call('/api/choices', payload);
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    const duplicate = await call('/api/choices', payload);
    assert.equal(duplicate.status, 200);
    assert.equal(duplicate.body.record_id, saved.body.record_id);
    const result = (await event()).body;
    assert.equal(result.phase, 'RESULT');
    assert.deepEqual(result.outcome.city, saved.body.city);
    assert.ok(!/alignment|x_score|y_score/.test(JSON.stringify(result)));
    const resultNpcs = (await npc()).body;
    assert.equal(resultNpcs.npcs[0].motion.speed_mps, 0);
    if (row.kind === 'encounter') {
      assert.deepEqual(resultNpcs.event_npcs, stopped.event_npcs, 'encounter partners remain at the meeting position during RESULT');
      row.encounter_frozen_through_result = true;
    }
    const ledger = (await pool.query(`SELECT count(*)::int AS count,
      min(happiness_delta_applied)::float8 AS happiness, min(safety_delta_applied)::float8 AS safety,
      min(cleanliness_delta_applied)::float8 AS cleanliness FROM simus.choice_records WHERE event_id=$1`, [active.event.id])).rows[0];
    assert.equal(ledger.count, 1);
    assert.deepEqual(saved.body.city, { happiness: ledger.happiness, safety: ledger.safety, cleanliness: ledger.cleanliness });
    row.city = saved.body.city;
    row.ledger_count = ledger.count;
    const confirmed = await call(`/api/sessions/${sid}/event/confirm`, { event_id: active.event.id });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.body.phase, 'WAITING');
    assert.ok(!confirmed.body.test_situations.some(item => item.id === situation.id));
    assert.equal((await call(`/api/sessions/${sid}/event/confirm`, { event_id: active.event.id })).status, 200);
    const resumed = (await npc()).body;
    assert.equal(resumed.event_npcs, undefined, 'confirmation clears the encounter actor snapshot');
    assert.notEqual(resumed.npcs[0].hidden, true);
    assert.ok(resumed.npcs[0].motion.revision > own.motion.revision);
    if (!['manual'].includes(row.kind)) {
      assert.ok(resumed.npcs[0].motion.speed_mps > 0);
      assert.ok(distance(npcPosition(resumed.npcs[0], Date.parse(resumed.motion_time) + 500), row.stop) > .1);
    }
    row.status = 'PASS';
  } catch (error) {
    row.status = 'FAIL'; row.error = error.stack;
  }
  console.log(row.status, row.code, row.kind, `${row.arrival_ms ?? '?'}ms`, row.error?.split('\n')[0] ?? '');
  return row.status === 'PASS' ? cookie : undefined;
}

try {
  assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name, 'simus_v003_local');
  const situations = (await pool.query(`SELECT s.id,s.code,(SELECT count(*)::int FROM simus.session_choices c
    WHERE c.session_id=s.session_id AND c.situation_id=s.id) AS choice_count
    FROM simus.session_situations s WHERE session_id=$1 AND code LIKE 'EXHIBITION_%' ORDER BY display_order,id`, [sid])).rows;
  assert.equal(situations.length, 30);
  assert.equal(situations.reduce((n, row) => n + row.choice_count, 0), 91);
  const initialPollution = (await pool.query(`UPDATE simus.region_states rs SET pollution=10,updated_at=clock_timestamp()
    FROM simus.region_states old WHERE rs.session_id=$1 AND (rs.session_id,rs.region_id)=(old.session_id,old.region_id)
    RETURNING old.region_id,old.pollution`, [sid])).rows;
  try { await check(situations.find(situation => situation.code === litterCode)); }
  finally {
    for (const { region_id, pollution } of initialPollution)
      await pool.query('UPDATE simus.region_states SET pollution=$3,updated_at=clock_timestamp() WHERE session_id=$1 AND region_id=$2',
        [sid, region_id, pollution]);
  }
  const plazaSituation = situations.find(situation => situation.code === plazaCode);
  const otherSituations = situations.filter(situation => situation.code !== litterCode);
  let cursor = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (cursor < otherSituations.length) {
      const situation = otherSituations[cursor++];
      const cookie = await check(situation);
      if (situation.code === 'EXHIBITION_29' && cookie)
        await check(plazaSituation, { code: situation.code, cookie });
    }
  }));
} finally {
  await pool.end();
  evidence.completed_at = new Date().toISOString();
  evidence.results.sort((a, b) => a.code.localeCompare(b.code));
  evidence.passed = evidence.results.filter(row => row.status === 'PASS').length;
  evidence.failed = evidence.results.filter(row => row.status === 'FAIL').length;
  await writeFile(output, JSON.stringify(evidence, null, 2) + '\n');
  console.log(`Evidence: ${output}; ${evidence.passed} passed / ${evidence.failed} failed`);
}
assert.equal(evidence.results.length, 30);
assert.equal(evidence.failed, 0);
assert.equal(evidence.chained_plaza?.status, 'PASS');
