import type { Brand, Fixture, FixtureDef, JourneyStep, Product, Room, Scene } from "../core/types";
import { JOURNEY_STAGES } from "../core/types";
import { checkDef, defLookup } from "../core/dsl";
import { PRESETS, PRESET_IDS } from "../core/presets";
import { geometricIssues, nudge, type Issue } from "../core/validate";
import { LAYOUT_SYSTEM, layoutUserPrompt, repairPrompt } from "./prompts";
import { ZONES } from "../core/types";

export interface CallResult {
  content: any;
  text: string;
  model: string;
  ms: number;
  estCostUSD: number;
  usage?: any;
}
export type Caller = (args: {
  role: "chat" | "design" | "agent" | "image";
  contents: unknown[];
  systemInstruction?: string;
  responseJsonSchema?: unknown;
  json?: boolean;
  tools?: unknown[];
  thinkingLevel?: "LOW" | "MEDIUM" | "HIGH";
  maxOutputTokens?: number;
}) => Promise<CallResult>;

export type ActivityEvent =
  | { kind: "model"; title: string; model: string; ms: number; cost: number; detail?: string }
  | { kind: "tool"; title: string; detail?: string; ok: boolean }
  | { kind: "note"; title: string; detail?: string };

interface RawLayout {
  rationale: string;
  signatureDefs: unknown[];
  fixtures: any[];
  products: { profileId: string; parentId: string; count: number }[];
  journey?: any[];
}

export interface LayoutResult {
  rawTexts: string[];
  scene: Scene;
  rationale: string;
  attempts: number;
  issuesPerAttempt: number[];
  nudged: string[];
  finalIssues: Issue[];
  totalMs: number;
  totalCost: number;
}

export function rawToScene(
  raw: RawLayout,
  base: Omit<Scene, "defs" | "fixtures" | "products">,
  locked?: { fixtures: Fixture[]; defs: FixtureDef[] },
): { scene: Scene; defIssues: Issue[] } {
  const defIssues: Issue[] = [];
  const defs: FixtureDef[] = [...(locked?.defs ?? [])];
  const lockedIds = new Set((locked?.fixtures ?? []).map((f) => f.id));
  raw = { ...raw, fixtures: (raw.fixtures ?? []).filter((f: any) => !lockedIds.has(f.id)) };
  for (const d of raw.signatureDefs ?? []) {
    const withMeta = { ...sanitizeDef(d), origin: "gemini", signature: true };
    const { def, problems } = checkDef(withMeta);
    if (def) defs.push(def);
    else defIssues.push({ code: "BAD_DEF", ids: [String((d as any)?.id ?? "?")], message: `signature def ${(d as any)?.id}: ${problems.join("; ")}`, severity: "error" });
  }
  const known = new Set([...PRESET_IDS, ...defs.map((d) => d.id)]);
  const seen = new Set<string>();
  const fixtures: Fixture[] = [];
  for (const f of raw.fixtures ?? []) {
    let id = String(f.id || `fx-${fixtures.length + 1}`);
    while (seen.has(id)) id += "b";
    seen.add(id);
    if (!known.has(f.defId)) {
      defIssues.push({ code: "UNKNOWN_DEF", ids: [id], message: `${id} uses unknown defId "${f.defId}" (valid: ${[...known].join(", ")})`, severity: "error" });
      continue;
    }
    const pos = Array.isArray(f.position) && f.position.length === 2 && f.position.every(Number.isFinite) ? f.position : [base.room.width / 2, base.room.depth / 2];
    fixtures.push({
      id,
      defId: f.defId,
      zone: (ZONES as readonly string[]).includes(f.zone) ? f.zone : "product-wall",
      position: [Number(pos[0]), Number(pos[1])],
      rotationY: Number.isFinite(f.rotationY) ? Number(f.rotationY) : 0,
      label: f.label,
      locked: false,
      userModified: false,
      source: "ai",
    });
  }
  for (const lf of locked?.fixtures ?? []) fixtures.push(structuredClone(lf));
  const ids = new Set(fixtures.map((f) => f.id));
  const journey: JourneyStep[] = (Array.isArray(raw.journey) ? raw.journey : [])
    .filter((j: any) => j && ids.has(String(j.fixtureId)) && (JOURNEY_STAGES as readonly string[]).includes(j.stage))
    .slice(0, 6)
    .map((j: any) => ({
      stage: j.stage,
      title: String(j.title ?? j.stage).slice(0, 60),
      activity: String(j.activity ?? "").slice(0, 200),
      fixtureId: String(j.fixtureId),
      dwellSeconds: Math.max(5, Math.min(120, Number(j.dwellSeconds) || 20)),
      optional: !!j.optional,
    }));
  const scene: Scene = { ...base, defs, fixtures, products: [], ...(journey.length ? { journey } : {}) };
  scene.products = placeProducts(scene, raw.products ?? []);
  return { scene, defIssues };
}

