import type { Fixture, FixtureDef, Scene } from "./types";
import { defLookup, defMetrics, fixtureObb } from "./dsl";
import { PRESETS } from "./presets";
import { obbAabb, obbOverlap, round, type OBB } from "./geometry";
import { entranceGeometry } from "./rooms";

export type IssueCode =
  | "OUT_OF_BOUNDS"
  | "OVERLAP"
  | "ENTRANCE_BLOCKED"
  | "UNREACHABLE"
  | "NARROW"
  | "LOCKED"
  | "NO_HERO"
  | "BAD_DEF"
  | "UNKNOWN_DEF"
  | "WALL_MOUNT";

export interface Issue {
  code: IssueCode;
  ids: string[];
  message: string;
  severity: "error" | "warning";
}

const INSET = 0.02;

export function keepClearDepth(scene: Pick<Scene, "room">, side?: string) {
  // open sides have no doorway to block: visitors can enter anywhere along them
  if (side) return scene.room.walls[side as keyof Scene["room"]["walls"]] === "open" ? 0 : 1.0;
  return 1.0;
}

/** Axis-aligned keep-clear rectangles in front of each entrance. */
export function entranceZones(scene: Pick<Scene, "room">) {
  return scene.room.entrances.filter((e) => keepClearDepth(scene, e.side) > 0).map((e) => {
    const k = keepClearDepth(scene, e.side);
    const g = entranceGeometry(scene.room, e);
    const xs = [g.a[0], g.b[0], g.a[0] + g.inward[0] * k, g.b[0] + g.inward[0] * k];
    const zs = [g.a[1], g.b[1], g.a[1] + g.inward[1] * k, g.b[1] + g.inward[1] * k];
    return { side: e.side, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  });
}

export function geometricIssues(scene: Scene): Issue[] {
  const issues: Issue[] = [];
  const defs = defLookup(scene, PRESETS);
  const { width: W, depth: D } = scene.room;
  const obbs = new Map<string, { f: Fixture; def: FixtureDef; obb: OBB }>();

  for (const f of scene.fixtures) {
    const def = defs.get(f.defId);
    if (!def) {
      issues.push({ code: "UNKNOWN_DEF", ids: [f.id], message: `${f.id} uses unknown defId "${f.defId}"`, severity: "error" });
      continue;
    }
    const obb = fixtureObb(f, def);
    obbs.set(f.id, { f, def, obb });
    const bb = obbAabb(obb);
    const over: string[] = [];
    if (bb.minX < INSET) over.push(`${round(INSET - bb.minX)} m past the left wall (x=0)`);
    if (bb.maxX > W - INSET) over.push(`${round(bb.maxX - (W - INSET))} m past the right wall (x=${W})`);
    if (bb.minZ < INSET) over.push(`${round(INSET - bb.minZ)} m past the back wall (z=0)`);
    if (bb.maxZ > D - INSET) over.push(`${round(bb.maxZ - (D - INSET))} m past the front wall (z=${D})`);
    if (over.length)
      issues.push({ code: "OUT_OF_BOUNDS", ids: [f.id], message: `${f.id} extends ${over.join(", ")}`, severity: "error" });

    if (def.wallMounted) {
      const gaps: [string, number][] = [];
      if (scene.room.walls.back === "solid") gaps.push(["back", bb.minZ]);
      if (scene.room.walls.left === "solid") gaps.push(["left", bb.minX]);
      if (scene.room.walls.right === "solid") gaps.push(["right", W - bb.maxX]);
      if (scene.room.walls.front === "solid") gaps.push(["front", D - bb.maxZ]);
      const best = gaps.sort((a, b) => a[1] - b[1])[0];
      if (!best || best[1] > 0.08)
        issues.push({
          code: "WALL_MOUNT",
          ids: [f.id],
          message: `${f.id} is wall-mounted but ${best ? `${round(best[1])} m away from the nearest solid wall (${best[0]})` : "there is no solid wall"}; place its back against a solid wall`,
          severity: "error",
        });
    }
  }

  const list = [...obbs.values()];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const hit = obbOverlap(a.obb, b.obb);
      if (hit) {
        const dir = Math.abs(hit.axis[0]) > Math.abs(hit.axis[1]) ? (hit.axis[0] > 0 ? "+x" : "-x") : hit.axis[1] > 0 ? "+z" : "-z";
        issues.push({
          code: "OVERLAP",
          ids: [a.f.id, b.f.id],
          message: `${b.f.id} overlaps ${a.f.id} by ${round(hit.depth)} m; move ${b.f.id} at least ${round(hit.depth + 0.05)} m toward ${dir} (or move ${a.f.id} the other way)`,
          severity: "error",
        });
      }
    }
  }

  for (const z of entranceZones(scene)) {
    const zoneObb: OBB = { cx: (z.minX + z.maxX) / 2, cz: (z.minZ + z.maxZ) / 2, hw: (z.maxX - z.minX) / 2, hd: (z.maxZ - z.minZ) / 2, angle: 0 };
    for (const { f, obb } of list) {
      if (obbOverlap(zoneObb, obb, 0.005))
        issues.push({
          code: "ENTRANCE_BLOCKED",
          ids: [f.id],
          message: `${f.id} intrudes into the keep-clear area of the ${z.side} entrance (x ${round(z.minX)}–${round(z.maxX)}, z ${round(z.minZ)}–${round(z.maxZ)})`,
          severity: "error",
        });
    }
  }

  if (!scene.fixtures.some((f) => f.zone === "hero"))
    issues.push({ code: "NO_HERO", ids: [], message: `no fixture is assigned to zone "hero"`, severity: "error" });

  return issues;
}

