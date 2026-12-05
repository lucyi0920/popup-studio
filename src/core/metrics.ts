import type { Scene, Vec2 } from "./types";
import type { SimResult } from "./sim";
import { geometricIssues } from "./validate";
import { cellOf } from "./nav";
import { round } from "./geometry";

export const HEAT_CELL = 0.25;

export interface Hotspot {
  center: Vec2;
  personSeconds: number;
  peak: number;
  nearbyFixtureIds: string[];
}

export interface Metrics {
  peakCongestion: number; // max visitors in any 1×1 m window at one moment
  avgRouteLength: number; // m
  avgVisitTime: number; // s
  reachability: number; // 0..1
  minClearance: number; // m along routes
  collisions: number;
  visitorsServed: number;
  hotspots: Hotspot[];
  heat: { nx: number; nz: number; values: Float32Array; max: number };
}

export function computeMetrics(scene: Scene, sim: SimResult): Metrics {
  const W = scene.room.width;
  const D = scene.room.depth;
  const hx = Math.ceil(W / HEAT_CELL);
  const hz = Math.ceil(D / HEAT_CELL);
  const heat = new Float32Array(hx * hz);
  const win = Math.round(1 / HEAT_CELL); // 4 cells = 1 m
  const wx = Math.max(1, hx - win + 1);
  const wz = Math.max(1, hz - win + 1);
  const winSeconds = new Float32Array(wx * wz);
  const winPeak = new Float32Array(wx * wz);
  let peak = 0;
  const dtFrame = sim.config.frameEvery;
  const n = sim.frames[0] ? sim.frames[0].pos.length / 4 : 0;
  const counts = new Float32Array(hx * hz);

  for (const fr of sim.frames) {
    counts.fill(0);
    for (let i = 0; i < n; i++) {
      if (!fr.pos[i * 4 + 3]) continue;
      const ci = Math.min(hx - 1, Math.max(0, Math.floor(fr.pos[i * 4] / HEAT_CELL)));
      const ck = Math.min(hz - 1, Math.max(0, Math.floor(fr.pos[i * 4 + 1] / HEAT_CELL)));
      counts[ck * hx + ci] += 1;
      heat[ck * hx + ci] += dtFrame;
    }
    for (let k = 0; k < wz; k++)
      for (let i = 0; i < wx; i++) {
        let c = 0;
        for (let dk = 0; dk < win && k + dk < hz; dk++) for (let di = 0; di < win && i + di < hx; di++) c += counts[(k + dk) * hx + i + di];
        if (c) {
          winSeconds[k * wx + i] += c * dtFrame;
          if (c > winPeak[k * wx + i]) winPeak[k * wx + i] = c;
          if (c > peak) peak = c;
        }
      }
  }

  // top-3 non-overlapping hotspot windows by person-seconds
  const order = [...winSeconds.keys()].sort((a, b) => winSeconds[b] - winSeconds[a]);
  const hotspots: Hotspot[] = [];
  const centers: Vec2[] = [];
  for (const w of order) {
    if (hotspots.length >= 3 || winSeconds[w] <= 0) break;
    const i = w % wx;
    const k = Math.floor(w / wx);
    const c: Vec2 = [round((i + win / 2) * HEAT_CELL), round((k + win / 2) * HEAT_CELL)];
    if (centers.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < 1)) continue;
    centers.push(c);
    const near = scene.fixtures
      .map((f) => ({ id: f.id, d: Math.hypot(f.position[0] - c[0], f.position[1] - c[1]) }))
      .filter((x) => x.d < 1.4)
      .sort((a, b) => a.d - b.d)
      .map((x) => x.id);
    hotspots.push({ center: c, personSeconds: round(winSeconds[w], 1), peak: winPeak[w], nearbyFixtureIds: near });
  }

  // clearance along routes
  let minClear = Infinity;
  for (const leg of sim.legs) {
    for (let s = 1; s < leg.pts.length; s++) {
      const a = leg.pts[s - 1];
      const b = leg.pts[s];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(len / 0.1));
      for (let j = 0; j <= steps; j++) {
        const x = a[0] + ((b[0] - a[0]) * j) / steps;
        const z = a[1] + ((b[1] - a[1]) * j) / steps;
        const [ci, ck] = cellOf(sim.grid, x, z);
        const v = aisleWidth(sim.grid, ci, ck);
        if (v < minClear) minClear = v;
      }
    }
  }
  // ignore the doorway itself (clearance is limited by the door width, not the layout)
  const served = sim.visitors.filter((v) => v.exit !== null);
  const reachable = sim.anchors.filter((a) => a.cell && !sim.unreachable.includes(a.fixtureId)).length;
  let max = 0;
  for (const v of heat) if (v > max) max = v;
  return {
    peakCongestion: peak,
    avgRouteLength: round(served.length ? served.reduce((s, v) => s + v.routeLength, 0) / served.length : 0, 1),
    avgVisitTime: round(served.length ? served.reduce((s, v) => s + (v.exit! - v.enter), 0) / served.length : 0, 0),
    reachability: round(sim.anchors.length ? reachable / sim.anchors.length : 0, 2),
    minClearance: round(Number.isFinite(minClear) ? minClear : 0, 2),
    collisions: geometricIssues(scene).filter((i) => i.code === "OVERLAP").length,
    visitorsServed: served.length,
    hotspots,
    heat: { nx: hx, nz: hz, values: heat, max },
  };
}

/** Aisle width at a route point: the widest clearance within 0.45 m (i.e. the corridor's medial value), capped at 3 m. */
const aisleCache = new WeakMap<object, Map<number, number>>();
function aisleWidth(g: SimResult["grid"], i: number, k: number) {
  let cache = aisleCache.get(g);
  if (!cache) aisleCache.set(g, (cache = new Map()));
  const key = k * g.nx + i;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const r = 4;
  let best = 0;
  for (let dk = -r; dk <= r; dk++)
    for (let di = -r; di <= r; di++) {
      if (di * di + dk * dk > r * r) continue;
      const ii = i + di,
        kk = k + dk;
      if (ii < 0 || kk < 0 || ii >= g.nx || kk >= g.nz) continue;
      const v = g.clearance[kk * g.nx + ii];
      if (v > best) best = v;
    }
  const out = Math.min(3, best);
  cache.set(key, out);
  return out;
}

export function metricsSummary(m: Metrics) {
  return {
    peakCongestion: m.peakCongestion,
    avgRouteLength: m.avgRouteLength,
    avgVisitTime: m.avgVisitTime,
    reachability: m.reachability,
    minClearance: m.minClearance,
    collisions: m.collisions,
    visitorsServed: m.visitorsServed,
    hotspots: m.hotspots,
  };
}
