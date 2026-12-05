import type { Fixture, Scene, Vec2 } from "./types";
import { defLookup, defMetrics, fixtureObb, localToWorld } from "./dsl";
import { PRESETS } from "./presets";
import { inflate, obbAabb, pointInObb, type OBB } from "./geometry";
import { entranceGeometry } from "./rooms";

export const CELL = 0.1;
export const BODY_RADIUS = 0.25;

export interface Grid {
  nx: number;
  nz: number;
  blocked: Uint8Array; // inflated (walkability for agent centres)
  solid: Uint8Array; // raw obstacle footprint (for clearance)
  clearance: Float32Array; // metres: 2 × distance to nearest solid cell / wall
  W: number;
  D: number;
}

export const idx = (g: Grid, i: number, k: number) => k * g.nx + i;
export const cellOf = (g: Grid, x: number, z: number): [number, number] => [
  Math.min(g.nx - 1, Math.max(0, Math.floor(x / CELL))),
  Math.min(g.nz - 1, Math.max(0, Math.floor(z / CELL))),
];
export const centerOf = (i: number, k: number): Vec2 => [(i + 0.5) * CELL, (k + 0.5) * CELL];

export function buildGrid(scene: Scene): Grid {
  const W = scene.room.width;
  const D = scene.room.depth;
  const nx = Math.round(W / CELL);
  const nz = Math.round(D / CELL);
  const blocked = new Uint8Array(nx * nz);
  const solid = new Uint8Array(nx * nz);
  const defs = defLookup(scene, PRESETS);
  const obbs: OBB[] = [];
  for (const f of scene.fixtures) {
    const def = defs.get(f.defId);
    if (def) obbs.push(fixtureObb(f, def));
  }
  const walls = scene.room.walls;
  for (const o of obbs) {
    const io = inflate(o, BODY_RADIUS);
    const bb = obbAabb(io);
    const [i0, k0] = cellOf({ nx, nz } as Grid, bb.minX, bb.minZ);
    const [i1, k1] = cellOf({ nx, nz } as Grid, bb.maxX, bb.maxZ);
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const [cx, cz] = centerOf(i, k);
        if (pointInObb(cx, cz, io)) blocked[k * nx + i] = 1;
        if (pointInObb(cx, cz, o)) solid[k * nx + i] = 1;
      }
  }
  // walls: agents keep their body radius from solid/glass walls
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const [cx, cz] = centerOf(i, k);
      if ((walls.left !== "open" && cx < BODY_RADIUS) || (walls.right !== "open" && cx > W - BODY_RADIUS) || (walls.back !== "open" && cz < BODY_RADIUS) || (walls.front !== "open" && cz > D - BODY_RADIUS))
        blocked[k * nx + i] = 1;
    }
  // re-open a corridor behind each entrance so spawn points are reachable
  for (const e of scene.room.entrances) {
    const g = entranceGeometry(scene.room, e);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const [cx, cz] = centerOf(i, k);
        const along = e.side === "front" || e.side === "back" ? cx : cz;
        const lo = Math.min(g.a[0], g.b[0], g.a[1], g.b[1]);
        void lo;
        const a0 = e.side === "front" || e.side === "back" ? Math.min(g.a[0], g.b[0]) : Math.min(g.a[1], g.b[1]);
        const a1 = e.side === "front" || e.side === "back" ? Math.max(g.a[0], g.b[0]) : Math.max(g.a[1], g.b[1]);
        const dist = e.side === "front" ? D - cz : e.side === "back" ? cz : e.side === "left" ? cx : W - cx;
        if (dist < BODY_RADIUS + 0.01 && along > a0 + BODY_RADIUS && along < a1 - BODY_RADIUS && !solidNear(solid, nx, nz, i, k)) blocked[k * nx + i] = 0;
      }
  }
  const clearance = distanceTransform(solid, nx, nz, walls, W, D);
  return { nx, nz, blocked, solid, clearance, W, D };
}

