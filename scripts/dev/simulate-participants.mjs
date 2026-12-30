// Presentation driver. All participant and city writes use the web APIs.
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { setMaxListeners } from 'node:events';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const localSessionId = '16000000-0000-0000-0000-000000000001';
const mapVersion = 'city-masterplan-v003-local-v1';
const pathVersion = 'city-masterplan-v003-plaza30-v1';
const eventCode = 'EXHIBITION_30';
const personas = ['INFP', 'ESTJ', 'ISFJ', 'ENTP', 'ISTP', 'ENFJ'];
const departments = ['dept-23', 'dept-01', 'dept-08', 'dept-17'];

const options = {
  state: { type: 'string' },
  url: { type: 'string' },
  'session-name': { type: 'string' },
  respond: { type: 'boolean' },
  participants: { type: 'string', default: '10' },
  'join-interval-ms': { type: 'string', default: '1200' },
  'answer-min-ms': { type: 'string', default: '800' },
  'answer-max-ms': { type: 'string', default: '5500' },
  'choice-pattern': { type: 'string', default: '3,2,1,1,1' },
  'result-hold-ms': { type: 'string', default: '1800' },
  'hold-ms': { type: 'string', default: '60000' },
  help: { type: 'boolean', short: 'h' },
};

const controller = new AbortController();
const { signal } = controller;
setMaxListeners(0, signal); // A run can have many independent timers on the stop signal.
const pause = ms => sleep(ms, undefined, { signal });

function integer(values, option, min, max) {
  const value = Number(values[option]);
  if (!/^\d+$/.test(values[option]) || !Number.isSafeInteger(value) || value < min || value > max)
    throw new Error(`--${option}: expected an integer between ${min} and ${max}`);
  return value;
}

function configuration(values) {
  if (values.url ? values.state !== undefined || !values['session-name']?.trim()
    : !values.state || values['session-name'] !== undefined || values.respond)
    throw new Error('Use --state <local-state.json> or --url <https-origin> --session-name <filming-round>');
  if (!/^[1-3](,[1-3])*$/.test(values['choice-pattern']))
    throw new Error('--choice-pattern: expected comma-separated menu positions from 1 to 3');
  const minAnswer = integer(values, 'answer-min-ms', 0, 60_000);
  return {
    count: integer(values, 'participants', 1, 100),
    joinInterval: integer(values, 'join-interval-ms', 0, 60_000),
    minAnswer,
    maxAnswer: integer(values, 'answer-max-ms', minAnswer, 60_000),
    pattern: values['choice-pattern'].split(',').map(Number),
    resultHold: integer(values, 'result-hold-ms', 0, 60_000),
    hold: integer(values, 'hold-ms', 0, 3_600_000),
  };
}

function api(origin, headers = {}) {
  let cookie;
  return async (path, { data, issueCookie = false } = {}) => {
    const request = {
      method: issueCookie || data !== undefined ? 'POST' : 'GET',
      headers: { origin, ...headers, ...(cookie ? { cookie } : {}),
        ...(data === undefined ? {} : { 'content-type': 'application/json' }) },
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: 'error',
    };
    // Issuance has no request key; retrying a lost issuance could create another account.
    const attempts = issueCookie ? 1 : 3;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      signal.throwIfAborted();
      let response;
      let payload;
      try {
        response = await fetch(origin + path, { ...request, signal: AbortSignal.timeout(8000) });
        if (response.ok) payload = await response.json();
      } catch (error) {
        if (attempt === attempts) throw new Error(`${request.method} ${path}: ${error.message}`);
        await pause(attempt * 350);
        continue;
      }
      if (response.ok) {
        if (issueCookie) {
          const entry = response.headers.getSetCookie().find(value => value.startsWith('simus_participant='));
          assert.ok(response.status === 201 && entry && payload.participant_id, 'New participant cookie missing');
          cookie = entry.split(';', 1)[0];
        }
        return payload;
      }
      if (attempt < attempts && (response.status === 429 || response.status >= 500)) {
        await response.body?.cancel();
        await pause(attempt * 350);
        continue;
      }
      const error = await response.json().catch(() => null);
      throw new Error(`${request.method} ${path}: HTTP ${response.status} ${error?.error?.code ?? ''}`.trim());
    }
  };
}

async function waitForActive(call, path, state, deadline, startAvailable) {
  for (;;) {
    if (state.phase === 'ACTIVE') return state.event;
    if (!['WAITING', 'GUIDING'].includes(state.phase) || performance.now() >= deadline)
      throw new Error(`ACTIVE not reached (phase=${state.phase})`);
    await pause(randomInt(650, 1151));
    state = startAvailable && state.phase === 'WAITING' && state.can_start
      ? await call(path + '/start', { data: { request_key: randomUUID() } })
      : await call(path);
  }
}

