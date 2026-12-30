import assert from 'node:assert/strict';
import test from 'node:test';
import { walkingNetwork, walkingLegLength } from '../src/lib/routes/v003-walking-network.ts';
import events from '../src/lib/routes/data/v003-event-routes.json' with { type: 'json' };
import plaza from '../src/lib/routes/data/v003-local-route.json' with { type: 'json' };

test('joins differently sampled paths from the current position without retracing the plaza leg', () => {
  const start = [7.25, 0, 0];
  const target = [5, 0, 3];
  const shortest = walkingNetwork([
    [[0, 0, 0], [6, 0, 0], [8, 0, 0]],
    [[0, 0, 0], [5, 0, 0], target],
  ]);
  assert.deepEqual(shortest(start, target), [start, [5, 0, 0], target]);
});

test('routes through a shared crossing and preserves separation between floors', () => {
  const start = [0, 0, 0];
  const target = [1, 0, 2];
  const shortest = walkingNetwork([
    [start, [2, 0, 0]],
    [[1, 0, -2], target],
    [[1, 3, -2], [1, 3, 2]],
  ]);
  assert.deepEqual(shortest(start, target), [start, [1, 0, 0], target]);
  assert.equal(shortest(start, [1, 3, 2]), undefined);
});

test('audited v003 child-to-park route avoids the plaza and saves more than 250 metres', () => {
  const child = events.routes.EXHIBITION_05.points;
  const park = events.routes.EXHIBITION_06.points;
  const distance = points => points.slice(1).reduce((sum, point, i) => sum + walkingLegLength(points[i], point), 0);
  const shortest = walkingNetwork([plaza.points, ...Object.values(events.routes).map(route => route.points)]);
  const route = shortest(child.at(-1), park.at(-1));
  assert.notEqual(route, undefined);
  assert.deepEqual(route[0], child.at(-1));
  assert.deepEqual(route.at(-1), park.at(-1));
  assert.ok(route.every(point => walkingLegLength(point, plaza.points[0]) > 1));
  assert.ok(distance(child) + distance(park) - distance(route) > 250);
});
