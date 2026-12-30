type Point = number[];
type Node = { point: Point; neighbors: Map<Node, number> };
type Segment = { from: Point; to: Point; cuts: Map<number, Node> };

export const walkingLegLength = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const pointKey = (point: Point) => point.map(value => Math.round(value * 1e6)).join(",");
const interpolate = (a: Point, b: Point, t: number) => a.map((value, axis) => value + t * (b[axis] - value));
const gridSize = 2;
const tolerance = .001;

function* cells(from: Point, to: Point) {
  for (let x = Math.floor(Math.min(from[0], to[0]) / gridSize); x <= Math.floor(Math.max(from[0], to[0]) / gridSize); x++) {
    for (let z = Math.floor(Math.min(from[2], to[2]) / gridSize); z <= Math.floor(Math.max(from[2], to[2]) / gridSize); z++) {
      yield `${x},${z}`;
    }
  }
}

function fractionOnSegment(point: Point, from: Point, to: Point, allowance = tolerance) {
  const delta = to.map((value, axis) => value - from[axis]);
  const fraction = Math.max(0, Math.min(1, delta.reduce((dot, value, axis) =>
    dot + (point[axis] - from[axis]) * value, 0) / delta.reduce((sum, value) => sum + value * value, 0)));
  return walkingLegLength(point, interpolate(from, to, fraction)) <= allowance ? fraction : undefined;
}

function connect(a: Node, b: Node) {
  if (a === b) return;
  const distance = walkingLegLength(a.point, b.point);
  a.neighbors.set(b, distance);
  b.neighbors.set(a, distance);
}

export function walkingNetwork(paths: Point[][]) {
  const nodes = new Map<string, Node>();
  const grid = new Map<string, Segment[]>();
  const segments = new Map<string, Segment>();
  const node = (point: Point) => {
    const key = pointKey(point);
    const existing = nodes.get(key);
    if (existing) return existing;
    const created: Node = { point, neighbors: new Map() };
    nodes.set(key, created);
    return created;
  };
  const cut = (segment: Segment, fraction: number) => {
    const existing = segment.cuts.get(fraction);
    if (existing) return existing;
    const joint = node(interpolate(segment.from, segment.to, fraction));
    segment.cuts.set(fraction, joint);
    return joint;
  };
  const join = (a: Segment, b: Segment) => {
    // Shared pavement may be sampled at different intervals on different routes.
    for (const fraction of [0, 1]) {
      const onB = fractionOnSegment(fraction === 0 ? a.from : a.to, b.from, b.to);
      if (onB !== undefined) connect(cut(a, fraction), cut(b, onB));
      const onA = fractionOnSegment(fraction === 0 ? b.from : b.to, a.from, a.to);
      if (onA !== undefined) connect(cut(b, fraction), cut(a, onA));
    }
    const [ax, , az] = a.to.map((value, axis) => value - a.from[axis]);
    const [bx, , bz] = b.to.map((value, axis) => value - b.from[axis]);
    const [dx, , dz] = b.from.map((value, axis) => value - a.from[axis]);
    const determinant = ax * bz - az * bx;
    if (Math.abs(determinant) < 1e-10) return;
    const t = (dx * bz - dz * bx) / determinant;
    const u = (dx * az - dz * ax) / determinant;
    if (t <= 0 || t >= 1 || u <= 0 || u >= 1) return;
    // A bridge or another floor can cross in plan without sharing a walkable junction.
    if (walkingLegLength(interpolate(a.from, a.to, t), interpolate(b.from, b.to, u)) <= tolerance)
      connect(cut(a, t), cut(b, u));
  };

  for (const points of paths) {
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1], to = points[i];
      const ends = [pointKey(from), pointKey(to)].sort();
      const key = ends.join("|");
      if (ends[0] === ends[1] || segments.has(key)) continue;
      const segment: Segment = { from, to, cuts: new Map([[0, node(from)], [1, node(to)]]) };
      const nearby = new Set<Segment>();
      for (const cell of cells(from, to)) {
        const bucket = grid.get(cell) ?? [];
        bucket.forEach(other => nearby.add(other));
        bucket.push(segment);
        grid.set(cell, bucket);
      }
      for (const other of nearby) join(segment, other);
      segments.set(key, segment);
    }
  }
  for (const segment of segments.values()) {
    segment.cuts = new Map([...segment.cuts].sort(([a], [b]) => a - b));
    let previous = segment.cuts.get(0)!;
    for (const joint of segment.cuts.values()) {
      connect(previous, joint);
      previous = joint;
    }
  }

  return (start: Point, end: Point): Point[] | undefined => {
    const target = nodes.get(pointKey(end));
    if (!target) return undefined;
    const costs = new Map<Node, number>();
    const previous = new Map<Node, Node>();
    const queue: { node: Node; cost: number; estimate: number }[] = [];
    const enqueue = (next: Node, cost: number, from?: Node) => {
      if (cost >= (costs.get(next) ?? Infinity)) return;
      costs.set(next, cost);
      if (from) previous.set(next, from);
      queue.push({ node: next, cost, estimate: cost + walkingLegLength(next.point, end) });
    };
    const origin = nodes.get(pointKey(start));
    if (origin) enqueue(origin, walkingLegLength(start, origin.point));
    for (const cell of cells(start, start)) {
      for (const segment of grid.get(cell) ?? []) {
        const fraction = fractionOnSegment(start, segment.from, segment.to);
        if (fraction === undefined) continue;
        let left = segment.cuts.get(0)!;
        for (const [t, right] of segment.cuts) {
          if (t >= fraction) {
            enqueue(left, walkingLegLength(start, left.point));
            enqueue(right, walkingLegLength(start, right.point));
            break;
          }
          left = right;
        }
      }
    }
    while (queue.length) {
      queue.sort((a, b) => b.estimate - a.estimate);
      const current = queue.pop()!;
      if (current.cost !== costs.get(current.node)) continue;
      if (current.node === target) {
        const points: Point[] = [end];
        for (let before = previous.get(target); before; before = previous.get(before)) points.push(before.point);
        if (pointKey(points.at(-1)!) === pointKey(start)) points[points.length - 1] = start;
        else points.push(start);
        // Remove redundant samples on the same line to fit the snapshot waypoint limit.
        return points.reverse().reduce<Point[]>((path, point) => {
          if (path.length > 1 && fractionOnSegment(path.at(-1)!, path.at(-2)!, point, .000002) !== undefined)
            path.pop();
          path.push(point);
          return path;
        }, []);
      }
      for (const [next, distance] of current.node.neighbors) enqueue(next, current.cost + distance, current.node);
    }
  };
}
