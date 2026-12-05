import { describe, expect, it } from "vitest";
import { simulate } from "../src/core/sim";
import { makeRoom } from "../src/core/rooms";
import { BOTTLE_PROFILES } from "../src/core/presets";
import { SAMPLE_BRIEFS } from "../src/core/samples";
import type { Fixture, Scene } from "../src/core/types";

const fx = (id: string, defId: string, x: number, z: number, zone: Fixture["zone"]): Fixture => ({ id, defId, zone, position: [x, z], rotationY: 0, locked: false, userModified: false, source: "ai" });

describe("journey-driven behaviour", () => {
  const scene = (): Scene => ({
    revision: 0,
    room: makeRoom("boutique"),
    brand: SAMPLE_BRIEFS.aura.brand,
    defs: [],
    profiles: BOTTLE_PROFILES,
    products: [],
    fixtures: [fx("hero", "pedestal", 2.5, 3.2, "hero"), fx("shelf", "wall-shelf", 2.5, 0.2, "product-wall"), fx("tester", "tester-table", 1.2, 1.8, "scent-bar"), fx("till", "counter", 4.0, 1.8, "checkout")],
    visitors: { visitors: 30, mix: { browser: 0, experiencer: 1, buyer: 0 }, dwellScale: 1, rationale: "", source: "user" },
    journey: [
      { stage: "attract", title: "a", activity: "", fixtureId: "shelf", dwellSeconds: 10, optional: false },
      { stage: "engage", title: "b", activity: "", fixtureId: "tester", dwellSeconds: 30, optional: false },
      { stage: "convert", title: "c", activity: "", fixtureId: "till", dwellSeconds: 10, optional: false },
    ],
  });
  it("experiencers visit the journey's fixtures in the designed order", () => {
    const sim = simulate(scene());
    for (const v of sim.visitors) expect(v.goals).toEqual(["shelf", "tester", "till"]);
  });
  it("changing the journey changes behaviour (not just colours)", () => {
    const a = simulate(scene());
    const s2 = scene();
    s2.journey = [{ stage: "engage", title: "b", activity: "", fixtureId: "tester", dwellSeconds: 90, optional: false }];
    const b = simulate(s2);
    expect(b.visitors[0].goals).toEqual(["tester"]);
    const avg = (r: typeof a) => r.visitors.reduce((s, v) => s + ((v.exit ?? 0) - v.enter), 0) / r.visitors.length;
    expect(avg(b)).toBeGreaterThan(avg(a));
  });
});