async function resolveRound(values) {
  if (values.url) {
    const url = new URL(values.url);
    if (url.protocol !== 'https:' || url.href !== url.origin + '/')
      throw new Error('--url must be an HTTPS origin');
    const { session } = await api(url.origin)('/api/sessions/current');
    if (!session || session.name !== values['session-name'] || session.status !== 'RUNNING' ||
        !session.accepting_choices)
      throw new Error('Start the named filming round and make sure it is accepting participants');
    const plaza = session.situations?.find(item => item.code === eventCode);
    if (values.respond && !plaza?.id)
      throw new Error('The filming round must include EXHIBITION_30 to enable responses');
    return { origin: url.origin, sessionId: session.id, plazaId: plaza?.id, walkOnly: !values.respond, deployedSituations: new Map(session.situations?.map(item => [item.id, item.code])) };
  }

  const local = JSON.parse(await readFile(values.state, 'utf8'));
  if (local.presentation !== true || local.session_id !== localSessionId || typeof local.admin_token !== 'string' ||
      !Number.isInteger(local.port) || local.port < 1 || local.port > 65535)
    throw new Error('Expected the presentation state file from v003-local.mjs --demo');

  const origin = `http://127.0.0.1:${local.port}`;
  const admin = api(origin, { authorization: `Bearer ${local.admin_token}` });
  const { sessions } = await admin('/api/admin/sessions');
  const demo = sessions.find(session => session.id === localSessionId);
  const { session } = await api(origin)('/api/sessions/current');
  // Normal session start also adds the unplaced, neutral greeting.
  const situations = session?.situations.filter(item => item.code !== 'SIMUS_COMMON_ENCOUNTER');
  if (demo?.name !== 'SIM:US 기말발표 로컬 시연' || demo.status !== 'RUNNING' ||
      demo.map_version !== mapVersion || demo.path_version !== pathVersion ||
      session?.id !== localSessionId || !session.accepting_choices ||
      situations?.length !== 1 || situations[0].code !== eventCode)
    throw new Error('Expected the open, isolated v003 presentation round with only EXHIBITION_30');
  return { origin, sessionId: localSessionId, plazaId: situations[0].id, walkOnly: false };
}