const HEX = /^#[0-9a-fA-F]{6}$/;
/** Strip harmless model noise (empty tints, nulls, over-long names) before strict validation. */
function sanitizeDef(d: any) {
  const out: any = { ...d };
  if (typeof out.id === "string") out.id = out.id.slice(0, 40);
  if (typeof out.name === "string") out.name = out.name.slice(0, 60);
  out.surfaces = (Array.isArray(out.surfaces) ? out.surfaces : []).filter((s: any) => s && s.w >= 0.02 && s.d >= 0.02).slice(0, 6);
  out.parts = (Array.isArray(out.parts) ? out.parts : []).map((p: any) => {
    const q: any = { ...p, params: { ...(p?.params ?? {}) } };
    if (!HEX.test(q.tint ?? "")) delete q.tint;
    if (!Number.isFinite(q.rotationY)) delete q.rotationY;
    const pr = q.params;
    for (const [k, v] of Object.entries(pr)) if (v === null || (Array.isArray(v) && v.length === 0)) delete pr[k];
    const alias: Record<string, string> = { height: "h", width: "w", depth: "d", radius: "r", thickness: "t", radiusTop: "rTop", radiusBottom: "rBottom" };
    for (const [a, k] of Object.entries(alias)) if (pr[a] !== undefined && pr[k] === undefined) pr[k] = pr[a];
    if (q.shape === "cylinder") {
      if (pr.rTop === undefined && pr.r !== undefined) pr.rTop = pr.r;
      if (pr.rBottom === undefined) pr.rBottom = pr.rTop;
      if (pr.rTop === undefined) pr.rTop = pr.rBottom;
    }
    if (q.shape === "roundedBox" && [pr.w, pr.h, pr.d].every(Number.isFinite)) pr.r = Math.min(pr.r ?? 0.02, Math.min(pr.w, pr.h, pr.d) / 2 - 0.001);
    if (q.shape === "arch" && pr.t === undefined) pr.t = 0.12;
    for (const k of ["w", "h", "d", "t", "rTop", "rBottom"]) if (typeof pr[k] === "number") pr[k] = Math.min(2.8, Math.max(k === "rTop" || k === "rBottom" ? 0 : 0.02, pr[k]));
    return q;
  });
  if (typeof out.wallMounted !== "boolean") delete out.wallMounted;
  return out;
}

export function placeProducts(scene: Scene, specs: { profileId: string; parentId: string; count: number }[]): Product[] {
  const defs = defLookup(scene, PRESETS);
  const out: Product[] = [];
  const hasHero = scene.profiles.some((p) => p.id === "hero");
  for (const s of specs) {
    const parent = scene.fixtures.find((f) => f.id === s.parentId);
    if (!parent) continue;
    const def = defs.get(parent.defId);
    if (!def || def.surfaces.length === 0) continue;
    const profileId = s.profileId === "hero" && !hasHero ? "bottle-a" : s.profileId;
    let remaining = Math.max(1, Math.min(8, Math.round(s.count)));
    for (let si = 0; si < def.surfaces.length && remaining > 0; si++) {
      const surf = def.surfaces[si];
      const cols = Math.max(1, Math.floor(surf.w / 0.13));
      const rows = Math.max(1, Math.floor(surf.d / 0.13));
      const slots = Math.min(cols * rows, remaining);
      const used = out.filter((p) => p.parentId === parent.id && p.surface === si).length;
      for (let k = 0; k < slots && used + k < cols * rows; k++) {
        const idx = used + k;
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        const lx = surf.offset[0] - surf.w / 2 + (c + 0.5) * (surf.w / cols);
        const lz = surf.offset[1] - surf.d / 2 + (r + 0.5) * (surf.d / rows);
        out.push({ id: `p-${parent.id}-${si}-${idx}`, profileId, parentId: parent.id, surface: si, local: [lx, lz] });
        remaining--;
      }
    }
  }
  return out;
}

