import { create } from "zustand";
import type { Brand, ProductProfile, Room, Scene } from "../core/types";
import { makeRoom } from "../core/rooms";
import { BOTTLE_PROFILES } from "../core/presets";
import { useStore } from "../store";
import { runBrandSystem, runDiscovery, runSilhouette, styleCardImage, type Discovery } from "../ai/flows";
import { generateLayout } from "../ai/layout";
import { callGemini, type InlineImage } from "../ai/api";

export type Msg =
  | { id: number; role: "user"; text: string; images?: string[] }
  | { id: number; role: "ai"; text: string }
  | { id: number; role: "styles"; options: (Discovery["styleOptions"][number] & { img?: string; failed?: boolean })[]; selected?: string }
  | { id: number; role: "templates"; recommended: Room["template"]; selected?: Room["template"] }
  | { id: number; role: "assumptions"; items: Discovery["assumptions"] }
  | { id: number; role: "error"; text: string }
  | { id: number; role: "proposal"; summary: string; tradeoffs?: string; needsApproval: string[]; issues: string[]; before: any; after: any; resolved?: "approved" | "discarded" }
  | { id: number; role: "render"; img: string; src: string };

interface FlowState {
  msgs: Msg[];
  brief: string;
  moodboard: InlineImage[];
  product: InlineImage | null;
  discovery: Discovery | null;
  brandP: Promise<Brand> | null;
  heroP: Promise<ProductProfile | null> | null;
  stage: "idle" | "discovering" | "style" | "space" | "generating" | "ready";
}

let mid = 1;
export const useFlow = create<FlowState>(() => ({
  msgs: [],
  brief: "",
  moodboard: [],
  product: null,
  discovery: null,
  brandP: null,
  heroP: null,
  stage: "idle",
}));

const push = (m: Omit<Msg, "id"> | any) => useFlow.setState((s) => ({ msgs: [...s.msgs, { ...m, id: mid++ }] }));
const patchMsg = (id: number, p: Partial<Msg>) => useFlow.setState((s) => ({ msgs: s.msgs.map((m) => (m.id === id ? ({ ...m, ...p } as Msg) : m)) }));
const log = (e: Parameters<ReturnType<typeof useStore.getState>["log"]>[0]) => useStore.getState().log(e);

const NEUTRAL_BRAND: Brand = {
  name: "New brand",
  style: "—",
  palette: { primary: "#EEEAE3", secondary: "#D8D2C8", accent: "#8B8880", floor: "#E4DFD6", wall: "#F2EFEA" },
  materials: ["ivory-plaster", "oak"],
  mood: "",
  rules: [],
};

function shellScene(template: Room["template"], brand: Brand = NEUTRAL_BRAND): Scene {
  return { revision: 0, room: makeRoom(template), brand, defs: [], fixtures: [], profiles: BOTTLE_PROFILES, products: [] };
}

export async function startFlow(brief: string, moodboard: InlineImage[], product: InlineImage | null) {
  useFlow.setState({ msgs: [], brief, moodboard, product, stage: "discovering", discovery: null, brandP: null, heroP: null });
  useStore.getState().clearActivity();
  useStore.getState().loadScene(shellScene("boutique"));
  useStore.setState({ phase: "workspace", buildStage: 0, simOn: false, heatmapOn: false });
  push({ role: "user", text: brief, images: [...moodboard.map((m) => m.url), ...(product ? [product.url] : [])] });
  useStore.getState().setBusy("Gemini is reading your brief and moodboard…");
  try {
    const d = await runDiscovery(brief, moodboard, product, log);
    useFlow.setState({ discovery: d, stage: "style" });
    useStore.getState().loadScene(shellScene(d.recommendedTemplate));
    push({ role: "ai", text: d.reply });
    if (d.assumptions?.length) push({ role: "assumptions", items: d.assumptions.slice(0, 5) });
    const id = mid;
    push({ role: "styles", options: d.styleOptions.map((o) => ({ ...o })) });
    // hero silhouette can start right away
    if (product) useFlow.setState({ heroP: runSilhouette(product, log).catch((e) => (log({ kind: "tool", title: "silhouette", ok: false, detail: String(e.message) }), null)) });
    // style card images in parallel (Nano Banana)
    d.styleOptions.forEach((o, i) =>
      styleCardImage(o, d.brandName)
        .then((img) => {
          const cur = useFlow.getState().msgs.find((m) => m.id === id) as Extract<Msg, { role: "styles" }>;
          if (!cur) return;
          const opts = [...cur.options];
          opts[i] = { ...opts[i], img: `data:${img.mimeType};base64,${img.data}` };
          patchMsg(id, { options: opts } as any);
          log({ kind: "model", title: `Style card: ${o.label}`, model: img.model, ms: img.ms, cost: img.estCostUSD });
        })
        .catch(() => {
          const cur = useFlow.getState().msgs.find((m) => m.id === id) as Extract<Msg, { role: "styles" }>;
          if (!cur) return;
          const opts = [...cur.options];
          opts[i] = { ...opts[i], failed: true };
          patchMsg(id, { options: opts } as any);
        }),
    );
  } catch (e: any) {
    push({ role: "error", text: `Discovery failed: ${e.message}` });
    useFlow.setState({ stage: "idle" });
  } finally {
    useStore.getState().setBusy(null);
  }
}

