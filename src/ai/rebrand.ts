import { useStore } from "../store";
import { pushMsg } from "../ui/flow";
import { SAMPLE_BRIEFS } from "../core/samples";
import { BOTTLE_PROFILES } from "../core/presets";
import { defLookup } from "../core/dsl";
import { PRESETS } from "../core/presets";
import { toInline } from "./api";
import { runBrandSystem, runSilhouette } from "./flows";
import { generateLayout } from "./layout";
import { callGemini } from "./api";
import { runSim } from "../ui/useSim";
import { metricsSummary } from "../core/metrics";

/** Rebrand the current space for another brand, keeping the room and every locked fixture. */
export async function runRebrand() {
  const st = useStore.getState();
  const scene = st.scene;
  if (!scene) return;
  const target = scene.brand.name.toUpperCase().includes("FORMULA") ? SAMPLE_BRIEFS.aura : SAMPLE_BRIEFS.formula01;
  const log = st.log;
  st.setCandidate(null);
  try {
    st.setBusy(`Gemini is reading the ${target.brand.name} moodboard…`);
    const [mood, product] = await Promise.all([Promise.all(target.moodboard.map((u) => toInline(u, 640))), toInline(target.product, 640)]);
    pushMsg({ role: "user", text: `Moodboard for ${target.brand.name}`, images: [...mood.map((m) => m.url), product.url] });
    const [brand, hero] = await Promise.all([
      runBrandSystem(target.brief, target.brand.style, mood, log),
      runSilhouette(product, log).catch(() => null),
    ]);
    const lockedFx = scene.fixtures.filter((f) => f.locked);
    const defs = defLookup(scene, PRESETS);
    const lockedDefs = lockedFx.map((f) => defs.get(f.defId)!).filter((d) => d && d.origin === "gemini");
    log({ kind: "note", title: "Preserve room + locked fixtures", detail: `${scene.room.width}×${scene.room.depth} m · locked: ${lockedFx.map((f) => f.id).join(", ") || "none"}` });
    st.setBusy(`Gemini 4 is redesigning the space for ${brand.name}…`);
    const res = await generateLayout({
      call: callGemini,
      brief: target.brief,
      brand,
      room: scene.room,
      profiles: hero ? [...BOTTLE_PROFILES, hero] : BOTTLE_PROFILES,
      thinkingLevel: "LOW",
      onActivity: log,
      locked: { fixtures: lockedFx, defs: lockedDefs },
      extra: "This is a REBRAND of an existing space: change the layout logic, fixtures and signature pieces so the space expresses the new brand — not just its colours.",
    });
    const before = runSim(scene).metrics;
    const after = runSim(res.scene).metrics;
    const cand = { scene: { ...res.scene, revision: scene.revision }, summary: res.rationale, needsApproval: [], moved: res.scene.fixtures.map((f) => f.id) };
    useStore.getState().setCandidate(cand);
    pushMsg({
      role: "proposal",
      candidate: cand,
      baseRevision: scene.revision,
      summary: `Rebrand for ${brand.name}: ${res.rationale}`,
      tradeoffs: lockedFx.length ? `Kept your locked ${lockedFx.map((f) => f.label || f.id).join(", ")} exactly in place.` : undefined,
      needsApproval: [],
      issues: res.finalIssues.map((i) => i.message),
      before: metricsSummary(before),
      after: metricsSummary(after),
    });
  } catch (e: any) {
    pushMsg({ role: "error", text: `Rebrand failed: ${e.message}` });
  } finally {
    useStore.getState().setBusy(null);
  }
}