async function main() {
  const { values } = parseArgs({ options });
  if (values.help) {
    console.log('node scripts/dev/simulate-participants.mjs --state <local-state.json> [--participants 10]');
    console.log('node scripts/dev/simulate-participants.mjs --url <https-origin> --session-name <filming-round> [--participants 50] [--respond]');
    for (const [name, option] of Object.entries(options)) {
      if (option.default !== undefined) console.log(`  --${name.padEnd(18)} default ${option.default}`);
    }
    return;
  }
  const config = configuration(values);
  const { origin, sessionId, plazaId, walkOnly, deployedSituations } = await resolveRound(values);
  const path = `/api/sessions/${sessionId}`;
  const eventPath = path + '/event';
  const publicApi = api(origin);

  async function logCity(stage) {
    const { city_state: state } = await publicApi('/api/city-state');
    assert.equal(state?.session_id, sessionId);
    console.log(`CITY ${stage} version=${state.version} happiness=${state.happiness} safety=${state.safety} cleanliness=${state.cleanliness}`);
  }

  console.log(`START ${config.count} citizens | ${origin}/admin | ${origin}/participate`);
  if (!walkOnly) await logCity('before');

  const label = randomUUID().slice(0, 4);
  const workers = [];
  const heartbeats = [];
  const participantIds = new Set();
  const citizens = new Set();
  let answered = 0;
  let confirmed = 0;
  let responseFailures = 0;
  let failure;

  function watch(task, name) {
    return task.catch(error => {
      if (signal.aborted) return;
      failure = new Error(`${name}: ${error.message}`);
      controller.abort();
    });
  }

  async function keepOnline(call) {
    for (;;) {
      await pause(15_000);
      await call(path + '/population', { data: {} });
    }
  }

  async function participate(call, name, index) {
    const deadline = performance.now() + (deployedSituations ? 300_000 : 120_000);
    let state = await call(eventPath);
    for (;;) {
      const event = await waitForActive(call, eventPath, state, deadline, Boolean(deployedSituations));
      const code = event?.situation?.code;
      const valid = deployedSituations
        ? code && deployedSituations.get(event.situation_id) === code
        : event?.situation_id === plazaId && code === eventCode &&
          event.trigger_kind === 'LOCATION' && event.place_id === eventCode;
      assert.ok(event?.id && valid, `Unexpected event (code=${code}, trigger=${event?.trigger_kind}, place=${event?.place_id}); choice withheld`);
      state = await answer(call, name, index, event);
      if (event.situation_id === plazaId || state.phase === 'CLOSED') return;
      if (performance.now() >= deadline) throw new Error('Plaza response timed out');
    }
  }

  async function answer(call, name, index, event) {
    const choices = event.situation.choices;
    const preferred = config.pattern[index % config.pattern.length];
    const choice = choices.find(item => item.display_order === preferred) ??
      (deployedSituations ? choices[index % choices.length] : undefined);
    assert.ok(choice, `No usable choice for ${event.situation.code} (preferred position ${preferred})`);

    const responseDelay = randomInt(config.minAnswer, config.maxAnswer + 1);
    await pause(responseDelay);
    const receipt = await call('/api/choices', { data: {
      session_id: sessionId, situation_id: event.situation_id, event_id: event.id,
      choice_id: choice.id, request_key: randomUUID(),
    } });
    answered++;
    console.log(`CHOICE ${name} ${event.situation.code} #${choice.display_order} after=${responseDelay}ms version=${receipt.state_version}${receipt.replayed ? ' replayed' : ''}`);
    const result = await call(eventPath);
    if (result.phase === 'RESULT') {
      assert.equal(result.event?.id, event.id);
      assert.equal(result.outcome?.record_id, receipt.record_id);
      await pause(config.resultHold);
      const next = await call(eventPath + '/confirm', { data: { event_id: event.id } });
      assert.ok(['WAITING', 'GUIDING', 'CLOSED', ...(deployedSituations ? ['ACTIVE'] : [])].includes(next.phase),
        `Unexpected phase after confirmation: ${next.phase}`);
      confirmed++;
      console.log(`CONFIRM ${name} phase=${next.phase}`);
      return next;
    }
    assert.ok(['WAITING', 'GUIDING', 'CLOSED', ...(deployedSituations ? ['ACTIVE'] : [])].includes(result.phase),
      `Unexpected post-choice phase: ${result.phase}`);
    return result;
  }

  async function join(index) {
    const name = `시연${label}${String(index + 1).padStart(2, '0')}`;
    const call = api(origin);
    const { participant_id: id } = await call('/api/participants', { issueCookie: true });
    assert.ok(!participantIds.has(id), 'Participant identity was reused');
    participantIds.add(id);
    const { profile } = await call(path + '/profile', { data: {
      nickname: name, department_id: departments[index % departments.length],
      mbti: personas[index % personas.length],
      character_id: `npc_${String(index % 16 + 1).padStart(2, '0')}`, glasses_id: 'none',
    } });
    assert.ok(profile?.citizen_no && !citizens.has(profile.citizen_no), 'Missing or duplicate citizen number');
    citizens.add(profile.citizen_no);
    console.log(`JOIN ${citizens.size}/${config.count} ${name} citizen=${profile.citizen_no}`);
    await call(path + '/population', { data: {} });
    heartbeats.push(watch(keepOnline(call), name));
    if (walkOnly) return;
    const task = participate(call, name, index);
    workers.push(deployedSituations ? task.catch(error => {
      if (signal.aborted) return;
      responseFailures++;
      console.error(`RESPONSE_ERROR ${name}: ${error.message}`);
    }) : watch(task, name));
  }

  try {
    for (let index = 0; index < config.count; index++) {
      if (index > 0) await pause(config.joinInterval);
      await join(index);
    }
    await Promise.all(workers);
    signal.throwIfAborted();
    if (!walkOnly) await logCity('after');
    console.log(`HOLD ${config.hold}ms for filming (Ctrl+C stops simulated activity)`);
    await pause(config.hold);
  } catch (error) {
    if (!signal.aborted) failure = error;
  } finally {
    controller.abort();
    await Promise.all([...workers, ...heartbeats]);
    console.log(`STOP joined=${citizens.size}/${config.count} answered=${answered} confirmed=${confirmed} response_failures=${responseFailures}`);
  }
  if (failure) throw failure;
  if (responseFailures) process.exitCode = 1;
}

for (const [signum, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.on(signum, () => {
    process.exitCode = code;
    controller.abort();
  });
}
try {
  await main();
} catch (error) {
  if (!signal.aborted || !process.exitCode) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