export function pickStyle(msgId: number, optId: string) {
  const st = useFlow.getState();
  if ((st.stage !== "style" && st.stage !== "space") || !st.discovery) return;
  const cur = st.msgs.find((m) => m.id === msgId) as Extract<Msg, { role: "styles" }> | undefined;
  if (cur?.selected === optId) return;
  const changing = st.stage === "space";
  const opt = st.discovery.styleOptions.find((o) => o.id === optId)!;
  patchMsg(msgId, { selected: optId } as any);
  if (changing) {
    // user changed their mind before choosing the space: rebuild the brand system for the new direction
    const brandP = runBrandSystem(st.brief, `${opt.label}: ${opt.description}`, st.moodboard, log).then((b) => {
      const s = useStore.getState().scene;
      if (s) useStore.getState().setLive({ ...s, brand: b });
      return b;
    });
    brandP.catch(() => {});
    useFlow.setState({ brandP });
    return;
  }
  const brandP = runBrandSystem(st.brief, `${opt.label}: ${opt.description}`, st.moodboard, log).then((b) => {
    const s = useStore.getState().scene;
    if (s) useStore.getState().setLive({ ...s, brand: b });
    useStore.setState({ buildStage: 1 });
    return b;
  });
  brandP.catch(() => {});
  useFlow.setState({ brandP, stage: "space" });
  push({ role: "ai", text: `${opt.label} it is — I'm turning it into a palette and material system now (you can still switch direction above).\n\nStep 2 of 2 · Which kind of space are you planning for? Hover to preview it in 3D; I've highlighted the one that fits your brief.` });
  push({ role: "templates", recommended: st.discovery.recommendedTemplate });
}

export function previewTemplate(t: Room["template"]) {
  const s = useStore.getState().scene;
  if (s && useFlow.getState().stage === "space") useStore.getState().setLive({ ...s, room: makeRoom(t) });
}

export async function pickTemplate(msgId: number, t: Room["template"]) {
  const st = useFlow.getState();
  if (st.stage !== "space" || !st.discovery) return;
  patchMsg(msgId, { selected: t } as any);
  push({ role: "user", text: t === "boutique" ? "Mall boutique unit" : t === "shophouse" ? "Shophouse ground floor" : "Mall atrium island" });
  useFlow.setState({ stage: "generating" });
  const room = makeRoom(t);
  const s0 = useStore.getState().scene!;
  useStore.getState().setLive({ ...s0, room });
  try {
    useStore.getState().setBusy("Gemini is building the brand design system…");
    const brand = await st.brandP!;
    const hero = await (st.heroP ?? Promise.resolve(null));
    const profiles = hero ? [...BOTTLE_PROFILES, hero] : BOTTLE_PROFILES;
    useStore.getState().setBusy("Gemini 4 is designing the layout and a signature fixture…");
    const d = st.discovery;
    const brief = `${st.brief}\nExperiences: ${d.experiences.join(", ")}. Hero product: ${d.heroProduct}.${d.budgetSGD ? ` Budget about S$${d.budgetSGD} for fixtures.` : ""}`;
    const res = await generateLayout({ call: callGemini, brief, brand, room, profiles, thinkingLevel: "LOW", onActivity: log });
    if (res.finalIssues.length) push({ role: "error", text: `Layout still has ${res.finalIssues.length} issue(s) after self-repair: ${res.finalIssues.map((i) => i.message).join("; ")}` });
    // staged reveal: fixtures, then products
    useStore.getState().loadScene({ ...res.scene, products: [] });
    useStore.setState({ buildStage: 2, phase: "workspace" });
    await new Promise((r) => setTimeout(r, 1400));
    useStore.getState().setLive({ ...useStore.getState().scene!, products: res.scene.products });
    useStore.setState({ buildStage: 3, routesOn: true });
    const sig = res.scene.defs.map((x) => x.name).join(" and ");
    push({
      role: "ai",
      text: `${res.rationale}\n\nI designed ${sig ? `the ${sig}` : "a signature piece"} for ${brand.name}. Press ▶ Simulate visitors to watch the flow, drag anything to edit, or ask me to improve the layout.`,
    });
    useFlow.setState({ stage: "ready" });
  } catch (e: any) {
    push({ role: "error", text: `Generation failed: ${e.message}` });
    useFlow.setState({ stage: "space" });
  } finally {
    useStore.getState().setBusy(null);
  }
}

export function pushMsg(m: Omit<Msg, "id"> | any) {
  push(m);
}
export function resolveProposal(id: number, how: "approved" | "discarded") {
  patchMsg(id, { resolved: how } as any);
}
