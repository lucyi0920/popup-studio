import type { Scene, Vec2 } from "./types";
import { anchors, astar, buildGrid, polyLength, smooth, spawnPoints, type Anchor, type Grid } from "./nav";
import { rng } from "./rng";
import { DEFAULT_VISITORS, mainEntrance } from "./rooms";

export interface SimConfig {
  visitors: number;
  arrivalEvery: number; // s
  seed: number;
  dt: number;
  maxTime: number;
  frameEvery: number;
}
export const DEFAULT_SIM: SimConfig = { visitors: 20, arrivalEvery: 1.5, seed: 42, dt: 0.1, maxTime: 300, frameEvery: 0.2 };

export type Archetype = "browser" | "experiencer" | "buyer";
export const ARCHETYPE_CODE: Record<Archetype, number> = { browser: 0, experiencer: 1, buyer: 2 };

export interface VisitorTrace {
  id: number;
  archetype: Archetype;
  enter: number;
  exit: number | null;
  routeLength: number;
  goals: string[];
  stuck: boolean;
}

export interface Leg {
  key: string;
  pts: Vec2[];
  uses: number;
}

export interface SimResult {
  grid: Grid;
  anchors: Anchor[];
  frames: { t: number; pos: Float32Array }[]; // pos: [x, z, archetype(0/1), active(0/1)] per visitor
  visitors: VisitorTrace[];
  legs: Leg[];
  duration: number;
  unreachable: string[];
  config: SimConfig;
}

interface Agent {
  id: number;
  archetype: Archetype;
  enter: number;
  plan: { target: string; dwell: number }[];
  path: Vec2[];
  seg: number;
  pos: Vec2;
  state: "waiting" | "walking" | "dwelling" | "done";
  dwellLeft: number;
  routeLength: number;
  exit: number | null;
  speed: number;
  stuck: boolean;
  goals: string[];
}

