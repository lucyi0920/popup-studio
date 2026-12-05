import type { Vec2 } from "./types";

export interface OBB {
  cx: number;
  cz: number;
  hw: number; // half extent along local x
  hd: number; // half extent along local z
  angle: number; // radians, same convention as three.js rotation.y
}

export const deg2rad = (d: number) => (d * Math.PI) / 180;

/** Rotate a local (x,z) vector by angle using three.js rotation.y convention. */
export function rotate(x: number, z: number, angle: number): Vec2 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [x * c + z * s, -x * s + z * c];
}

export function obbAxes(o: OBB): [Vec2, Vec2] {
  return [rotate(1, 0, o.angle), rotate(0, 1, o.angle)];
}

export function obbCorners(o: OBB): Vec2[] {
  const out: Vec2[] = [];
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    const [rx, rz] = rotate(sx * o.hw, sz * o.hd, o.angle);
    out.push([o.cx + rx, o.cz + rz]);
  }
  return out;
}

export function obbAabb(o: OBB) {
  const cs = obbCorners(o);
  const xs = cs.map((c) => c[0]);
  const zs = cs.map((c) => c[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

export function inflate(o: OBB, r: number): OBB {
  return { ...o, hw: o.hw + r, hd: o.hd + r };
}

export function pointInObb(px: number, pz: number, o: OBB): boolean {
  const [ax, az] = obbAxes(o);
  const dx = px - o.cx;
  const dz = pz - o.cz;
  return Math.abs(dx * ax[0] + dz * ax[1]) <= o.hw && Math.abs(dx * az[0] + dz * az[1]) <= o.hd;
}

/**
 * Separating-axis test for two OBBs on the floor plane.
 * Returns null when separated (or only touching within tol), else the minimum
 * translation vector that pushes `b` out of `a`.
 */
export function obbOverlap(a: OBB, b: OBB, tol = 0.01): { depth: number; axis: Vec2 } | null {
  const axes = [...obbAxes(a), ...obbAxes(b)];
  let best: { depth: number; axis: Vec2 } | null = null;
  const d: Vec2 = [b.cx - a.cx, b.cz - a.cz];
  for (const ax of axes) {
    const pa = projRadius(a, ax);
    const pb = projRadius(b, ax);
    const dist = d[0] * ax[0] + d[1] * ax[1];
    const overlap = pa + pb - Math.abs(dist);
    if (overlap <= tol) return null;
    if (!best || overlap < best.depth) {
      const sign = dist >= 0 ? 1 : -1;
      best = { depth: overlap, axis: [ax[0] * sign, ax[1] * sign] };
    }
  }
  return best;
}

function projRadius(o: OBB, axis: Vec2): number {
  const [ax, az] = obbAxes(o);
  return o.hw * Math.abs(ax[0] * axis[0] + ax[1] * axis[1]) + o.hd * Math.abs(az[0] * axis[0] + az[1] * axis[1]);
}

export function round(n: number, p = 2) {
  const k = 10 ** p;
  return Math.round(n * k) / k;
}
