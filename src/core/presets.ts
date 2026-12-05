import type { FixtureDef, ProductProfile } from "./types";

const preset = (d: Omit<FixtureDef, "origin">): FixtureDef => ({ ...d, origin: "preset" });

export const PRESETS: FixtureDef[] = [
  preset({
    id: "plinth",
    name: "Plinth",
    category: "display",
    parts: [{ shape: "roundedBox", params: { w: 0.6, h: 0.9, d: 0.6, r: 0.03 }, offset: [0, 0, 0], material: "travertine" }],
    surfaces: [{ y: 0.9, w: 0.5, d: 0.5, offset: [0, 0] }],
  }),
  preset({
    id: "pedestal",
    name: "Cylinder pedestal",
    category: "display",
    parts: [
      { shape: "cylinder", params: { rTop: 0.3, rBottom: 0.33, h: 1.0 }, offset: [0, 0, 0], material: "ivory-plaster" },
      { shape: "cylinder", params: { rTop: 0.35, rBottom: 0.35, h: 0.03 }, offset: [0, 1.0, 0], material: "brass" },
    ],
    surfaces: [{ y: 1.03, w: 0.5, d: 0.5, offset: [0, 0] }],
  }),
  preset({
    id: "tester-table",
    name: "Tester table",
    category: "table",
    parts: [
      { shape: "roundedBox", params: { w: 1.6, h: 0.05, d: 0.7, r: 0.02 }, offset: [0, 0.85, 0], material: "oak" },
      { shape: "box", params: { w: 0.08, h: 0.85, d: 0.6 }, offset: [-0.65, 0, 0], material: "oak" },
      { shape: "box", params: { w: 0.08, h: 0.85, d: 0.6 }, offset: [0.65, 0, 0], material: "oak" },
    ],
    surfaces: [{ y: 0.9, w: 1.5, d: 0.6, offset: [0, 0] }],
  }),
  preset({
    id: "wall-shelf",
    name: "Wall shelf",
    category: "shelf",
    wallMounted: true,
    parts: [
      { shape: "box", params: { w: 1.8, h: 2.0, d: 0.04 }, offset: [0, 0, -0.16], material: "ivory-plaster" },
      { shape: "box", params: { w: 1.8, h: 0.03, d: 0.32 }, offset: [0, 0.8, 0], material: "oak" },
      { shape: "box", params: { w: 1.8, h: 0.03, d: 0.32 }, offset: [0, 1.2, 0], material: "oak" },
      { shape: "box", params: { w: 1.8, h: 0.03, d: 0.32 }, offset: [0, 1.6, 0], material: "oak" },
    ],
    surfaces: [
      { y: 0.83, w: 1.7, d: 0.28, offset: [0, 0.02] },
      { y: 1.23, w: 1.7, d: 0.28, offset: [0, 0.02] },
      { y: 1.63, w: 1.7, d: 0.28, offset: [0, 0.02] },
    ],
  }),
  preset({
    id: "counter",
    name: "Checkout counter",
    category: "counter",
    parts: [
      { shape: "roundedBox", params: { w: 1.4, h: 0.95, d: 0.6, r: 0.04 }, offset: [0, 0, 0], material: "travertine" },
      { shape: "box", params: { w: 1.5, h: 0.04, d: 0.66 }, offset: [0, 0.95, 0], material: "brass" },
    ],
    surfaces: [{ y: 0.99, w: 1.3, d: 0.5, offset: [0, 0] }],
  }),
  preset({
    id: "bench",
    name: "Bench",
    category: "seating",
    parts: [{ shape: "roundedBox", params: { w: 1.2, h: 0.45, d: 0.4, r: 0.03 }, offset: [0, 0, 0], material: "oak" }],
    surfaces: [],
  }),
];

export const PRESET_IDS = PRESETS.map((p) => p.id);

/** Lathe profiles: [radius, y] in metres, bottom to top. */
export const BOTTLE_PROFILES: ProductProfile[] = [
  {
    id: "bottle-a",
    name: "Tall flacon",
    points: [
      [0, 0],
      [0.028, 0],
      [0.03, 0.01],
      [0.03, 0.095],
      [0.012, 0.105],
      [0.01, 0.12],
      [0.016, 0.12],
      [0.016, 0.145],
      [0, 0.145],
    ],
    color: "#E9DFCF",
    capColor: "#B08D57",
    glass: true,
  },
  {
    id: "bottle-b",
    name: "Round jar",
    points: [
      [0, 0],
      [0.035, 0],
      [0.042, 0.02],
      [0.042, 0.06],
      [0.03, 0.075],
      [0.03, 0.095],
      [0, 0.095],
    ],
    color: "#DCCDB8",
    capColor: "#2B2B2B",
    glass: true,
  },
];
