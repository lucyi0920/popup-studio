import { create } from "zustand";
import type { Brand, ProductProfile, Room, Scene } from "../core/types";
import { makeRoom } from "../core/rooms";
import { BOTTLE_PROFILES } from "../core/presets";
import { useStore } from "../store";
import { runBrandSystem, runDiscovery, runSilhouette, styleCardImage, type Discovery } from "../ai/flows";
import { generateLayout } from "../ai/layout";
import { callGemini, type InlineImage } from "../ai/api";
import { runSim } from "./useSim";

export type Msg =
  | { id: number; role: "user"; text: string; images?: string[] }
  | { id: number; role: "ai"; text: string }
  | { id: number; role: "styles"; options: (Discovery["styleOptions"][number] & { img?: string; failed?: boolean })[]; selected?: string }
  | { id: number; role: "templates"; recommended: Room["template"]; selected?: Room["template"] }
  | { id: number; role: "assumptions"; items: Discovery["assumptions"] }
  | { id: number; role: "error"; text: string }
  | { id: number; role: "proposal"; candidate?: import("../store").Candidate; baseRevision?: number; summary: string; tradeoffs?: string; needsApproval: string[]; issues: string[]; before: any; after: any; resolved?: "approved" | "discarded" }
  | { id: number; role: "render"; items: { label: string; img: string; src: string }[] }
  | { id: number; role: "promo"; exampleId?: string; revision?: number }
  | { id: number; role: "ready"; brandName: string; fixtures: number; signatures: string[]; collisions: number; reachability: number; repairs: number; rationale: string };

interface FlowState {
  msgs: Msg[];
  brief: string;
  moodboard: InlineImage[];
  product: InlineImage | null;
  discovery: Discovery | null;
  brandP: Promise<Brand> | null;
  heroP: Promise<ProductProfile | null> | null;
  stage: "idle" | "discovering" | "style" | "space" | "generating" | "ready";
  steps: Step[];
  concept: Discovery["styleOptions"][number] | null;
}

export type StepKey = "understand" | "choose" | "brand" | "product" | "layout" | "verify" | "ready";
export interface Step {
  key: StepKey;
  label: string;
  status: "todo" | "active" | "done" | "error";
  detail?: string;
}
const STEPS: Step[] = [
  { key: "understand", label: "Understand brief", status: "todo" },
  { key: "choose", label: "Your choices", status: "todo" },
  { key: "brand", label: "Brand system", status: "todo" },
  { key: "product", label: "Product → 3D", status: "todo" },
  { key: "layout", label: "Design layout", status: "todo" },
  { key: "verify", label: "Verify", status: "todo" },
  { key: "ready", label: "Ready", status: "todo" },
];
export function setStep(key: StepKey, status: Step["status"], detail?: string) {
  useFlow.setState((s) => ({ steps: s.steps.map((x) => (x.key === key ? { ...x, status, detail: detail ?? x.detail } : x)) }));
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
  steps: STEPS,
  concept: null,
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
  useFlow.setState({ msgs: [], brief, moodboard, product, stage: "discovering", discovery: null, brandP: null, heroP: null, steps: STEPS });
  setStep("understand", "active", "reading brief + images");
  useStore.getState().clearActivity();
  useStore.getState().loadScene(shellScene("boutique"));
  useStore.setState({ phase: "workspace", simOn: false, heatmapOn: false });
  push({ role: "user", text: brief, images: [...moodboard.map((m) => m.url), ...(product ? [product.url] : [])] });
  useStore.getState().setBusy("Gemini is reading your brief and moodboard…");
  try {
    const d = await runDiscovery(brief, moodboard, product, log);
    useFlow.setState({ discovery: d, stage: "style" });
    setStep("understand", "done", `${d.assumptions?.length ?? 0} assumptions`);
    setStep("choose", "active", "style…");
    useStore.getState().loadScene(shellScene(d.recommendedTemplate));
    log({ kind: "note", title: "Visitor profile proposed", detail: `${Math.round(d.visitorProfile.mix.browser * 100)}% browse · ${Math.round(d.visitorProfile.mix.experiencer * 100)}% experience · ${Math.round(d.visitorProfile.mix.buyer * 100)}% buy — ${d.visitorProfile.rationale}` });
    push({ role: "ai", text: d.reply });
    if (d.assumptions?.length) push({ role: "assumptions", items: d.assumptions.slice(0, 5) });
    const id = mid;
    push({ role: "styles", options: d.styleOptions.map((o) => ({ ...o })) });
    // hero silhouette can start right away
    if (product) {
      setStep("product", "active", "reading product photo");
      useFlow.setState({
        heroP: runSilhouette(product, log)
          .then((h) => {
            setStep("product", "done", "bottle silhouette ✓");
            return h;
          })
          .catch((e) => {
            log({ kind: "tool", title: "silhouette", ok: false, detail: String(e.message) });
            setStep("product", "error", "using a default bottle");
            return null;
          }),
      });
    }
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
    setStep("understand", "error");
    push({ role: "error", text: `Discovery failed: ${e.message}` });
    useFlow.setState({ stage: "idle" });
  } finally {
    useStore.getState().setBusy(null);
  }
}