export async function generateLayout(opts: {
  call: Caller;
  brief: string;
  brand: Brand;
  room: Room;
  profiles: Scene["profiles"];
  maxRepairs?: number;
  thinkingLevel?: "LOW" | "MEDIUM" | "HIGH";
  onActivity?: (e: ActivityEvent) => void;
  locked?: { fixtures: Fixture[]; defs: FixtureDef[] };
  extra?: string;
}): Promise<LayoutResult> {
  const { call, brief, brand, room, profiles } = opts;
  const maxRepairs = opts.maxRepairs ?? 2;
  const emit = opts.onActivity ?? (() => {});
  const base = { revision: 0, room, brand, profiles };
  const lockedNote = opts.locked?.fixtures.length
    ? `\n\nLOCKED FIXTURES — the user locked these. Keep them EXACTLY (same id, defId, position, rotationY) in your fixtures list and design around them:\n${JSON.stringify(
        opts.locked.fixtures.map((f) => ({ id: f.id, defId: f.defId, zone: f.zone, position: f.position, rotationY: f.rotationY })),
      )}${opts.locked.defs.length ? `\nTheir custom definitions (already available as defIds): ${opts.locked.defs.map((d) => d.id).join(", ")}` : ""}`
    : "";
  const contents: any[] = [{ role: "user", parts: [{ text: layoutUserPrompt(brief, brand, room) + lockedNote + (opts.extra ? `\n\n${opts.extra}` : "") }] }];
  const issuesPerAttempt: number[] = [];
  const rawTexts: string[] = [];
  let totalMs = 0;
  let totalCost = 0;
  let last: { scene: Scene; issues: Issue[]; rationale: string; defIssues: Issue[] } | null = null;

  for (let attempt = 0; attempt <= maxRepairs; attempt++) {
    const res = await call({
      role: "design",
      contents,
      systemInstruction: LAYOUT_SYSTEM,
      json: true,
      thinkingLevel: opts.thinkingLevel ?? "HIGH",
    });
    totalMs += res.ms;
    totalCost += res.estCostUSD;
    emit({ kind: "model", title: attempt === 0 ? "Design layout + signature fixture" : `Repair layout (round ${attempt})`, model: res.model, ms: res.ms, cost: res.estCostUSD });
    let raw: RawLayout;
    rawTexts.push(res.text);
    try {
      raw = JSON.parse(res.text);
    } catch {
      issuesPerAttempt.push(99);
      contents.push(res.content, { role: "user", parts: [{ text: "Your output was not valid JSON. Return the full layout JSON only." }] });
      continue;
    }
    const { scene, defIssues } = rawToScene(raw, base, opts.locked);
    const issues = [...defIssues, ...geometricIssues(scene)].filter((i) => i.severity === "error");
    issuesPerAttempt.push(issues.length);
    emit({
      kind: "tool",
      title: "validate_layout",
      ok: issues.length === 0,
      detail: issues.length ? `${issues.length} issue(s): ${issues.slice(0, 3).map((i) => i.message).join(" | ")}${issues.length > 3 ? " …" : ""}` : `valid · ${scene.fixtures.length} fixtures`,
    });
    last = { scene, issues, rationale: raw.rationale, defIssues };
    if (issues.length === 0) break;
    if (attempt < maxRepairs) contents.push(res.content, { role: "user", parts: [{ text: repairPrompt(issues) }] });
  }

  if (!last) throw new Error("Layout generation produced no parseable output");
  let nudged: string[] = [];
  let scene = last.scene;
  let finalIssues = last.issues;
  if (finalIssues.length) {
    const n = nudge(scene);
    scene = n.scene;
    nudged = n.moved;
    finalIssues = [...last.defIssues, ...geometricIssues(scene)].filter((i) => i.severity === "error");
    emit({ kind: "tool", title: "deterministic nudge", ok: finalIssues.length === 0, detail: `moved ${nudged.length} fixture(s); ${finalIssues.length} issue(s) remain` });
  }
  return { rawTexts, scene, rationale: last.rationale, attempts: issuesPerAttempt.length, issuesPerAttempt, nudged, finalIssues, totalMs, totalCost };
}
