import type { Fixture, MaterialId, Scene, Vec2 } from "./types";
import { MATERIAL_IDS } from "./types";
import { defLookup } from "./dsl";
import { PRESETS } from "./presets";

export type Op =
  | { op: "move"; id: string; position: Vec2 }
  | { op: "rotate"; id: string; rotationY: number }
  | { op: "swap"; id: string; defId: string }
  | { op: "remove"; id: string }
  | { op: "setMaterial"; id: string; part?: number; material: MaterialId }
  | { op: "add"; fixture: Fixture };

export interface PatchResult {
  candidate: Scene;
  applied: Op[];
  rejected: { op: Op & { id?: string }; reason: string }[];
  needsApproval: string[];
  changed: string[];
}

export function applyPatch(scene: Scene, ops: Op[], opts: { allowAdd?: boolean } = {}): PatchResult {
  const c: Scene = structuredClone(scene);
  const defs = defLookup(c, PRESETS);
  const applied: Op[] = [];
  const rejected: PatchResult["rejected"] = [];
  const needs = new Set<string>();
  const changed = new Set<string>();
  for (const op of ops) {
    if (op.op === "add") {
      if (!opts.allowAdd) {
        rejected.push({ op: op as any, reason: "adding fixtures is not allowed here" });
        continue;
      }
      if (c.fixtures.some((f) => f.id === op.fixture.id) || !defs.has(op.fixture.defId)) {
        rejected.push({ op: op as any, reason: "duplicate id or unknown defId" });
        continue;
      }
      c.fixtures.push({ ...op.fixture, source: "ai", locked: false, userModified: false });
      applied.push(op);
      changed.add(op.fixture.id);
      continue;
    }
    const f = c.fixtures.find((x) => x.id === op.id);
    if (!f) {
      rejected.push({ op, reason: `no fixture "${op.id}"` });
      continue;
    }
    if (f.locked) {
      rejected.push({ op, reason: `${op.id} is locked by the user` });
      continue;
    }
    switch (op.op) {
      case "move":
        if (!Array.isArray(op.position) || op.position.length !== 2 || !op.position.every(Number.isFinite)) {
          rejected.push({ op, reason: "position must be [x, z]" });
          continue;
        }
        f.position = [Math.round(op.position[0] * 1000) / 1000, Math.round(op.position[1] * 1000) / 1000];
        break;
      case "rotate":
        if (!Number.isFinite(op.rotationY)) {
          rejected.push({ op, reason: "rotationY must be a number" });
          continue;
        }
        f.rotationY = ((op.rotationY % 360) + 360) % 360;
        break;
      case "swap":
        if (!defs.has(op.defId)) {
          rejected.push({ op, reason: `unknown defId "${op.defId}"` });
          continue;
        }
        f.defId = op.defId;
        c.products = c.products.filter((p) => p.parentId !== f.id || (defs.get(op.defId)!.surfaces[p.surface] !== undefined));
        break;
      case "remove":
        if (f.zone === "hero") {
          rejected.push({ op, reason: "the hero fixture cannot be removed" });
          continue;
        }
        c.fixtures = c.fixtures.filter((x) => x.id !== f.id);
        c.products = c.products.filter((p) => p.parentId !== f.id);
        break;
      case "setMaterial":
        if (!(MATERIAL_IDS as readonly string[]).includes(op.material)) {
          rejected.push({ op, reason: `unknown material "${op.material}"` });
          continue;
        }
        {
          const def = defs.get(f.defId);
          const parts = op.part !== undefined ? [op.part] : def ? def.parts.map((_, i) => i) : [];
          f.materialOverrides = { ...(f.materialOverrides ?? {}) };
          for (const p of parts) f.materialOverrides[String(p)] = op.material;
        }
        break;
    }
    applied.push(op);
    changed.add(op.id);
    if (f.userModified) needs.add(op.id);
  }
  return { candidate: c, applied, rejected, needsApproval: [...needs], changed: [...changed] };
}