let brandSeq = 0;
let ackMsgId = -1;

function startBrand(opt: Discovery["styleOptions"][number]) {
  const st = useFlow.getState();
  const seq = ++brandSeq;
  setStep("brand", "active", opt.label);
  const brandP = runBrandSystem(st.brief, `${opt.label}: ${opt.description}`, st.moodboard, log).then((b) => {
    // only use a name the user actually gave us
    const named = { ...b, name: st.discovery?.brandName || "Your brand", style: opt.label };
    if (seq === brandSeq) {
      // only the latest choice may touch the scene
      const s = useStore.getState().scene;
      if (s) useStore.getState().setLive({ ...s, brand: named });
      setStep("brand", "done", named.materials.slice(0, 3).join(", "));
    }
    return named;
  });
  brandP.catch(() => {
    if (seq === brandSeq) setStep("brand", "error");
  });
  useFlow.setState({ brandP });
}

const ackText = (label: string) =>
  `${label} it is — I'm turning it into a palette, materials and a visitor journey. You can still switch concept above.\n\nStep 2 of 2 · Which kind of space are you planning for? Hover to preview it in 3D.`;

export function pickStyle(msgId: number, optId: string) {
  const st = useFlow.getState();
  if ((st.stage !== "style" && st.stage !== "space") || !st.discovery) return;
  const cur = st.msgs.find((m) => m.id === msgId) as Extract<Msg, { role: "styles" }> | undefined;
  if (cur?.selected === optId) return;
  const opt = st.discovery.styleOptions.find((o) => o.id === optId)!;
  patchMsg(msgId, { selected: optId } as any);
  useFlow.setState({ concept: opt });
  startBrand(opt);
  if (st.stage === "space") {
    patchMsg(ackMsgId, { text: ackText(opt.label) } as any);
    return;
  }
  useFlow.setState({ stage: "space" });
  setStep("choose", "active", "style ✓ · space…");
  ackMsgId = mid;
  push({ role: "ai", text: ackText(opt.label) });
  push({ role: "templates", recommended: st.discovery.recommendedTemplate });
}

export function previewTemplate(t: Room["template"]) {
  const s = useStore.getState().scene;
  if (s && useFlow.getState().stage === "space") useStore.getState().setLive({ ...s, room: makeRoom(t) });
}

const ROOM_LABEL: Record<Room["template"], string> = { boutique: "Mall boutique unit · 5×6 m", shophouse: "Shophouse · 5×12 m", atrium: "Atrium island · 6×4 m", booth: "Open booth · 6×4 m" };

