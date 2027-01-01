import type { Topic } from "./store";
export const palette = [
  "#ff584f",
  "#96adff",
  "#ffb879",
  "#69d4b8",
  "#c6a2ff",
  "#ee92ac",
  "#75c8ef",
];
export const tone = (t: Topic) => t.color || palette[t.tint ?? 0];
export const L = 142;
export type Pt = { x: number; y: number };
export type Particle = Pt & {
  id: string;
  degree: number;

  vx: number;
  vy: number;
  home: Pt;
  color: string;
};
export type Edge = { a: Particle; b: Particle; rest: number; both:boolean };
export type World = {
  points: Particle[];
  byId: Map<string, Particle>;
  edges: Edge[];
  neighbors: Map<string, Set<string>>;
};
export const size = (n: number) =>
  Math.min(52, 18+ 9*Math.log1p(n) + 2.2*Math.min(n,6));
export function build(topics: Topic[]): World {
  const points = topics.map((t) => ({
    x: t.x,
    y: t.y,
    id: t.id,
    degree: 0,

    vx: 0,
    vy: 0,
    home: { x: t.x, y: t.y },
    color: tone(t),
  }));
  const byId = new Map(points.map((n) => [n.id, n])),
    neighbors = new Map(points.map((n) => [n.id, new Set<string>()]));
  const edges: Edge[] = [];const outgoing=new Map(topics.map(t=>[t.id,new Set(t.links)]))
  for (const t of topics)
    for (const l of t.links) {
      const a = byId.get(t.id)!,
        b = byId.get(l);
      if (!b || neighbors.get(t.id)!.has(l)) continue;
      neighbors.get(l)!.add(t.id);
      neighbors.get(t.id)!.add(l);
      a.degree++;
      b.degree++;
      edges.push({ a, b, rest: L, both:!!outgoing.get(b.id)?.has(a.id) });
    }
  points.sort((a, b) => b.degree - a.degree);
  return { points, byId, edges, neighbors };
}
// Lay out a spanning forest. Extra relations are springs, never extra copies of a node.
function grow(w: World) {
  const rad = Math.PI / 180;
  const visited = new Set<string>();
  const cells = new Map<string, Particle[]>();
  function place(p: Particle, x: number, y: number) {
    p.x = x;
    p.y = y;
    p.home = { x, y };
    const k = Math.floor(x / L) + "," + Math.floor(y / L);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push(p);
  }
  function crowd(x: number, y: number, parent?: Particle) {
    let score = 0;
    const a = Math.floor(x / L),
      b = Math.floor(y / L);
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++) {
        const bin = cells.get(i + "," + j);
        if (bin)
          for (const p of bin)
            if (p !== parent)
              score += Math.max(0, 1 - Math.hypot(p.x - x, p.y - y) / L) ** 2;
      }
    return score;
  }
  let spiral = 0;
  for (const root of w.points) {
    if (visited.has(root.id)) continue;
    let x = 0,
      y = 0;
    while (crowd(x, y) > 0.001) {
      const theta = 2.39996 * ++spiral,
        r = L * 0.81 * Math.sqrt(spiral);
      x = r * Math.cos(theta);
      y = r * Math.sin(theta);
    }
    place(root, x, y);
    visited.add(root.id);
    const q = [{ node: root, dir: 0, depth: 0 }];
    for (const { node, dir, depth } of q) {
      const kids = [...w.neighbors.get(node.id)!].filter(
        (k) => !visited.has(k),
      );
      const n = kids.length;
      for (const [j, id] of kids.entries()) {
        const child = w.byId.get(id)!;
        const wave = variation(id + "_" + node.id);
        // Seeds favour a wide canopy. Successive forks follow their incoming tangent.
        let angle: number;
        if (depth === 0) {
          const main = [-158, 13, -53, 120, 67, -108, 171];
          angle = main[j] ?? 0;
        } else if (n === 1) {
          const tilt =
            depth === 1
              ? Math.cos(dir * rad) < 0
                ? -24
                : -28
              : depth < 6
                ? 21 * Math.sin(depth * 1.41 + wave * 0.6)
                : Math.max(3, 75 / Math.sqrt(depth + 1)) + wave * 1.25;
          angle = dir + tilt;
        } else {
          const step = Math.min(n === 2 ? 58 : 45, 244 / (n - 1));
          angle = dir + (j - (n - 1) / 2) * step + variation(node.id) * 8;
        }
        angle += wave * (depth > 5 && n === 1 ? 0 : n > 7 ? 1 : 5);
        const fan = n > 7;
        const curling = n === 1 && depth > 5;
        const distance = fan ? L * Math.max(1, 0.51 * Math.sqrt(j + 3)) : L;
        if (fan) angle = (depth ? dir : 0) + 19 + j * 137.508 + wave * 1.35;
        let best = Infinity,
          chosen = angle;
        for (const shift of fan
          ? [0, 5, -5]
          : [0, 7, -7, 15, -15, 25, -25, 38, -38, 55, -55]) {
          const a = angle + shift,
            t = a * rad;
          const cost =
            crowd(
              node.x + distance * Math.cos(t),
              node.y + distance * Math.sin(t),
              node,
            ) *
              60 +
            (shift / 24) ** 2 +
            (curling
              ? 0
              : Math.max(0, 1 - Math.abs(Math.sin(t * 2)) * 4) * 0.35);
          if (cost < best) {
            best = cost;
            chosen = a;
          }
          if (best === 0) break;
        }
        place(
          child,
          node.x + distance * Math.cos(chosen * rad),
          node.y + distance * Math.sin(chosen * rad),
        );
        q.push({ node: child, dir: chosen, depth: depth + 1 });
        visited.add(id);
      }
    }
  }
}
function variation(key: string) {
  let h = 17;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) % 65521;
  return Math.sin(h * 2.39996);
}
export function equilibrium(topics: Topic[]) {
  const w = build(topics);
  // Keep the original root while it remains one of the main hubs.
  const first = w.byId.get(topics[0]?.id);
  if (first && first.degree >= Math.max(2, w.points[0].degree * 0.67)) {
    w.points.splice(w.points.indexOf(first), 1);
    w.points.unshift(first);
  }
  grow(w);
  for (const e of w.edges)
    if (Math.max(e.a.degree, e.b.degree) > 7) {
      const dist = Math.hypot(e.a.x - e.b.x, e.a.y - e.b.y);
      e.rest = Math.min(
        Math.max(L, dist),
        L * Math.sqrt(Math.max(e.a.degree, e.b.degree)) * 0.64,
      );
    }
  const hub = w.points[0];
  if (!hub) return w;
  const cells = new Map<string, Particle[]>();
  for (let n = 0; n < (topics.length > 500 ? 55 : 110); n++) {
    for (const a of w.points) {
      const gravity = a === hub ? 0.36 : 0.024;
      a.vx = (a.home.x - a.x) * gravity;
      a.vy = (a.home.y - a.y) * gravity;
    }
    for (const { a, b, rest } of w.edges) {
      let dx = b.x - a.x,
        dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const pull = (1 - rest / d) * 0.73;
      const fx = dx * pull,
        fy = dy * pull;
      a.vx += fx / a.degree;
      a.vy += fy / a.degree;
      b.vx -= fx / b.degree;
      b.vy -= fy / b.degree;
    }
    cells.clear();
    for (let j = 0; j < w.points.length; j++) {
      const a = w.points[j],
        x = Math.floor(a.x / L),
        y = Math.floor(a.y / L);
      for (let i = x - 1; i <= x + 1; i++)
        for (let k = y - 1; k <= y + 1; k++) {
          const bucket = cells.get(i + "," + k);
          if (!bucket) continue;
          for (const b of bucket) {
            let dx = b.x - a.x,
              dy = b.y - a.y;
            if (!dx && !dy) {
              dx = Math.cos(j * 2.4);
              dy = Math.sin(j * 2.4);
            }
            const d = Math.hypot(dx, dy),
              min = Math.min(
                L - 3,
                96 + (size(a.degree) + size(b.degree)) * 0.43,
              );
            if (d >= min) continue;
            const f = ((min - d) * 0.27) / d;
            a.vx -= dx * f;
            a.vy -= dy * f;
            b.vx += dx * f;
            b.vy += dy * f;
          }
        }
      const key = x + "," + y;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(a);
    }
    let max = 0;
    for (const p of w.points) {
      const speed = Math.hypot(p.vx, p.vy),
        d = Math.max(1, speed / 120);
      max = Math.max(max, speed);
      p.x += p.vx / d;
      p.y += p.vy / d;
    }
    if (max < (topics.length < 80 ? 0.0001 : 0.025)) break;
  }
  // Reserve hit areas and space for labels in dense trees, even when
  // a complete set of equal-length links cannot be embedded in the plane.
  for (let round = 0; round < 24; round++) {
    cells.clear();
    let overlap = 0;
    for (const a of w.points) {
      const x = Math.floor(a.x / L),
        y = Math.floor(a.y / L);
      for (let i = x - 1; i <= x + 1; i++)
        for (let j = y - 1; j <= y + 1; j++) {
          const bucket = cells.get(i + "," + j);
          if (!bucket) continue;
          for (const b of bucket) {
            const dx = a.x - b.x,
              dy = a.y - b.y,
              d = Math.hypot(dx, dy) || 0.01;
            const gap = Math.max(
              82,
              size(a.degree) * 0.63 +
                size(b.degree) * 0.63 +
                23,
            );
            if (d >= gap) continue;
            overlap = Math.max(overlap, gap - d);
            const share = a === hub ? 0 : b === hub ? 1 : 0.5,
              offset = (gap - d) / d;
            a.x += dx * offset * share;
            a.y += dy * offset * share;
            b.x -= dx * offset * (1 - share);
            b.y -= dy * offset * (1 - share);
          }
        }
      const key = x + "," + y;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(a);
    }
    if (overlap < 0.5) break;
  }
  for (const p of w.points) {
    p.home = { x: p.x, y: p.y };
    p.vx = p.vy = 0;
  }
  return w;
}
export function tick(w: World, pin?: Particle) {
  for (const { a, b } of w.edges) {
    const rest = Math.hypot(a.home.x - b.home.x, a.home.y - b.home.y);

    const x = b.x - a.x,
      y = b.y - a.y,
      d = Math.hypot(x, y) || 1,
      stretch = (1 - rest / d) * 0.155;
    a.vx += (stretch * x) / a.degree;
    a.vy += (stretch * y) / a.degree;
    b.vx -= (stretch * x) / b.degree;
    b.vy -= (stretch * y) / b.degree;
  }
  let speed = 0;
  for (const n of w.points) {
    if (n === pin) {
      n.vx = n.vy = 0;
      continue;
    }
    const k = 0.061 + Math.min(0.066, n.degree * 0.011);
    n.vx = 0.67 * (n.vx + (n.home.x - n.x) * k);
    n.vy = 0.67 * (n.vy + (n.home.y - n.y) * k);
    const v = Math.hypot(n.vx, n.vy),
      cap = Math.max(1, v / 44);
    n.x += n.vx / cap;
    n.y += n.vy / cap;
    speed = Math.max(speed, v);
  }
  return speed;
}
export function reach(x: number, y: number, s: number) {
 return s*.5/(Math.max(Math.abs(x),Math.abs(y))||1)+3
}
