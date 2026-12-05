import { describe, expect, it } from "vitest";
import { obbOverlap, type OBB } from "../src/core/geometry";
import { astar, buildGrid, spawnPoints } from "../src/core/nav";
import { simulate } from "../src/core/sim";
import { computeMetrics } from "../src/core/metrics";
import { geometricIssues, nudge } from "../src/core/validate";
import { makeRoom } from "../src/core/rooms";
import { BOTTLE_PROFILES } from "../src/core/presets";
import { SAMPLE_BRIEFS } from "../src/core/samples";
import { applyPatch } from "../src/core/patch";
import type { Fixture, Scene } from "../src/core/types";

const fx = (id: string, defId: string, x: number, z: number, rot = 0, zone: Fixture["zone"] = "product-wall", extra: Partial<Fixture> = {}): Fixture => ({
  id, defId, zone, position: [x, z], rotationY: rot, locked: false, userModified: false, source: "ai", ...extra,
});
const base = (fixtures: Fixture[]): Scene => ({
  revision: 0, room: makeRoom("boutique"), brand: SAMPLE_BRIEFS.aura.brand, defs: [], fixtures, profiles: BOTTLE_PROFILES, products: [],
});
const good = () =>
  base([
    fx("hero", "pedestal", 2.5, 3.0, 0, "hero"),
    fx("shelf", "wall-shelf", 2.5, 0.2, 0),
    fx("tester", "tester-table", 1.2, 1.6, 0, "scent-bar"),
    fx("till", "counter", 4.0, 1.6, 0, "checkout"),
  ]);

describe("geometry", () => {
  const box = (cx: number, cz: number, angle = 0): OBB => ({ cx, cz, hw: 0.5, hd: 0.5, angle });
  it("detects overlap and separation", () => {
    expect(obbOverlap(box(0, 0), box(0.8, 0))).not.toBeNull();
    expect(obbOverlap(box(0, 0), box(1.2, 0))).toBeNull();
  });
  it("treats touching within tolerance as clear", () => {
    expect(obbOverlap(box(0, 0), box(1.005, 0))).toBeNull();
  });
  it("handles rotated boxes (45° diamond reaches further)", () => {
    expect(obbOverlap(box(0, 0, Math.PI / 4), box(1.15, 0))).not.toBeNull();
    expect(obbOverlap(box(0, 0, 0), box(1.15, 0))).toBeNull();
  });
});

describe("validation", () => {
  it("accepts a clean layout", () => {
    expect(geometricIssues(good()).filter((i) => i.severity === "error")).toEqual([]);
  });
  it("flags overlap, out-of-bounds, blocked entrance and missing hero", () => {
    const s = base([fx("a", "plinth", 1, 1), fx("b", "plinth", 1.3, 1), fx("c", "plinth", -0.1, 3), fx("d", "plinth", 2.5, 5.7)]);
    const codes = geometricIssues(s).map((i) => i.code);
    expect(codes).toContain("OVERLAP");
    expect(codes).toContain("OUT_OF_BOUNDS");
    expect(codes).toContain("ENTRANCE_BLOCKED");
    expect(codes).toContain("NO_HERO");
  });
  it("nudge resolves overlaps without moving locked fixtures", () => {
    const s = base([fx("hero", "plinth", 2, 2, 0, "hero", { locked: true }), fx("b", "plinth", 2.3, 2)]);
    const { scene } = nudge(s);
    expect(scene.fixtures[0].position).toEqual([2, 2]);
    expect(geometricIssues(scene).filter((i) => i.code === "OVERLAP")).toEqual([]);
  });
});

