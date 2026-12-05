import { useStore } from "../store";
import { pushMsg } from "../ui/flow";
import { defLookup } from "../core/dsl";
import { PRESETS } from "../core/presets";
import { footprintSummary } from "../core/validate";
import { metricsSummary } from "../core/metrics";
import { runSim } from "../ui/useSim";
import { callGemini, parseJson } from "./api";
import { generateLayout } from "./layout";
import { roomDescription } from "./prompts";
import type { ExperienceConcept } from "../core/types";

const CONCEPT_SYSTEM = `You are the creative director of Pop-up Studio. A brand has a functional but ordinary pop-up layout.
Reimagine it as an EXPERIENCE people would travel for: a reason to visit, something to do, a memorable moment, something to share.
Pick ONE core experience and at most one or two supporting ones; small rooms need multi-purpose fixtures, not clutter. Stay true to the brand.
Output JSON only: { "name": string, "description": string, "whyVisit": string, "signatureExperience": string, "reuse": string }
"reuse": one sentence on which existing fixtures to keep and how.`;

/** Turn the current (functional) layout into an experience concept with a journey, then propose it for approval. */
export async function runReimagine(request: string) {
  const st = useStore.getState();
  const scene = st.scene;
  if (!scene) return;
  const log = st.log;
  st.setCandidate(null);
  try {
    st.setBusy("Gemini is looking for the experience this space is missing…");
    const defs = defLookup(scene, PRESETS);
    const fixtures = scene.fixtures.map((f) => {
      const d = defs.get(f.defId);
      const fp = d ? footprintSummary(d) : null;
      return { id: f.id, name: f.label || d?.name, zone: f.zone, footprint: fp ? `${fp.w}×${fp.d} m` : "?", locked: f.locked };
    });
    const before = runSim(scene).metrics;
    const r = await callGemini({
      role: "design",
      systemInstruction: CONCEPT_SYSTEM,
      json: true,
      thinkingLevel: "LOW",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `REQUEST: ${request}
BRAND: ${JSON.stringify({ name: scene.brand.name, style: scene.brand.style, mood: scene.brand.mood, materials: scene.brand.materials })}
ROOM: ${roomDescription(scene.room)}
CURRENT FIXTURES: ${JSON.stringify(fixtures)}
CURRENT METRICS: ${JSON.stringify({ peakCongestion: before.peakCongestion, avgVisitTime: before.avgVisitTime, reachability: before.reachability })}`,
            },
          ],
        },
      ],
    });
    const c = parseJson<ExperienceConcept & { description: string; reuse: string }>(r.text);
    log({ kind: "model", title: `Experience concept: ${c.name}`, model: r.model, ms: r.ms, cost: r.estCostUSD, detail: c.signatureExperience });
    pushMsg({ role: "ai", text: `${c.name}. ${c.whyVisit}\n\nSignature experience: ${c.signatureExperience}\n\nNow staging it in your space and testing it with the same visitors…` });

    st.setBusy(`Gemini 4 is staging "${c.name}" in 3D…`);
    const lockedFx = scene.fixtures.filter((f) => f.locked);
    const lockedDefs = lockedFx.map((f) => defs.get(f.defId)!).filter((d) => d && d.origin === "gemini");
    const res = await generateLayout({
      call: callGemini,
      brief: `${scene.brand.name}: ${scene.brand.mood}`,
      brand: scene.brand,
      room: scene.room,
      profiles: scene.profiles,
      thinkingLevel: "LOW",
      onActivity: log,
      locked: { fixtures: lockedFx, defs: lockedDefs },
      extra: `EXPERIENCE CONCEPT: ${c.name}: ${c.description}
Why visit: ${c.whyVisit}
Signature experience: ${c.signatureExperience}
Reuse guidance: ${c.reuse}
This REIMAGINES an existing, functional but ordinary layout as an experience. Existing fixtures (reuse their ids and defIds where they still fit): ${JSON.stringify(fixtures)}. Add 1–2 signature pieces that embody the concept, and design the journey.`,
    });
    const next = { ...res.scene, revision: scene.revision, visitors: scene.visitors, concept: { name: c.name, whyVisit: c.whyVisit, signatureExperience: c.signatureExperience } };
    const after = runSim(next).metrics;
    const cand = { scene: next, summary: c.name, needsApproval: [], moved: next.fixtures.map((f) => f.id) };
    useStore.getState().setCandidate(cand);
    const journey = (next.journey ?? []).map((j, i) => `${i + 1}. ${j.stage}: ${j.title}`).join("  ");
    pushMsg({
      role: "proposal",
      candidate: cand,
      baseRevision: scene.revision,
      summary: `Reimagined as ${c.name}. ${res.rationale}${journey ? `\n\nJourney: ${journey}` : ""}`,
      tradeoffs: `Experiencers now follow the journey, so visit time is expected to change; longer dwell is the point of an experiential pop-up, not a defect.${lockedFx.length ? ` Kept your locked ${lockedFx.map((f) => f.label || f.id).join(", ")} in place.` : ""}`,
      needsApproval: [],
      issues: res.finalIssues.map((i) => i.message),
      before: metricsSummary(before),
      after: metricsSummary(after),
    });
  } catch (e: any) {
    pushMsg({ role: "error", text: `Reimagine failed: ${e.message}` });
  } finally {
    useStore.getState().setBusy(null);
  }
}