export function simulate(scene: Scene, cfg: SimConfig = DEFAULT_SIM): SimResult {
  const g = buildGrid(scene);
  const anc = anchors(scene, g);
  const ancById = new Map(anc.map((a) => [a.fixtureId, a]));
  const main = mainEntrance(scene.room);
  const spawns = spawnPoints(scene, g).filter((s) => s.cell && s.side === main?.side);
  const R = rng(cfg.seed);
  const unreachable: string[] = [];
  const legCache = new Map<string, Vec2[] | null>();
  const legUses = new Map<string, number>();

  const cellKey = (c: [number, number]) => `${c[0]},${c[1]}`;
  const route = (from: [number, number], to: [number, number]): Vec2[] | null => {
    const key = `${cellKey(from)}>${cellKey(to)}`;
    if (!legCache.has(key)) {
      const p = astar(g, from, to);
      legCache.set(key, p ? smooth(g, p) : null);
    }
    const r = legCache.get(key)!;
    if (r) legUses.set(key, (legUses.get(key) ?? 0) + 1);
    return r;
  };

  const reachableFromSpawn = (a: Anchor) => !!a.cell && spawns.some((sp) => astarCached(sp.cell!, a.cell!));
  const reachCache = new Map<string, boolean>();
  function astarCached(from: [number, number], to: [number, number]) {
    const key = `${cellKey(from)}>${cellKey(to)}`;
    if (!reachCache.has(key)) reachCache.set(key, !!astar(g, from, to));
    return reachCache.get(key)!;
  }
  for (const a of anc) if (!reachableFromSpawn(a)) unreachable.push(a.fixtureId);

  const usable = anc.filter((a) => a.cell && !unreachable.includes(a.fixtureId));
  const displays = usable.filter((a) => ["display", "shelf", "photo", "decor"].includes(a.category) || a.zone === "product-wall" || a.zone === "photo-spot");
  const scent = usable.find((a) => a.zone === "scent-bar");
  const hero = usable.find((a) => a.zone === "hero");
  const checkout = usable.find((a) => a.zone === "checkout");

  const profile = scene.visitors ?? DEFAULT_VISITORS;
  const nVisitors = Math.max(5, Math.min(40, Math.round(profile.visitors)));
  const total = profile.mix.browser + profile.mix.experiencer + profile.mix.buyer || 1;
  const pBrowser = profile.mix.browser / total;
  const pExperiencer = profile.mix.experiencer / total;
  const k = Math.max(0.5, Math.min(1.8, profile.dwellScale));
  const photo = usable.find((a) => a.zone === "photo-spot");
  const fixtureIds = new Set(scene.fixtures.map((f) => f.id));
  const journey = (scene.journey ?? []).filter((j) => fixtureIds.has(j.fixtureId));
  const others = displays.filter((d) => d !== scent && d !== hero && d !== checkout && d !== photo);
  const agents: Agent[] = [];
  for (let i = 0; i < nVisitors; i++) {
    const u = R.next();
    const archetype: Archetype = u < pBrowser ? "browser" : u < pBrowser + pExperiencer ? "experiencer" : "buyer";
    const plan: { target: string; dwell: number }[] = [];
    const add = (a: Anchor | undefined, lo: number, hi: number) => a && plan.push({ target: a.fixtureId, dwell: R.range(lo, hi) * k });
    if (archetype === "browser") {
      // glance at one or two things, then leave
      if (hero && R.next() < 0.6) add(hero, 2, 4);
      for (const a of R.shuffle(others).slice(0, 1 + Math.floor(R.next() * 2))) add(a, 2, 4);
      if (!plan.length) add(hero ?? others[0], 2, 4);
    } else if (archetype === "experiencer" && journey.length) {
      // follow the designed journey in order; optional steps are taken by most, not all
      for (const step of journey) {
        if (step.optional && R.next() > 0.7) continue;
        const a = usable.find((x) => x.fixtureId === step.fixtureId);
        if (a) plan.push({ target: a.fixtureId, dwell: step.dwellSeconds * R.range(0.8, 1.2) * k });
      }
      if (!plan.length) add(hero ?? others[0], 4, 7);
    } else if (archetype === "experiencer") {
      // the full brand experience: hero, testing, a display, the photo moment
      add(hero, 4, 7);
      const mid = R.shuffle([scent, ...R.shuffle(others).slice(0, 1)].filter(Boolean) as Anchor[]);
      for (const a of mid) add(a, a === scent ? 5 : 4, a === scent ? 9 : 7);
      add(photo, 6, 10);
    } else {
      // buyer: hero, maybe test, then pay
      add(hero, 3, 5);
      if (scent && R.next() < 0.4) add(scent, 3, 6);
      else if (others.length && R.next() < 0.5) add(R.pick(others), 2, 4);
      add(checkout, 4, 6);
    }
    const sp = spawns.length ? spawns[Math.floor(R.next() * spawns.length)] : null;
    agents.push({
      id: i,
      archetype,
      enter: i * cfg.arrivalEvery,
      plan: [...plan, { target: "__exit", dwell: 0 }],
      path: [],
      seg: 0,
      pos: sp ? sp.point : [0, 0],
      state: "waiting",
      dwellLeft: 0,
      routeLength: 0,
      exit: null,
      speed: 1 + R.range(-0.15, 0.15),
      stuck: !sp,
      goals: plan.map((p) => p.target),
    });
  }

  const spawnCell = (a: Agent) => spawns.reduce((best, s) => (Math.hypot(s.point[0] - a.pos[0], s.point[1] - a.pos[1]) < Math.hypot(best.point[0] - a.pos[0], best.point[1] - a.pos[1]) ? s : best), spawns[0]);

  const nextLeg = (a: Agent): boolean => {
    while (a.plan.length) {
      const step = a.plan[0];
      const fromCell = nearestCell(a.pos);
      let toCell: [number, number] | null = null;
      if (step.target === "__exit") toCell = spawns.length ? spawnCell(a).cell : null;
      else toCell = ancById.get(step.target)?.cell ?? null;
      if (!fromCell || !toCell) {
        a.plan.shift();
        continue;
      }
      const p = route(fromCell, toCell);
      if (!p) {
        a.plan.shift();
        continue;
      }
      a.path = [a.pos, ...p.slice(1)];
      a.seg = 0;
      a.state = "walking";
      return true;
    }
    return false;
  };
  const nearestCell = (p: Vec2): [number, number] | null => {
    const i = Math.min(g.nx - 1, Math.max(0, Math.floor(p[0] / 0.1)));
    const k = Math.min(g.nz - 1, Math.max(0, Math.floor(p[1] / 0.1)));
    if (!g.blocked[k * g.nx + i]) return [i, k];
    for (let r = 1; r < 8; r++)
      for (let dk = -r; dk <= r; dk++)
        for (let di = -r; di <= r; di++) {
          const ii = i + di,
            kk = k + dk;
          if (ii >= 0 && kk >= 0 && ii < g.nx && kk < g.nz && !g.blocked[kk * g.nx + ii]) return [ii, kk];
        }
    return null;
  };

  const frames: SimResult["frames"] = [];
  let t = 0;
  let nextFrame = 0;
  const n = agents.length;
  while (t <= cfg.maxTime) {
    // density factor from neighbours within 0.6 m
    const active = agents.filter((a) => a.state === "walking" || a.state === "dwelling");
    for (const a of agents) {
      if (a.state === "waiting" && t >= a.enter && !a.stuck) {
        if (!nextLeg(a)) a.state = "done";
      }
      if (a.state === "walking") {
        let near = 0;
        for (const b of active) if (b !== a && Math.hypot(b.pos[0] - a.pos[0], b.pos[1] - a.pos[1]) < 0.6) near++;
        let budget = a.speed * Math.max(0.4, 1 - 0.15 * near) * cfg.dt;
        while (budget > 0 && a.seg < a.path.length - 1) {
          const tgt = a.path[a.seg + 1];
          const dx = tgt[0] - a.pos[0];
          const dz = tgt[1] - a.pos[1];
          const d = Math.hypot(dx, dz);
          if (d <= budget) {
            a.pos = [tgt[0], tgt[1]];
            a.routeLength += d;
            budget -= d;
            a.seg++;
          } else {
            a.pos = [a.pos[0] + (dx / d) * budget, a.pos[1] + (dz / d) * budget];
            a.routeLength += budget;
            budget = 0;
          }
        }
        if (a.seg >= a.path.length - 1) {
          const step = a.plan.shift()!;
          if (step.target === "__exit") {
            a.state = "done";
            a.exit = t;
          } else {
            a.state = "dwelling";
            a.dwellLeft = step.dwell;
          }
        }
      } else if (a.state === "dwelling") {
        a.dwellLeft -= cfg.dt;
        if (a.dwellLeft <= 0 && !nextLeg(a)) {
          a.state = "done";
          a.exit = t;
        }
      }
    }
    if (t >= nextFrame - 1e-9) {
      const pos = new Float32Array(n * 4);
      agents.forEach((a, i) => {
        pos[i * 4] = a.pos[0];
        pos[i * 4 + 1] = a.pos[1];
        pos[i * 4 + 2] = ARCHETYPE_CODE[a.archetype];
        pos[i * 4 + 3] = a.state === "walking" || a.state === "dwelling" ? 1 : 0;
      });
      frames.push({ t: +t.toFixed(2), pos });
      nextFrame += cfg.frameEvery;
    }
    if (agents.every((a) => a.state === "done" || a.stuck)) break;
    t += cfg.dt;
  }

  const legs: Leg[] = [...legCache.entries()].filter(([, v]) => v).map(([key, pts]) => ({ key, pts: pts!, uses: legUses.get(key) ?? 0 }));
  return {
    grid: g,
    anchors: anc,
    frames,
    visitors: agents.map((a) => ({ id: a.id, archetype: a.archetype, enter: a.enter, exit: a.exit, routeLength: a.routeLength, goals: a.goals, stuck: a.stuck })),
    legs,
    duration: t,
    unreachable,
    config: cfg,
  };
}

export { polyLength };
