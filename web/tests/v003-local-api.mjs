// Real local API check; use only the disposable v003-local runner.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import pg from 'pg';
import {npcPosition} from '../src/app/participate/lib/npc-motion.ts';
const base=process.env.V003_TEST_URL||'http://127.0.0.1:3210';
assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
const sid='16000000-0000-0000-0000-000000000001';
let cookie;
const evidence={base,sid,started_at:new Date().toISOString(),samples:[]};
async function call(path,data){const r=await fetch(base+path,{method:data?'POST':'GET',headers:{'content-type':'application/json',origin:base,...(cookie?{cookie}:{})},body:data?JSON.stringify(data):undefined});const body=await r.json();if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return {status:r.status,body};}
const event=()=>call(`/api/sessions/${sid}/event`);
const npc=()=>call(`/api/sessions/${sid}/npc`);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
assert.equal((await call('/api/participants',{})).status,201);
assert.equal((await call(`/api/sessions/${sid}/profile`,{nickname:'검증시민',department_id:'dept-23',mbti:'INFP',character_id:'npc_01',glasses_id:'none'})).status,201);
assert.equal((await event()).body.phase,'WAITING');
const idle=(await npc()).body;assert.equal(idle.npcs[0].motion.speed_mps,1.4);
await pause(2100);assert.equal((await event()).body.phase,'WAITING');
const started=Date.now(),key=randomUUID();
const start=await call(`/api/sessions/${sid}/event/start`,{request_key:key});assert.equal(start.status,200,JSON.stringify(start));assert.equal(start.body.phase,'GUIDING');
assert.equal(start.body.speed_multiplier,1,'Fresh plaza start uses the regular walking pace');
const replay=await call(`/api/sessions/${sid}/event/start`,{request_key:key});assert.equal(replay.status,200);assert.equal(replay.body.phase,'GUIDING');
const moving=(await npc()).body;assert.ok(moving.npcs[0].motion.speed_mps>0);
assert.equal(moving.npcs[0].motion.map_version,'city-masterplan-v003-local-v1');assert.equal(moving.npcs[0].motion.path_version,'city-masterplan-v003-plaza30-v1');
let active;
for(let n=0;n<240;n++){const state=(await event()).body;evidence.samples.push({elapsed_ms:Date.now()-started,phase:state.phase});if(state.phase==='ACTIVE'){active=state;break;}await pause(500);}
assert.ok(active,'Actual arrival within 120s test timeout (not exhibition requirement)');
evidence.arrival_observed_ms=Date.now()-started;
evidence.authoritative_travel_ms=Date.parse(active.event.started_at)-Date.parse(moving.npcs[0].epoch);
assert.equal(active.event.situation.code,'EXHIBITION_30');
const stopped=(await npc()).body;await pause(2100);const still=(await npc()).body;
assert.equal(stopped.npcs[0].motion.speed_mps,0);assert.deepEqual(stopped.npcs[0].motion.points,still.npcs[0].motion.points);
const route=JSON.parse(await readFile(new URL('../../docs/content/v003-local-route.json',import.meta.url),'utf8'));
evidence.stop_distance_to_interaction_m=Math.hypot(...stopped.npcs[0].motion.points[0].map((v,i)=>v-route.interaction.point[i]));
assert.ok(evidence.stop_distance_to_interaction_m<=route.interaction.radius_m+.002);
const body={session_id:sid,event_id:active.event.id,situation_id:active.event.situation.id,choice_id:active.event.situation.choices[0].id,request_key:randomUUID()};
const choice=await call('/api/choices',body);assert.equal(choice.status,201,JSON.stringify(choice));
const duplicate=await call('/api/choices',body);assert.equal(duplicate.status,200);assert.equal(duplicate.body.record_id,choice.body.record_id);assert.equal(duplicate.body.state_version,choice.body.state_version);
const result=(await event()).body;assert.equal(result.phase,'RESULT');assert.deepEqual(result.outcome.city,choice.body.city);
assert.ok(!/alignment|x_score|y_score/.test(JSON.stringify(result)),'Immediate result does not disclose alignment');
const resultWaitStarted=Date.now();await pause(2100);assert.equal((await npc()).body.npcs[0].motion.speed_mps,0);evidence.result_wait_observed_ms=Date.now()-resultWaitStarted;
assert.equal((await call(`/api/sessions/${sid}/event/confirm`,{event_id:active.event.id})).status,200);
assert.equal((await event()).body.phase,'WAITING');const resumed=(await npc()).body;assert.equal(resumed.npcs[0].motion.speed_mps,0);assert.ok(resumed.npcs[0].motion.revision>still.npcs[0].motion.revision);
assert.deepEqual(resumed.npcs[0].motion.points[0],stopped.npcs[0].motion.points[0],'Wait at the exact event stop');
await pause(2100);const resumedLater=(await npc()).body;
const posA=npcPosition(resumed.npcs[0],Date.parse(resumed.motion_time)),posB=npcPosition(resumedLater.npcs[0],Date.parse(resumedLater.motion_time));
evidence.resumed_server_motion_distance_m=Math.hypot(...posA.map((v,i)=>v-posB[i]));assert.equal(evidence.resumed_server_motion_distance_m,0);
assert.equal((await call(`/api/sessions/${sid}/event/confirm`,{event_id:active.event.id})).status,200);
const followUp=await call(`/api/sessions/${sid}/event/start`,{request_key:randomUUID()});
assert.equal(followUp.status,200,JSON.stringify(followUp));
assert.equal(followUp.body.phase,'GUIDING');
assert.equal(followUp.body.event,null);
assert.deepEqual((await npc()).body.npcs[0].motion.points[0], stopped.npcs[0].motion.points[0]);
let crossing=(await event()).body;
for(let n=0;n<60&&crossing.phase==='GUIDING';n++){
 await pause(500);
 crossing=(await event()).body;
}
assert.equal(crossing.phase,'ACTIVE');
assert.equal(crossing.event.situation.code,'EXHIBITION_02');
assert.equal(crossing.event.trigger_kind,'LOCATION');
const crossingSnapshot=(await npc()).body;
assert.ok(crossingSnapshot.npcs[0].motion.points[0][2]>58.95);
assert.equal(crossingSnapshot.crosswalk_signal.held_red,true);
Object.assign(evidence,{idle,moving,active,stopped,still,choice:choice.body,result,resumed,completed_at:new Date().toISOString()});
if(process.argv[2]){
 const local=JSON.parse(await readFile(process.argv[2],'utf8'));assert.equal(local.session_id,sid);
 const pool=new pg.Pool({connectionString:`postgresql://postgres@127.0.0.1:${local.pgPort}/simus_v003_local`});
 try{
  assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'simus_v003_local');
  const ledger=(await pool.query(`SELECT state_version::text,happiness_delta_applied::float8 AS happiness,safety_delta_applied::float8 AS safety,cleanliness_delta_applied::float8 AS cleanliness,(SELECT count(*)::int FROM simus.choice_records WHERE event_id=$2) AS event_records FROM simus.choice_records WHERE id=$1 AND session_id=$3`,[choice.body.record_id,active.event.id,sid])).rows[0];
  assert.equal(ledger.event_records,1);assert.equal(ledger.state_version,choice.body.state_version);
  assert.deepEqual({happiness:ledger.happiness,safety:ledger.safety,cleanliness:ledger.cleanliness},choice.body.city);evidence.ledger=ledger;

  // A second citizen discovers the plaza at normal speed without a start request.
  cookie=undefined;
  const participant=await call('/api/participants',{});
  assert.equal(participant.status,201);
  const pid=participant.body.participant_id;
  assert.equal((await call(`/api/sessions/${sid}/profile`,{nickname:'배회검증시민',department_id:'dept-23',mbti:'INFP',character_id:'npc_01',glasses_id:'none'})).status,201);
  const seen=new Set(), circuits=new Set();
  const answer=async ({event: found})=>{
    assert.equal(found.trigger_kind,'LOCATION');
    assert.equal(found.place_id,found.situation.code==='EXHIBITION_01'?'V003_PATROL_LITTER':found.situation.code);
    assert.ok(!seen.has(found.situation.code), 'answered encounters do not repeat');
    seen.add(found.situation.code);
    const {status,body:frozen}=await npc();
    assert.equal(status,200,JSON.stringify(frozen));
    assert.equal(frozen.npcs[0].motion.speed_mps,0);
    assert.equal((await call('/api/choices',{session_id:sid,event_id:found.id,situation_id:found.situation_id,choice_id:found.situation.choices[0].id,request_key:randomUUID()})).status,201);
    const confirmed=await call(`/api/sessions/${sid}/event/confirm`,{event_id:found.id});
    assert.equal(confirmed.status,200);
    const resumed=(await npc()).body.npcs[0];
    assert.equal(resumed.motion.speed_mps,route.speed_mps);
    const pose=npcPosition(resumed,Date.parse(confirmed.body.server_time));
    assert.ok(Math.hypot(...pose.map((v,i)=>v-frozen.npcs[0].motion.points[0][i]))<.12,
      'continuing after confirmation preserves the encounter pose');
  };
  let discovery=(await event()).body;
  assert.equal(discovery.phase,'WAITING');
  assert.equal((await npc()).body.litter_point,undefined,'no litter at the initial pollution level');
  for(let n=0;n<30&&discovery.phase==='WAITING';n++){
    await pause(500);
    discovery=(await event()).body;
  }
  assert.equal(discovery.phase,'ACTIVE');
  assert.equal(discovery.event.situation.code,'EXHIBITION_30');
  await answer(discovery);

  const setPollution=value=>pool.query(`UPDATE simus.region_states SET pollution=$2,
    updated_at=clock_timestamp() WHERE session_id=$1`,[sid,value]);
  await setPollution(9.99);
  assert.equal((await npc()).body.litter_point,undefined,'litter stays hidden below 10');
  assert.ok(!(await event()).body.test_situations.some(({code})=>code==='EXHIBITION_01'));
  await setPollution(10);
  const polluted=(await npc()).body;
  assert.deepEqual(polluted.litter_point,route.points[1],'litter uses the audited walking waypoint');
  assert.ok(polluted.npcs[0].motion.speed_mps>0,'pollution alone does not start the event');
  let litterEvent;
  for(let n=0;n<30&&!litterEvent;n++){
    await pause(250);
    const state=(await event()).body;
    if(state.phase==='ACTIVE') litterEvent=state;
  }
  assert.equal(litterEvent?.event.situation.code,'EXHIBITION_01');
  const litterStop=(await npc()).body.npcs[0].motion.points[0];
  assert.ok(Math.hypot(...litterStop.map((value,i)=>value-polluted.litter_point[i]))<=1.2);
  await answer(litterEvent);
  await setPollution(10);
  assert.deepEqual((await npc()).body.litter_point,route.points[1]);
  assert.equal((await event()).body.phase,'WAITING','a refreshed litter spawn does not repeat an answered event');
  await setPollution(9.99);
  assert.equal((await npc()).body.litter_point,undefined,'litter clears when pollution drops');
  evidence.litter={threshold:10,radius_m:1.2,point:polluted.litter_point,stop:litterStop};

  // Move the isolated clock forward, keeping the same points and entry cursor.
  // Fast-forward historical arrivals. The crossing needs a live red light,
  // and the bus stop uses the guided queue scene.
  const historical = code => !['EXHIBITION_02','EXHIBITION_04'].includes(code);
  for(let n=0;n<70&&([...seen].filter(historical).length<26||circuits.size<10);n++){
    const {body: snapshot}=await npc();
    const motion=snapshot.npcs[0].motion;
    circuits.add(motion.v003_roam_route);
    const seconds=motion.points.slice(1).reduce((total,point,i)=>
      total+Math.hypot(...point.map((v,axis)=>v-motion.points[i][axis])),0)/motion.speed_mps;
    await pool.query(`UPDATE simus.npc_event_states SET
      motion_epoch=motion_epoch-$3*interval '1 second',
      location_evaluated_at=location_evaluated_at-$3*interval '1 second'
      WHERE session_id=$1 AND participant_id=$2`,[sid,pid,seconds+1]);
    const state=(await event()).body;
    if(state.phase==='ACTIVE') await answer(state);
    else assert.equal(state.phase,'WAITING');
  }
  assert.deepEqual([...circuits].sort((a,b)=>a-b),Array.from({length:10},(_,i)=>i));
  assert.deepEqual([...seen].filter(historical).sort(),Array.from({length:30},(_,i)=>i+1).filter(i=>i!==12&&i!==26)
    .map(i=>`EXHIBITION_${String(i).padStart(2,'0')}`).filter(historical));
  evidence.roaming={circuits:circuits.size,location_events:[...seen].sort()};
 }finally{await pool.end();}
}
const out=process.env.V003_QA_EVIDENCE||'/tmp/simus-v003-api-evidence.json';await writeFile(out,JSON.stringify(evidence,null,2));
console.log('PASS v003 actual API: manual start, timed arrival, choice/result, confirm/resume and follow-up.',
  evidence.litter ? 'Pollution-gated litter and proximity trigger passed.' : '', 'Evidence:',out,'Arrival ms:',evidence.arrival_observed_ms);
