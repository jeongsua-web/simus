import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {npcPosition} from '../src/app/participate/lib/npc-motion.ts';

const source = await readFile(new URL('../src/lib/npc/participant-npcs.ts', import.meta.url), 'utf8');
const exports = {};
const modules = {
  '@/app/participate/lib/npc-motion': {npcPosition},
  './npc-graph-motion': {guidanceMotion: (_, m) => m, guidancePosition: () => [5, 0, 0],
    resumedNpc: (_, m) => ({epoch: new Date(0).toISOString(), motion: m}), projectedRevision: () => 1},
  './participant-npc-motion': {}, '../api': {}, './npc-events': {syncNpcEvents: async () => {}},
  '../routes/v003-event-routes': {eventTestsEnabled: () => true},
  '../city/city-builds': {V003_MAP_VERSION: 'city-masterplan-v003-local-v1'},
};
vm.runInNewContext(ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText,
  {exports, require: name => {assert.ok(name in modules, name); return modules[name];}, Date, Math});

const motion = {map_version: 'city-masterplan-v003-local-v1', path_version: 'test',
  points: [[0, 0, 0], [20, 0, 0]], speed_mps: 1, loop: true};
async function snapshot(started, now, code = 'EXHIBITION_16', guidance = true) {
  const state = {npc_id: 'own', started_at: started && new Date(started), guidance_point: [5, 0, 0],
    guidance_started_at: new Date(0), guidance_motion: guidance ? {event_code: code,
      encounter_epoch: new Date(0).toISOString(), encounter: motion} : null};
  let query = 0;
  return exports.readNpcs({query: async () => ++query === 1 ? {rowCount: 1, rows: [{
    map_version: motion.map_version, motion_time: new Date(now), npcs: [{npc_id: 'own',
      epoch: new Date(0).toISOString(), motion}]}]} : {rows: [state]}}, 'session', 'participant');
}

test('encounter moves during guidance, then stays at meeting position throughout ACTIVE/RESULT polling', async () => {
  const guiding = (await snapshot(null, 8000)).event_npcs[0];
  assert.equal(guiding.motion.speed_mps, 1);
  const active = (await snapshot(5000, 8000)).event_npcs[0];
  const result = (await snapshot(5000, 60000)).event_npcs[0];
  assert.equal(active.motion.speed_mps, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(active.motion.points)), [[5, 0, 0], [5, 0, 0]]);
  assert.deepEqual(active, result);
  assert.equal((await snapshot(null, 65000, 'EXHIBITION_16', false)).event_npcs, undefined);
});

test('two encounter actors retain their individual meeting positions and timing offsets', async () => {
  const actors = (await snapshot(5000, 30000, 'EXHIBITION_21')).event_npcs;
  assert.equal(actors.length, 2);
  assert.equal(actors[0].motion.speed_mps, 0);
  assert.equal(actors[1].motion.speed_mps, 0);
  assert.equal(actors[0].motion.points[0][0], 5);
  assert.equal(actors[1].motion.points[0][0], 7.3);
});