export async function pickTemplate(msgId: number, t: Room["template"]) {
  const st = useFlow.getState();
  if (st.stage !== "space" || !st.discovery) return;
  patchMsg(msgId, { selected: t } as any);
  useFlow.setState({ stage: "generating" });
  setStep("choose", "done", ROOM_LABEL[t]);
  const room = makeRoom(t);
  const s0 = useStore.getState().scene!;
  useStore.getState().setLive({ ...s0, room });
  try {
    useStore.getState().setBusy("Gemini is finishing the brand design system…");
    const brand = await useFlow.getState().brandP!;
    const hero = await (st.heroP ?? Promise.resolve(null));
    if (!st.heroP) setStep("product", "done", "default bottle");
    const profiles = hero ? [...BOTTLE_PROFILES, hero] : BOTTLE_PROFILES;
    useStore.getState().setBusy("Gemini 4 is designing the layout and a signature fixture (about 45 s)…");
    setStep("layout", "active", "placing fixtures with real coordinates");
    const d = st.discovery;
    const c = useFlow.getState().concept;
    const brief = `${st.brief}\nExperiences: ${d.experiences.join(", ")}. Hero product: ${d.heroProduct}.${d.budgetSGD ? ` Budget about S$${d.budgetSGD} for fixtures.` : ""}${
      c ? `\n\nEXPERIENCE CONCEPT: ${c.label}: ${c.description}\nWhy visit: ${c.whyVisit}\nSignature experience: ${c.signatureExperience}` : ""
    }`;
    const res = await generateLayout({
      call: callGemini,
      brief,
      brand,
      room,
      profiles,
      thinkingLevel: "LOW",
      onActivity: (e) => {
        log(e);
        if (e.kind === "model") {
          setStep("layout", "done", "fixtures + signature piece");
          setStep("verify", "active", "checking collisions, walls, entrance");
        }
        if (e.kind === "tool" && e.title === "validate_layout" && !e.ok) setStep("verify", "active", "Gemini is repairing its own layout…");
      },
    });
    if (res.finalIssues.length) {
      setStep("verify", "error", `${res.finalIssues.length} issue(s) remain`);
      push({ role: "error", text: `Layout still has ${res.finalIssues.length} issue(s) after self-repair: ${res.finalIssues.map((i) => i.message).join("; ")}` });
    } else setStep("verify", "done", res.attempts > 1 ? `valid after ${res.attempts - 1} self-repair(s)` : "valid on first try");
    // staged reveal: fixtures, then products
    res.scene.visitors = d.visitorProfile;
    if (c) res.scene.concept = { name: c.label, whyVisit: c.whyVisit, signatureExperience: c.signatureExperience };
    useStore.getState().loadScene({ ...res.scene, products: [] });
    useStore.setState({ phase: "workspace" });
    await new Promise((r) => setTimeout(r, 1400));
    useStore.getState().setLive({ ...useStore.getState().scene!, products: res.scene.products });
    useStore.setState({ simOn: true, heatmapOn: true, routesOn: true, journeyOn: true });
    setStep("ready", "done");
    const sim = runSim(res.scene);
    push({
      role: "ready",
      brandName: brand.name,
      fixtures: res.scene.fixtures.length,
      signatures: res.scene.defs.map((x) => x.name),
      collisions: sim.metrics.collisions,
      reachability: sim.metrics.reachability,
      repairs: res.attempts - 1,
      rationale: res.rationale,
    });
    push({ role: "promo" });
    useFlow.setState({ stage: "ready" });
    const { newDesignId, saveCurrent } = await import("./history");
    newDesignId();
    setTimeout(saveCurrent, 2500);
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
export function resolveProposal(id: number, how: "approved" | "discarded" | undefined) {
  patchMsg(id, { resolved: how } as any);
}

/** Approve or discard the proposal currently previewed, and mark its chat card. */
export function decideProposal(how: "approved" | "discarded") {
  const c = useStore.getState().candidate;
  if (!c) return;
  if (how === "approved") useStore.getState().commit(c.scene);
  useStore.getState().setCandidate(null);
  const open = [...useFlow.getState().msgs].reverse().find((m) => m.role === "proposal" && !m.resolved);
  if (open) patchMsg(open.id, { resolved: how } as any);
}
