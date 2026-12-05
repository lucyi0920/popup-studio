import type { Fixture, FixtureDef, Part, Scene } from "./types";
import { FixtureDef as FixtureDefSchema } from "./types";
import { deg2rad, rotate, type OBB } from "./geometry";

export interface DefMetrics {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  w: number;
  d: number;
  cx: number;
  cz: number;
}

const cache = new WeakMap<FixtureDef, DefMetrics>();

const P = (p: Part) => p.params as Record<string, any>;

export function partHeight(p: Part): number {
  const q = P(p);
  switch (p.shape) {
    case "lathe":
      return Math.max(...(q.points as number[][]).map((pt) => pt[1]));
    default:
      return q.h;
  }
}

/** Corner points of a part's footprint in the fixture's local frame. */
export function partFootprint(p: Part): [number, number][] {
  const q = P(p);
  const ang = deg2rad(p.rotationY ?? 0);
  let local: [number, number][];
  switch (p.shape) {
    case "box":
    case "roundedBox":
    case "arch": {
      const hw = q.w / 2;
      const hd = q.d / 2;
      local = [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ];
      break;
    }
    case "cylinder": {
      const r = Math.max(q.rTop, q.rBottom);
      local = [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ];
      break;
    }
    case "lathe": {
      const r = Math.max(...(q.points as number[][]).map((pt) => pt[0]));
      local = [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ];
      break;
    }
    case "extrude":
      local = (q.outline as number[][]).map((pt) => [pt[0], pt[1]] as [number, number]);
      break;
  }
  return local.map(([x, z]) => {
    const [rx, rz] = rotate(x, z, ang);
    return [rx + p.offset[0], rz + p.offset[2]];
  });
}

export function defMetrics(def: FixtureDef): DefMetrics {
  const hit = cache.get(def);
  if (hit) return hit;
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity,
    height = 0;
  for (const p of def.parts) {
    for (const [x, z] of partFootprint(p)) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    height = Math.max(height, p.offset[1] + partHeight(p));
  }
  const m = { minX, maxX, minZ, maxZ, height, w: maxX - minX, d: maxZ - minZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2 };
  cache.set(def, m);
  return m;
}

/** Validate a FixtureDef against the DSL limits. Returns human/Gemini-readable problems. */
export function checkDef(raw: unknown): { def?: FixtureDef; problems: string[] } {
  const parsed = FixtureDefSchema.safeParse(raw);
  if (!parsed.success) {
    return { problems: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`) };
  }
  const def = parsed.data;
  const problems: string[] = [];
  def.parts.forEach((p, i) => {
    const q = P(p);
    const need: Record<Part["shape"], string[]> = {
      box: ["w", "h", "d"],
      roundedBox: ["w", "h", "d", "r"],
      cylinder: ["rTop", "rBottom", "h"],
      lathe: ["points"],
      extrude: ["outline", "h"],
      arch: ["w", "h", "t", "d"],
    };
    for (const k of need[p.shape]) if (q[k] === undefined) problems.push(`parts.${i} (${p.shape}) missing param "${k}"`);
    for (const [k, v] of Object.entries(q)) {
      if (typeof v === "number" && (!Number.isFinite(v) || v < 0 || v > 2.8)) problems.push(`parts.${i}.${k}=${v} out of range [0, 2.8]`);
    }
    if (p.shape === "lathe" && Array.isArray(q.points)) {
      if (q.points.length < 3 || q.points.length > 16) problems.push(`parts.${i}.points needs 3–16 points`);
      if (q.points.some((pt: number[]) => pt[0] < 0)) problems.push(`parts.${i}.points radius must be ≥ 0`);
    }
    if (p.shape === "extrude" && Array.isArray(q.outline) && (q.outline.length < 3 || q.outline.length > 16))
      problems.push(`parts.${i}.outline needs 3–16 points`);
    if (p.shape === "roundedBox" && q.r !== undefined && q.r > Math.min(q.w, q.h, q.d) / 2)
      problems.push(`parts.${i}.r must be ≤ half the smallest side`);
  });
  if (problems.length) return { problems };
  const m = defMetrics(def);
  if (m.w > 2.4 || m.d > 2.4) problems.push(`footprint ${m.w.toFixed(2)}×${m.d.toFixed(2)} m exceeds 2.4×2.4 m`);
  if (m.height > 2.8) problems.push(`height ${m.height.toFixed(2)} m exceeds 2.8 m`);
  if (m.w < 0.1 || m.d < 0.1) problems.push(`footprint too small`);
  return problems.length ? { problems } : { def, problems };
}

export function defLookup(scene: Pick<Scene, "defs">, presets: FixtureDef[]) {
  const map = new Map<string, FixtureDef>();
  for (const d of presets) map.set(d.id, d);
  for (const d of scene.defs) map.set(d.id, d);
  return map;
}

export function fixtureObb(f: Fixture, def: FixtureDef): OBB {
  const m = defMetrics(def);
  return { cx: f.position[0], cz: f.position[1], hw: m.w / 2, hd: m.d / 2, angle: deg2rad(f.rotationY) };
}

/** World position of a point given in the fixture's local frame (relative to footprint centre). */
export function localToWorld(f: Fixture, lx: number, lz: number): [number, number] {
  const [rx, rz] = rotate(lx, lz, deg2rad(f.rotationY));
  return [f.position[0] + rx, f.position[1] + rz];
}