/** Push overlapping / out-of-bounds unlocked fixtures apart. Deterministic, bounded. */
export function nudge(scene: Scene, maxShift = 0.5, iterations = 40): { scene: Scene; moved: string[] } {
  const s = structuredClone(scene);
  const defs = defLookup(s, PRESETS);
  const origin = new Map(s.fixtures.map((f) => [f.id, [...f.position] as [number, number]]));
  const zones = entranceZones(s);
  for (let it = 0; it < iterations; it++) {
    let changed = false;
    for (let i = 0; i < s.fixtures.length; i++) {
      for (let j = i + 1; j < s.fixtures.length; j++) {
        const a = s.fixtures[i];
        const b = s.fixtures[j];
        const da = defs.get(a.defId);
        const db = defs.get(b.defId);
        if (!da || !db) continue;
        const hit = obbOverlap(fixtureObb(a, da), fixtureObb(b, db));
        if (!hit) continue;
        const push = hit.depth + 0.03;
        const aCan = !a.locked;
        const bCan = !b.locked;
        if (!aCan && !bCan) continue;
        const sa = aCan && bCan ? 0.5 : aCan ? 1 : 0;
        const sb = 1 - sa;
        a.position = [a.position[0] - hit.axis[0] * push * sa, a.position[1] - hit.axis[1] * push * sa];
        b.position = [b.position[0] + hit.axis[0] * push * sb, b.position[1] + hit.axis[1] * push * sb];
        changed = true;
      }
    }
    for (const f of s.fixtures) {
      if (f.locked) continue;
      const def = defs.get(f.defId);
      if (!def) continue;
      const bb = obbAabb(fixtureObb(f, def));
      let dx = 0,
        dz = 0;
      if (bb.minX < INSET) dx = INSET - bb.minX + 0.01;
      if (bb.maxX > s.room.width - INSET) dx = s.room.width - INSET - bb.maxX - 0.01;
      if (bb.minZ < INSET) dz = INSET - bb.minZ + 0.01;
      if (bb.maxZ > s.room.depth - INSET) dz = s.room.depth - INSET - bb.maxZ - 0.01;
      for (const z of zones) {
        if (bb.maxX > z.minX && bb.minX < z.maxX && bb.maxZ > z.minZ && bb.minZ < z.maxZ) {
          // push away from the entrance along the inward normal
          if (z.side === "front") dz = Math.min(dz, z.minZ - bb.maxZ - 0.02);
          if (z.side === "back") dz = Math.max(dz, z.maxZ - bb.minZ + 0.02);
          if (z.side === "left") dx = Math.max(dx, z.maxX - bb.minX + 0.02);
          if (z.side === "right") dx = Math.min(dx, z.minX - bb.maxX - 0.02);
        }
      }
      if (dx || dz) {
        f.position = [f.position[0] + dx, f.position[1] + dz];
        changed = true;
      }
    }
    // clamp total displacement
    for (const f of s.fixtures) {
      const o = origin.get(f.id)!;
      const ddx = f.position[0] - o[0];
      const ddz = f.position[1] - o[1];
      const len = Math.hypot(ddx, ddz);
      if (len > maxShift) f.position = [o[0] + (ddx / len) * maxShift, o[1] + (ddz / len) * maxShift];
    }
    if (!changed) break;
  }
  const moved = s.fixtures
    .filter((f) => {
      const o = origin.get(f.id)!;
      return Math.hypot(f.position[0] - o[0], f.position[1] - o[1]) > 0.005;
    })
    .map((f) => f.id);
  for (const f of s.fixtures) f.position = [round(f.position[0], 3), round(f.position[1], 3)];
  return { scene: s, moved };
}

export function footprintSummary(def: FixtureDef) {
  const m = defMetrics(def);
  return { w: round(m.w), d: round(m.d), h: round(m.height) };
}

const BLOCKING = new Set(["OVERLAP", "OUT_OF_BOUNDS", "ENTRANCE_BLOCKED", "WALL_MOUNT"]);
/** True if moving/rotating `id` produced no blocking issue involving it. */
export function poseIsLegal(scene: Scene, id: string): boolean {
  return !geometricIssues(scene).some((i) => BLOCKING.has(i.code) && i.ids.includes(id) && i.code !== "WALL_MOUNT");
}