function solidNear(solid: Uint8Array, nx: number, nz: number, i: number, k: number) {
  const r = Math.ceil(BODY_RADIUS / CELL);
  for (let dk = -r; dk <= r; dk++)
    for (let di = -r; di <= r; di++) {
      const ii = i + di,
        kk = k + dk;
      if (ii >= 0 && kk >= 0 && ii < nx && kk < nz && solid[kk * nx + ii]) return true;
    }
  return false;
}

/** BFS (8-connected, Euclidean-ish via chamfer) distance to nearest solid cell or solid wall. */
function distanceTransform(solid: Uint8Array, nx: number, nz: number, walls: Scene["room"]["walls"], W: number, D: number) {
  const INF = 1e9;
  const dist = new Float32Array(nx * nz).fill(INF);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const [cx, cz] = centerOf(i, k);
      let d = solid[k * nx + i] ? 0 : INF;
      if (walls.left !== "open") d = Math.min(d, cx);
      if (walls.right !== "open") d = Math.min(d, W - cx);
      if (walls.back !== "open") d = Math.min(d, cz);
      if (walls.front !== "open") d = Math.min(d, D - cz);
      dist[k * nx + i] = d;
    }
  const a = CELL,
    b = CELL * Math.SQRT2;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const p = k * nx + i;
      if (i > 0) dist[p] = Math.min(dist[p], dist[p - 1] + a);
      if (k > 0) dist[p] = Math.min(dist[p], dist[p - nx] + a);
      if (i > 0 && k > 0) dist[p] = Math.min(dist[p], dist[p - nx - 1] + b);
      if (i < nx - 1 && k > 0) dist[p] = Math.min(dist[p], dist[p - nx + 1] + b);
    }
  for (let k = nz - 1; k >= 0; k--)
    for (let i = nx - 1; i >= 0; i--) {
      const p = k * nx + i;
      if (i < nx - 1) dist[p] = Math.min(dist[p], dist[p + 1] + a);
      if (k < nz - 1) dist[p] = Math.min(dist[p], dist[p + nx] + a);
      if (i < nx - 1 && k < nz - 1) dist[p] = Math.min(dist[p], dist[p + nx + 1] + b);
      if (i > 0 && k < nz - 1) dist[p] = Math.min(dist[p], dist[p + nx - 1] + b);
    }
  for (let p = 0; p < dist.length; p++) dist[p] = Math.min(dist[p], 20) * 2;
  return dist;
}

const free = (g: Grid, i: number, k: number) => i >= 0 && k >= 0 && i < g.nx && k < g.nz && !g.blocked[k * g.nx + i];

/** Nearest walkable cell to a point within maxR metres (BFS rings). */
export function nearestFree(g: Grid, x: number, z: number, maxR = 0.6): [number, number] | null {
  const [i0, k0] = cellOf(g, x, z);
  if (free(g, i0, k0)) return [i0, k0];
  const R = Math.ceil(maxR / CELL);
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let r = 1; r <= R; r++) {
    for (let dk = -r; dk <= r; dk++)
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dk)) !== r) continue;
        if (!free(g, i0 + di, k0 + dk)) continue;
        const d = di * di + dk * dk;
        if (d < bestD) {
          bestD = d;
          best = [i0 + di, k0 + dk];
        }
      }
    if (best) return best;
  }
  return null;
}

export interface Anchor {
  fixtureId: string;
  zone: Fixture["zone"];
  category: string;
  point: Vec2;
  cell: [number, number] | null;
}

/** Interaction point 0.4 m in front of each fixture (falls back to sides, then back). */
export function anchors(scene: Scene, g: Grid): Anchor[] {
  const defs = defLookup(scene, PRESETS);
  const out: Anchor[] = [];
  for (const f of scene.fixtures) {
    const def = defs.get(f.defId);
    if (!def) continue;
    const m = defMetrics(def);
    const tries: Vec2[] = [
      [0, m.d / 2 + 0.4],
      [m.w / 2 + 0.4, 0],
      [-(m.w / 2 + 0.4), 0],
      [0, -(m.d / 2 + 0.4)],
    ];
    let cell: [number, number] | null = null;
    let point: Vec2 = localToWorld(f, 0, m.d / 2 + 0.4);
    for (const [lx, lz] of def.wallMounted ? tries.slice(0, 1) : tries) {
      const w = localToWorld(f, lx, lz);
      const c = nearestFree(g, w[0], w[1], 0.45);
      if (c) {
        cell = c;
        point = w;
        break;
      }
    }
    out.push({ fixtureId: f.id, zone: f.zone, category: def.category, point, cell });
  }
  return out;
}

