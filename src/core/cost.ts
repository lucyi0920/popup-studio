import type { Scene } from "./types";
import { defLookup, partHeight, partFootprint } from "./dsl";
import { PRESETS } from "./presets";
import { MATERIAL_RATE_SGD } from "./materials";

/** Indicative SGD unit prices for preset fixtures (illustrative, not quotes). */
const PRESET_SGD: Record<string, number> = {
  plinth: 280,
  pedestal: 320,
  "tester-table": 650,
  "wall-shelf": 480,
  counter: 900,
  bench: 260,
};

export interface CostLine {
  id: string;
  name: string;
  basis: "preset rate" | "custom fabrication estimate";
  sgd: number;
}

export function estimate(scene: Scene): { lines: CostLine[]; total: number } {
  const defs = defLookup(scene, PRESETS);
  const lines: CostLine[] = [];
  for (const f of scene.fixtures) {
    const def = defs.get(f.defId);
    if (!def) continue;
    if (def.origin === "preset" && PRESET_SGD[def.id] !== undefined) {
      lines.push({ id: f.id, name: f.label || def.name, basis: "preset rate", sgd: PRESET_SGD[def.id] });
      continue;
    }
    // custom: envelope volume × material rate + fabrication base
    let v = 0;
    for (const p of def.parts) {
      const fp = partFootprint(p);
      const xs = fp.map((q) => q[0]);
      const zs = fp.map((q) => q[1]);
      const vol = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs)) * partHeight(p);
      v += vol * (MATERIAL_RATE_SGD[p.material] ?? 600);
    }
    lines.push({ id: f.id, name: f.label || def.name, basis: "custom fabrication estimate", sgd: Math.round((450 + v) / 10) * 10 });
  }
  return { lines, total: lines.reduce((s, l) => s + l.sgd, 0) };
}
