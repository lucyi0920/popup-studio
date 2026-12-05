import type { Scene } from "../core/types";
import { MATERIAL_IDS } from "../core/types";
import { applyPatch, type Op } from "../core/patch";
import { geometricIssues } from "../core/validate";
import { defLookup } from "../core/dsl";
import { PRESETS } from "../core/presets";
import { footprintSummary } from "../core/validate";
import { metricsSummary, type Metrics } from "../core/metrics";
import { runSim } from "../ui/useSim";
import { useStore } from "../store";
import { pushMsg } from "../ui/flow";
import { callGemini } from "./api";
import { roomDescription } from "./prompts";
import { captureCanvas } from "../three/capture";

const MAX_TOOL_CALLS = 6;
const MAX_SIMS = 3;

const OPS_SCHEMA = {
  type: "array",
  description: "Edits to apply. Allowed ops: move {id, position:[x,z]}, rotate {id, rotationY}, swap {id, defId}, remove {id}, setMaterial {id, material} (whole fixture). Never touch locked fixtures; never remove the hero.",
  items: {
    type: "object",
    properties: {
      op: { type: "string", enum: ["move", "rotate", "swap", "remove", "setMaterial"] },
      material: { type: "string", enum: [...MATERIAL_IDS] },
      id: { type: "string" },
      position: { type: "array", items: { type: "number" } },
      rotationY: { type: "number" },
      defId: { type: "string" },
    },
    required: ["op", "id"],
  },
};

const TOOLS = [
  {
    functionDeclarations: [
      {
        name: "run_simulation",
        description:
          "Apply candidate edits to a COPY of the current layout, validate geometry, and run the same seeded visitor simulation as the baseline. Returns validity, any rejected ops, geometry issues, the candidate metrics and the delta vs baseline.",
        parametersJsonSchema: { type: "object", properties: { ops: OPS_SCHEMA }, required: ["ops"] },
      },
      {
        name: "render_view",
        description: "Get a rendered image of the current layout (candidate=false) or of the last simulated candidate (candidate=true), as an isometric view.",
        parametersJsonSchema: { type: "object", properties: { candidate: { type: "boolean" } }, required: ["candidate"] },
      },
      {
        name: "propose_patch",
        description: "Finish: propose the final edits to the user for approval. Only propose ops you have verified with run_simulation.",
        parametersJsonSchema: {
          type: "object",
          properties: { ops: OPS_SCHEMA, summary: { type: "string", description: "2–3 sentences for the user: what you changed and the measured effect" }, tradeoffs: { type: "string" } },
          required: ["ops", "summary"],
        },
      },
    ],
  },
];

const SYSTEM = `You are the layout optimisation agent inside Pop-up Studio. You improve a retail pop-up layout using tools, not guesses.
Goal (unless the user says otherwise): reduce peakCongestion and avgRouteLength while keeping the brand's design intent. If the user asks for something specific (a position, a material, visibility), do exactly that and verify it doesn't break the hard constraints.
Hard constraints: no collisions, reachability must stay 1.0, narrowest aisle (minClearance) ≥ 0.9 m where possible, never edit locked fixtures, never remove the hero, never add fixtures.
Method: study the hotspots and the image, form a hypothesis (e.g. "the scent bar sits on the main route next to the hero, so dwelling visitors block the aisle"), test concrete edits with run_simulation, iterate at most ${MAX_SIMS} times, then call propose_patch with the best verified ops.
Coordinates: metres, origin back-left, x → right, z → front (shopfront at z = depth). rotationY degrees, 0 = facing the shopfront; 90 = against the left wall facing +x; -90 = against the right wall facing -x.
Prefer few, decisive moves. Be honest about trade-offs; never invent numbers — quote the tool results.`;

function sceneSummary(scene: Scene) {
  const defs = defLookup(scene, PRESETS);
  return scene.fixtures.map((f) => {
    const def = defs.get(f.defId);
    const fp = def ? footprintSummary(def) : null;
    return {
      id: f.id,
      name: f.label || def?.name,
      defId: f.defId,
      zone: f.zone,
      position: f.position.map((v) => +v.toFixed(2)),
      rotationY: f.rotationY,
      footprint: fp ? `${fp.w}×${fp.d} m` : "?",
      locked: f.locked,
      editedByUser: f.userModified,
    };
  });
}

const pick = (m: Metrics) => {
  const s = metricsSummary(m);
  return { ...s, hotspots: s.hotspots };
};

function delta(a: Metrics, b: Metrics) {
  const keys = ["peakCongestion", "avgRouteLength", "avgVisitTime", "minClearance", "reachability", "collisions"] as const;
  return Object.fromEntries(keys.map((k) => [k, +((b[k] as number) - (a[k] as number)).toFixed(2)]));
}