export function spawnPoints(scene: Scene, g: Grid): { side: string; cell: [number, number] | null; point: Vec2 }[] {
  return scene.room.entrances.map((e) => {
    const eg = entranceGeometry(scene.room, e);
    const p: Vec2 = [eg.center[0] + eg.inward[0] * 0.35, eg.center[1] + eg.inward[1] * 0.35];
    return { side: e.side, point: p, cell: nearestFree(g, p[0], p[1], 0.8) };
  });
}

/** A* on the 8-connected grid with octile heuristic and no corner cutting. Returns cell path or null. */
export function astar(g: Grid, from: [number, number], to: [number, number]): [number, number][] | null {
  const N = g.nx * g.nz;
  const start = idx(g, from[0], from[1]);
  const goal = idx(g, to[0], to[1]);
  if (g.blocked[start] || g.blocked[goal]) return null;
  const gs = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const heap: number[] = [];
  const fsc = new Float32Array(N).fill(Infinity);
  const h = (p: number) => {
    const dx = Math.abs((p % g.nx) - to[0]);
    const dz = Math.abs(Math.floor(p / g.nx) - to[1]);
    return (Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)) * CELL;
  };
  const push = (p: number) => {
    heap.push(p);
    let c = heap.length - 1;
    while (c > 0) {
      const par = (c - 1) >> 1;
      if (fsc[heap[par]] <= fsc[heap[c]]) break;
      [heap[par], heap[c]] = [heap[c], heap[par]];
      c = par;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = 2 * c + 1,
          r = l + 1;
        let m = c;
        if (l < heap.length && fsc[heap[l]] < fsc[heap[m]]) m = l;
        if (r < heap.length && fsc[heap[r]] < fsc[heap[m]]) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]];
        c = m;
      }
    }
    return top;
  };
  gs[start] = 0;
  fsc[start] = h(start);
  push(start);
  const D8 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  while (heap.length) {
    const p = pop();
    if (p === goal) break;
    if (closed[p]) continue;
    closed[p] = 1;
    const pi = p % g.nx;
    const pk = Math.floor(p / g.nx);
    for (const [di, dk] of D8) {
      const ni = pi + di,
        nk = pk + dk;
      if (!free(g, ni, nk)) continue;
      if (di && dk && (!free(g, pi + di, pk) || !free(g, pi, pk + dk))) continue; // no corner cutting
      const q = nk * g.nx + ni;
      const cost = gs[p] + (di && dk ? Math.SQRT2 : 1) * CELL;
      if (cost < gs[q]) {
        gs[q] = cost;
        came[q] = p;
        fsc[q] = cost + h(q);
        push(q);
      }
    }
  }
  if (start !== goal && came[goal] === -1) return null;
  const path: [number, number][] = [];
  for (let p = goal; p !== -1; p = came[p]) {
    path.push([p % g.nx, Math.floor(p / g.nx)]);
    if (p === start) break;
  }
  return path.reverse();
}

/** Line-of-sight check across walkable cells (supercover-ish sampling). */
export function los(g: Grid, a: Vec2, b: Vec2): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const steps = Math.max(1, Math.ceil(len / (CELL * 0.5)));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const [i, k] = cellOf(g, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
    if (g.blocked[k * g.nx + i]) return false;
  }
  return true;
}

/** Convert a cell path into a smoothed world polyline (string pulling). */
export function smooth(g: Grid, cells: [number, number][]): Vec2[] {
  const pts = cells.map(([i, k]) => centerOf(i, k));
  if (pts.length <= 2) return pts;
  const out: Vec2[] = [pts[0]];
  let anchor = 0;
  for (let j = 2; j < pts.length; j++) {
    if (!los(g, pts[anchor], pts[j])) {
      out.push(pts[j - 1]);
      anchor = j - 1;
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export const polyLength = (pts: Vec2[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
