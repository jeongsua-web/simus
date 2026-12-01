import { prepareChoice, fixtureSituation } from './event-fixture.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function runDepartmentStatisticsIntegration({ pool, env, token, templateId }) {
  async function call(path, { method = 'GET', data, cookie, admin = false } = {}) {
    if (path === '/api/choices' && data) await prepareChoice(pool, env, cookie, data);
    const response = await fetch(env.TEST_API_URL + path, {
      method,
      headers: { ...(cookie ? { cookie } : {}), ...(admin ? { authorization: `Bearer ${token}` } : {}),
        ...(data ? { 'content-type': 'application/json' } : {}) },
      body: data ? JSON.stringify(data) : undefined,
    });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  const created = await call('/api/admin/sessions', { method: 'POST', admin: true, data: {
    template_session_id: templateId, name: '4A 학과 집계 검증', duration_seconds: 300,
    impact_scale: 0.1, request_key: randomUUID(),
  } });
  assert.equal(created.status, 201);
  const sid = created.body.session_id;
  const path = `/api/sessions/${sid}/department-statistics`;
  assert.equal((await call('/api/sessions/00000000-0000-0000-0000-000000000000/department-statistics')).status, 404);
  const situation = await fixtureSituation(pool, sid);
  const signedChoices = (await pool.query(`SELECT id,alignment_dy FROM simus.session_choices
    WHERE session_id=$1 AND situation_id=$2 ORDER BY display_order,id`, [sid, situation.id])).rows;
  const goodChoice = signedChoices.find(choice => choice.alignment_dy > 0);
  const evilChoice = signedChoices.find(choice => choice.alignment_dy < 0);
  assert.ok(goodChoice && evilChoice);
  const neutral = (await pool.query(`SELECT situation_id,id FROM simus.session_choices
    WHERE session_id=$1 AND situation_id<>$2 AND alignment_dy=0 ORDER BY display_order,id LIMIT 1`,
    [sid, situation.id])).rows[0];
  const selected = [goodChoice.id, evilChoice.id, neutral.id];
  await pool.query(`UPDATE simus.session_choices c SET happiness_base=v.h,safety_base=v.s,cleanliness_base=v.k
    FROM (VALUES ($2::uuid,2,1,-1),($3::uuid,-1,0,2),($4::uuid,0,0,0)) v(id,h,s,k)
    WHERE c.session_id=$1 AND c.id=v.id`, [sid, ...selected]);
  const { id: region, code: regionCode } = (await pool.query('SELECT id,code FROM simus.session_regions WHERE session_id=$1 ORDER BY code LIMIT 1', [sid])).rows[0];
  await pool.query("INSERT INTO simus.session_regions(session_id,code,name) VALUES($1,'RANKING_TEST_REGION','Ranking fixture')", [sid]);
  await pool.query(`UPDATE simus.simulation_sessions SET rules_snapshot=jsonb_set(
    jsonb_set(rules_snapshot,ARRAY['initial_region_pollution',$2::text],'50'::jsonb),
    '{initial_region_pollution,RANKING_TEST_REGION}','20'::jsonb) WHERE id=$1`, [sid, regionCode]);
  await pool.query('UPDATE simus.session_regions SET aggregation_weight=CASE WHEN id=$2 THEN 3 ELSE 1 END WHERE session_id=$1', [sid, region]);
  const weightShare = 3 / (await pool.query('SELECT sum(aggregation_weight) AS weight FROM simus.session_regions WHERE session_id=$1', [sid])).rows[0].weight;
  await pool.query('DELETE FROM simus.choice_region_effects WHERE session_id=$1 AND choice_id=ANY($2::uuid[])', [sid, selected]);
  await pool.query(`INSERT INTO simus.choice_region_effects(session_id,situation_id,choice_id,region_id,pollution_base)
    VALUES ($1,$2,$3,$5,-2),($1,$2,$4,$5,4)`, [sid, situation.id, goodChoice.id, evilChoice.id, region]);
  assert.equal((await call(`/api/admin/sessions/${sid}/start`, { method: 'POST', admin: true,
    data: { request_key: randomUUID() } })).status, 200);
  const current = (await call('/api/sessions/current')).body.session;
  assert.ok(current.situations.every(t => t.choices.length === 0));
  const people = [];
  const groups = [...Array(5).fill('dept-01'), 'dept-02', ...Array(5).fill('dept-03'), 'dept-04'];
  for (const departmentId of groups) {
    const person = await call('/api/participants', { method: 'POST' });
    assert.equal(person.status, 201);
    assert.equal((await call(`/api/sessions/${sid}/join`, { method: 'POST', cookie: person.cookie })).status, 201);
    assert.equal((await call(`/api/sessions/${sid}/department`, { method: 'PUT', cookie: person.cookie,
      data: { department_id: departmentId } })).status, 200);
    people.push(person);
  }
  const pick = async (person, choiceId) => call('/api/choices', { method: 'POST', cookie: person.cookie,
    data: { session_id: sid, situation_id: situation.id, choice_id: choiceId, request_key: randomUUID() } });
  for (let i = 0; i < 4; i++) assert.equal((await pick(people[i], goodChoice.id)).status, 201);
  const before = await call(path);
  assert.equal(before.status, 200);
  assert.equal(before.body.departments.length, 4);
  assert.ok(before.body.departments.every(d => d.participant_count > 0 && d.choice_ranking === null));
  assert.ok(before.body.departments.every(d => Object.keys(d.city_rankings).length === 0));
  const first = before.body.departments.find(d => d.id === 'dept-01');
  assert.equal(first.participant_count, 5);
  assert.equal(first.response_count, 4);
  assert.equal(first.situations[0].respondent_count, 4);
  assert.equal(first.situations[0].suppressed, true);
  assert.equal(first.situations[0].choices, null);
  assert.equal(first.alignment, null);
  assert.equal((await call(path)).body.departments.find(d => d.id === 'dept-02').alignment, null);

  assert.equal((await pick(people[4], evilChoice.id)).status, 201);
  const opened = (await call(path)).body.departments.find(d => d.id === 'dept-01');
  assert.equal(opened.situations[0].respondent_count, 5);
  assert.deepEqual(opened.situations[0].choices.filter(c => c.count > 0).sort((a, b) => b.count - a.count)
    .map(c => [c.count, c.ratio]), [[4, 0.8], [1, 0.2]]);
  assert.equal(opened.alignment, null);
  for (let i = 6; i < 11; i++) {
    assert.equal((await pick(people[i], (i === 10 ? evilChoice : goodChoice).id)).status, 201);
  }
  assert.equal((await pick(people[5], evilChoice.id)).status, 201);
  for (const person of [people[0], people[6]]) {
    assert.equal((await call('/api/choices', { method: 'POST', cookie: person.cookie, data: {
      session_id: sid, situation_id: neutral.situation_id, choice_id: neutral.id, request_key: randomUUID(),
    } })).status, 201);
  }
  assert.equal((await call(`/api/admin/sessions/${sid}/end`, { method: 'POST', admin: true,
    data: { request_key: randomUUID() } })).status, 200);
  const final = (await call(path)).body;
  assert.equal(final.status, 'FINALIZED');
  const finalFirst = final.departments.find(d => d.id === 'dept-01');
  assert.equal(finalFirst.alignment.respondent_count, 5);
  assert.equal(finalFirst.alignment.no_response_count, 0);
  assert.equal(finalFirst.alignment.suppressed, false);
  assert.equal(Object.values(finalFirst.alignment.distribution).reduce((a, b) => a + b, 0), 5);
  const second = final.departments.find(d => d.id === 'dept-02');
  assert.equal(second.participant_count, 1);
  assert.equal(second.alignment.no_response_count, 0);
  assert.equal(second.alignment.suppressed, true);
  assert.equal(second.alignment.distribution, null);
  assert.equal(second.situations[0].choices, null);
  const third = final.departments.find(d => d.id === 'dept-03');
  const fourth = final.departments.find(d => d.id === 'dept-04');
  assert.deepEqual(finalFirst.choice_ranking, third.choice_ranking);
  assert.deepEqual(finalFirst.choice_ranking, {
    response_count: 6, good_ratio: 4 / 6, evil_ratio: 1 / 6, good_rank: 1, evil_rank: 1, good_tied: true, evil_tied: true,
  });
  assert.equal(second.choice_ranking, null);
  assert.equal(fourth.alignment.no_response_count, 1);
  assert.equal(fourth.choice_ranking, null);
  assert.deepEqual(fourth.city_rankings, {});
  assert.deepEqual(finalFirst.city_rankings, third.city_rankings);
  for (const [metric, average, rank] of [
    ['happiness', .7 / 6, 1], ['safety', .4 / 6, 1], ['cleanliness', -.2 / 6, 2], ['pollution', .4 * weightShare / 6, 1],
  ]) {
    const entry = finalFirst.city_rankings[metric];
    assert.ok(Math.abs(entry.average - average) < 1e-9, metric);
    assert.deepEqual([entry.response_count, entry.rank, entry.tied], [6, rank, true]);
    assert.equal(second.city_rankings[metric].response_count, 1);
  }
  assert.equal(second.city_rankings.happiness.average, -.1);
  assert.equal(second.city_rankings.safety.average, 0);
  assert.equal(second.city_rankings.cleanliness.rank, 1);
  assert.ok(Math.abs(second.city_rankings.pollution.average - (-.4 * weightShare)) < 1e-9);
  assert.equal(second.city_rankings.pollution.rank, 3);
  console.log('PASS: department city rankings, one response eligibility, zero/negative effects, weighted pollution, ties and detailed suppression');
}