export async function runOptimizer(goal: string) {
  const st = useStore.getState();
  const base = st.scene;
  if (!base) return;
  const log = st.log;
  st.setCandidate(null);
  st.setBusy("Gemini agent is analysing the simulation…");
  useStore.setState({ simOn: true, routesOn: true });
  const baseline = runSim(base);
  let lastCandidate: Scene | null = null;
  let sims = 0;
  let calls = 0;
  try {
    const shot = await captureCanvas();
    const contents: any[] = [
      {
        role: "user",
        parts: [
          {
            text: `USER REQUEST: ${goal}

ROOM
${roomDescription(base.room)}

FIXTURES
${JSON.stringify(sceneSummary(base))}

AVAILABLE defIds for swap: ${[...defLookup(base, PRESETS).keys()].join(", ")}

BASELINE METRICS (${(base.visitors?.visitors ?? 20)} visitors · mix ${JSON.stringify(base.visitors?.mix ?? { browser: 0.45, experiencer: 0.4, buyer: 0.15 })} · seed 42 · open sides: ${Object.entries(base.room.walls).filter(([, v]) => v === "open").map(([k]) => k).join(", ") || "none"})
${JSON.stringify(pick(baseline.metrics))}

The image is the current isometric view (front/shopfront is bottom-left, back wall top-right).`,
          },
          ...(shot ? [{ inlineData: { mimeType: "image/jpeg", data: shot } }] : []),
        ],
      },
    ];
    for (let turn = 0; turn < 8; turn++) {
      const r = await callGemini({ role: "agent", contents, systemInstruction: SYSTEM, tools: TOOLS, thinkingLevel: "LOW" });
      const parts: any[] = r.content?.parts ?? [];
      const fcs = parts.filter((p) => p.functionCall);
      const thought = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join(" ").trim();
      log({ kind: "model", title: turn === 0 ? "Agent: diagnose layout" : "Agent: next step", model: r.model, ms: r.ms, cost: r.estCostUSD, detail: thought ? thought.slice(0, 220) : fcs.map((f) => f.functionCall.name).join(", ") });
      contents.push(r.content);
      if (!fcs.length) {
        pushMsg({ role: "ai", text: thought || "I couldn't find a verified improvement this time." });
        return;
      }
      const responses: any[] = [];
      const extraImages: any[] = [];
      for (const p of fcs) {
        const { name, args = {}, id } = p.functionCall;
        calls++;
        if (calls > MAX_TOOL_CALLS && name !== "propose_patch") {
          responses.push({ functionResponse: { name, id, response: { error: "tool budget exhausted — call propose_patch now with your best verified ops" } } });
          continue;
        }
        if (name === "run_simulation") {
          if (sims >= MAX_SIMS) {
            responses.push({ functionResponse: { name, id, response: { error: "simulation budget exhausted — call propose_patch now" } } });
            continue;
          }
          sims++;
          const res = applyPatch(base, (args.ops ?? []) as Op[]);
          const issues = geometricIssues(res.candidate).filter((i) => i.severity === "error");
          const sim = runSim(res.candidate);
          lastCandidate = res.candidate;
          const d = delta(baseline.metrics, sim.metrics);
          const valid = issues.length === 0 && sim.metrics.reachability >= baseline.metrics.reachability;
          log({
            kind: "tool",
            title: `run_simulation #${sims}`,
            ok: valid,
            detail: `${(args.ops ?? []).map((o: any) => `${o.op} ${o.id}${o.position ? ` → (${o.position.map((v: number) => v.toFixed(2)).join(", ")})` : ""}${o.rotationY !== undefined ? ` ${o.rotationY}°` : ""}`).join("; ")} · peak ${baseline.metrics.peakCongestion}→${sim.metrics.peakCongestion}, route ${baseline.metrics.avgRouteLength}→${sim.metrics.avgRouteLength} m${issues.length ? ` · ${issues.length} issue(s)` : ""}`,
          });
          responses.push({
            functionResponse: {
              name,
              id,
              response: { valid, rejected: res.rejected.map((x) => x.reason), issues: issues.map((i) => i.message), metrics: pick(sim.metrics), deltaVsBaseline: d },
            },
          });
        } else if (name === "render_view") {
          const wantCand = !!args.candidate && lastCandidate;
          const img = await captureCanvas(wantCand ? lastCandidate! : undefined);
          log({ kind: "tool", title: "render_view", ok: !!img, detail: wantCand ? "candidate layout" : "current layout" });
          responses.push({ functionResponse: { name, id, response: { ok: !!img, note: img ? "image attached below" : "render unavailable" } } });
          if (img) extraImages.push({ inlineData: { mimeType: "image/jpeg", data: img } });
        } else if (name === "propose_patch") {
          const res = applyPatch(base, (args.ops ?? []) as Op[]);
          const issues = geometricIssues(res.candidate).filter((i) => i.severity === "error");
          const sim = runSim(res.candidate);
          log({ kind: "tool", title: "propose_patch", ok: issues.length === 0, detail: `${res.applied.length} op(s) · peak ${baseline.metrics.peakCongestion}→${sim.metrics.peakCongestion} · route ${baseline.metrics.avgRouteLength}→${sim.metrics.avgRouteLength} m` });
          if (!res.applied.length) {
            pushMsg({ role: "ai", text: args.summary || "No changes proposed." });
            return;
          }
          const cand = { scene: res.candidate, summary: args.summary, tradeoffs: args.tradeoffs, needsApproval: res.needsApproval, moved: res.changed };
          useStore.getState().setCandidate(cand);
          pushMsg({ role: "proposal", candidate: cand, baseRevision: base.revision, summary: args.summary, tradeoffs: args.tradeoffs, needsApproval: res.needsApproval, issues: issues.map((i) => i.message), before: pick(baseline.metrics), after: pick(sim.metrics) });
          return;
        }
      }
      contents.push({ role: "user", parts: [...responses, ...extraImages] });
    }
    pushMsg({ role: "ai", text: "I ran out of steps before proposing a change." });
  } catch (e: any) {
    pushMsg({ role: "error", text: `Optimisation failed: ${e.message}` });
  } finally {
    useStore.getState().setBusy(null);
  }
}