describe("navigation", () => {
  it("routes around an obstacle and never cuts corners", () => {
    const s = good();
    const g = buildGrid(s);
    const path = astar(g, [25, 55], [25, 10]);
    expect(path).not.toBeNull();
    for (const [i, k] of path!) expect(g.blocked[k * g.nx + i]).toBe(0);
    for (let j = 1; j < path!.length; j++) {
      const [i0, k0] = path![j - 1];
      const [i1, k1] = path![j];
      if (i0 !== i1 && k0 !== k1) {
        expect(g.blocked[k0 * g.nx + i1]).toBe(0);
        expect(g.blocked[k1 * g.nx + i0]).toBe(0);
      }
    }
  });
  it("returns null when a wall of fixtures blocks the room", () => {
    const s = base([fx("w1", "tester-table", 0.85, 3), fx("w2", "tester-table", 2.5, 3), fx("w3", "tester-table", 4.15, 3), fx("hero", "plinth", 2.5, 1, 0, "hero")]);
    const g = buildGrid(s);
    expect(astar(g, [25, 55], [25, 5])).toBeNull();
  });
});

describe("simulation", () => {
  it("is deterministic for a fixed seed", () => {
    const a = computeMetrics(good(), simulate(good()));
    const b = computeMetrics(good(), simulate(good()));
    expect({ ...a, heat: null }).toEqual({ ...b, heat: null });
  });
  it("serves every visitor and reaches every display in a clean layout", () => {
    const m = computeMetrics(good(), simulate(good()));
    expect(m.reachability).toBe(1);
    expect(m.visitorsServed).toBe(20);
    expect(m.collisions).toBe(0);
  });
  it("reports unreachable displays when the room is cut in half", () => {
    const s = base([fx("w1", "tester-table", 0.85, 3), fx("w2", "tester-table", 2.5, 3), fx("w3", "tester-table", 4.15, 3), fx("hero", "plinth", 2.5, 1, 0, "hero")]);
    const m = computeMetrics(s, simulate(s));
    expect(m.reachability).toBeLessThan(1);
  });
});

describe("main entrance", () => {
  const booth = () => {
    const s = good();
    s.room = makeRoom("booth");
    s.fixtures = [fx("hero", "pedestal", 3, 1.6, 0, "hero"), fx("tester", "tester-table", 1.4, 1.2, 0, "scent-bar"), fx("till", "counter", 4.6, 1.2, 0, "checkout")];
    return s;
  };
  it("every visitor enters through the main (front) entrance, even when three sides are open", () => {
    const s = booth();
    const sim = simulate(s);
    const front = spawnPoints(s, buildGrid(s)).find((p) => p.side === "front")!.point;
    const n = sim.frames[0].pos.length / 4;
    for (let i = 0; i < n; i++) {
      const first = sim.frames.find((f) => f.pos[i * 4 + 3] > 0)!;
      expect(Math.hypot(first.pos[i * 4] - front[0], first.pos[i * 4 + 1] - front[1])).toBeLessThan(0.3);
    }
  });
  it("measures reachability from the main entrance", () => {
    // a row of tables cuts the boutique in half; the back half is only reachable via a side opening, not from the front door
    const s = base([fx("w1", "tester-table", 0.85, 3), fx("w2", "tester-table", 2.5, 3), fx("w3", "tester-table", 4.15, 3), fx("hero", "plinth", 2.5, 1, 0, "hero")]);
    s.room = { ...s.room, walls: { ...s.room.walls, right: "open" }, entrances: [...s.room.entrances, { side: "right", offset: 1.5, width: 2 }] };
    expect(computeMetrics(s, simulate(s)).reachability).toBeLessThan(1);
  });
});

describe("patch", () => {
  it("rejects edits to locked fixtures and flags user-modified ones", () => {
    const s = good();
    s.fixtures[1].locked = true;
    s.fixtures[2].userModified = true;
    const r = applyPatch(s, [
      { op: "move", id: "shelf", position: [1, 0.2] },
      { op: "move", id: "tester", position: [1.2, 2.2] },
    ]);
    expect(r.rejected.map((x) => x.op.id)).toEqual(["shelf"]);
    expect(r.needsApproval).toEqual(["tester"]);
    expect(r.candidate.fixtures.find((f) => f.id === "tester")!.position).toEqual([1.2, 2.2]);
  });
});
