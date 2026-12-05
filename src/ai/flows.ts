import { Brand as BrandSchema, MATERIAL_IDS, type Brand, type ProductProfile, type Room, type VisitorProfile } from "../core/types";
import { DEFAULT_VISITORS } from "../core/rooms";
import { callGemini, generateImage, imagePart, parseJson, type InlineImage } from "./api";
import type { ActivityEvent } from "./layout";

type Emit = (e: ActivityEvent) => void;

export interface Discovery {
  brandName: string;
  category: string;
  experiences: string[];
  heroProduct: string;
  budgetSGD: number | null;
  assumptions: { slot: string; value: string; reason: string }[];
  styleOptions: { id: string; label: string; description: string; whyVisit: string; signatureExperience: string; imagePrompt: string }[];
  recommendedTemplate: Room["template"];
  visitorProfile: VisitorProfile;
  reply: string;
}

const DISCOVERY_SYSTEM = `You are the creative director inside Pop-up Studio. A small beauty or fragrance brand describes a pop-up they want.
Infer what you can from their words and moodboard images; do NOT ask about things you can reasonably assume — list those as assumptions instead.
ASSUMPTIONS: only about the product, the audience and the experiences they want (max 3). Never list assumptions about space, size, format, materials, palette, duration, dates, budget or price: those are chosen later or are out of scope.
NEVER invent a brand name: if the user did not state one, return "brandName": "" and do not list a name as an assumption. Do not invent product names either; describe the product generically.
Propose exactly 3 distinct EXPERIENCE CONCEPTS for the pop-up, not just decor styles. A great pop-up gives people a reason to come, something to do, a memorable moment and something to share. Each concept needs: a evocative name (e.g. "The Invisible Garden", "The Scent Laboratory", "Memory of a Scent"), a one-line description of the look & feel, "whyVisit" (one sentence: why someone would come), "signatureExperience" (the one thing people do or see there, e.g. a blind-smell discovery mission or a surreal botanical sculpture), and an image prompt for an editorial interior photo of that concept (no people, no text). Make the three genuinely different in what visitors DO.
Recommend a space template: "booth" (6×4 m mall-concourse booth with a branded backdrop wall, open on three sides — the most common brand activation), "atrium" (6×4 m island open on all sides), "boutique" (5×6 m enclosed short-term mall unit with a glass shopfront), or "shophouse" (5×12 m narrow street unit).
Also propose who will visit, for a crowd simulation: shares of "browser" (glances, leaves), "experiencer" (tests products, takes photos, lingers) and "buyer" (goes to checkout). Base it on the brief: experiential launches skew to browsers/experiencers; restocks or sales skew to buyers. Buyers are usually a minority at pop-ups. dwell: "short" | "medium" | "long". peakVisitors: how many people in the space over a busy few minutes (10–40). rationale: one sentence. These are assumptions, not data.
Write "reply" as 1–2 warm, concise sentences that show you understood their brand and then ask them to pick a direction.
Output JSON only:
{ "brandName": string, "category": string, "experiences": string[], "heroProduct": string, "budgetSGD": number|null,
  "assumptions": [{ "slot": string, "value": string, "reason": string }],
  "styleOptions": [{ "id": string, "label": string, "description": string, "whyVisit": string, "signatureExperience": string, "imagePrompt": string }],
  "recommendedTemplate": "booth"|"atrium"|"boutique"|"shophouse",
  "visitorProfile": { "browser": number, "experiencer": number, "buyer": number, "dwell": "short"|"medium"|"long", "peakVisitors": number, "rationale": string },
  "reply": string }`;

export async function runDiscovery(brief: string, moodboard: InlineImage[], product: InlineImage | null, emit: Emit): Promise<Discovery> {
  const parts: any[] = [{ text: `BRIEF: ${brief}\n\nMoodboard images follow${product ? ", then the hero product photo" : ""}.` }, ...moodboard.slice(0, 4).map(imagePart)];
  if (product) parts.push(imagePart(product));
  const r = await callGemini({ role: "chat", contents: [{ role: "user", parts }], systemInstruction: DISCOVERY_SYSTEM, json: true, thinkingLevel: "LOW" });
  const imgs = moodboard.length + (product ? 1 : 0);
  emit({ kind: "model", title: imgs ? "Understand brief + images" : "Understand brief", model: r.model, ms: r.ms, cost: r.estCostUSD, detail: imgs ? `${imgs} image(s) analysed` : "text only" });
  const d = parseJson<Discovery>(r.text);
  if (!["boutique", "shophouse", "atrium", "booth"].includes(d.recommendedTemplate)) d.recommendedTemplate = "booth";
  d.brandName = brief.toLowerCase().includes(String(d.brandName || "").toLowerCase()) && d.brandName ? d.brandName : "";
  d.assumptions = (d.assumptions ?? [])
    .filter((a) => !/brand ?name|space|format|size|footprint|template|material|palette|colou?r|duration|date|week|budget|price|cost/i.test(`${a.slot} ${a.value}`))
    .slice(0, 3);
  const vp: any = (d as any).visitorProfile ?? {};
  const b = Math.max(0, +vp.browser || 0),
    e = Math.max(0, +vp.experiencer || 0),
    y = Math.max(0, +vp.buyer || 0);
  const sum = b + e + y;
  d.visitorProfile =
    sum > 0
      ? {
          visitors: Math.max(10, Math.min(40, Math.round(+vp.peakVisitors || 20))),
          mix: { browser: +(b / sum).toFixed(2), experiencer: +(e / sum).toFixed(2), buyer: +(y / sum).toFixed(2) },
          dwellScale: vp.dwell === "short" ? 0.75 : vp.dwell === "long" ? 1.35 : 1,
          rationale: String(vp.rationale || "").slice(0, 220),
          source: "gemini",
        }
      : { ...DEFAULT_VISITORS };
  d.styleOptions = (d.styleOptions ?? []).slice(0, 3);
  return d;
}

export async function styleCardImage(opt: Discovery["styleOptions"][number], brandName: string) {
  const prompt = `${opt.imagePrompt}. Editorial interior photograph of a small retail pop-up${brandName ? ` for the brand ${brandName}` : ""}, ${opt.label} direction, soft natural light, 3/4 view, no people, no text, no logos.`;
  return generateImage(prompt);
}

const BRAND_SYSTEM = `You turn a brand brief, a chosen style direction and moodboard images into a compact spatial design system for a pop-up.
Pick colours from the moodboard. palette.floor and palette.wall must be calm, light surfaces suitable for a small retail space; accent is the brand's signature colour.
materials: choose 3–5 from this exact list: ${MATERIAL_IDS.join(", ")}.
rules: 3–5 short, concrete spatial rules (forms, alignment, light, negative space).
Output JSON only: { "name": string, "style": string, "palette": { "primary": "#RRGGBB", "secondary": "#RRGGBB", "accent": "#RRGGBB", "floor": "#RRGGBB", "wall": "#RRGGBB" }, "materials": string[], "mood": string, "rules": string[] }`;

export async function runBrandSystem(brief: string, style: string, moodboard: InlineImage[], emit: Emit): Promise<Brand> {
  const parts: any[] = [{ text: `BRIEF: ${brief}\nCHOSEN DIRECTION: ${style}` }, ...moodboard.slice(0, 4).map(imagePart)];
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await callGemini({ role: "design", contents: [{ role: "user", parts }], systemInstruction: BRAND_SYSTEM, json: true, thinkingLevel: "LOW" });
    emit({ kind: "model", title: "Extract brand design system", model: r.model, ms: r.ms, cost: r.estCostUSD });
    try {
      const raw = parseJson<any>(r.text);
      raw.materials = (raw.materials ?? []).filter((m: string) => (MATERIAL_IDS as readonly string[]).includes(m)).slice(0, 6);
      raw.rules = (raw.rules ?? []).slice(0, 8);
      const b = BrandSchema.parse(raw);
      emit({ kind: "tool", title: "validate_brand", ok: true, detail: `${b.materials.join(", ")} · accent ${b.palette.accent}` });
      return b;
    } catch (e: any) {
      emit({ kind: "tool", title: "validate_brand", ok: false, detail: String(e?.message ?? e).slice(0, 140) });
    }
  }
  throw new Error("Brand system did not validate after 2 attempts");
}

const SILHOUETTE_SYSTEM = `You estimate the 3D shape of a cosmetic or perfume bottle from a product photo, for a lathe (rotational) model.
Return the outer profile from the bottom centre to the top centre as [radius, y] points in METRES (realistic real-world size, a typical perfume flacon is 0.09–0.16 m tall).
Start at [0, 0], go out to the base radius, up the body, in at the shoulder/neck, out/up for the cap, and end at [0, topHeight]. 8–16 points, y non-decreasing.
capStartY is the height where the cap begins. Colours as #RRGGBB.
Output JSON only: { "name": string, "points": [[number, number]], "capStartY": number, "bodyColor": string, "capColor": string, "glass": boolean, "notes": string }`;

export async function runSilhouette(product: InlineImage, emit: Emit): Promise<ProductProfile> {
  const r = await callGemini({
    role: "design",
    contents: [{ role: "user", parts: [{ text: "Estimate this product's silhouette." }, imagePart(product)] }],
    systemInstruction: SILHOUETTE_SYSTEM,
    json: true,
    thinkingLevel: "LOW",
  });
  const raw = parseJson<any>(r.text);
  let pts: [number, number][] = (raw.points ?? []).filter((p: any) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)).map((p: number[]) => [Math.max(0, p[0]), Math.max(0, p[1])]);
  if (pts.length < 3) throw new Error("silhouette had too few points");
  const top = Math.max(...pts.map((p) => p[1]));
  const k = top > 0.25 ? 0.14 / top : top < 0.05 ? 0.12 / top : 1; // clamp to a believable size
  pts = pts.map(([rr, y]) => [Math.min(0.07, rr * k), y * k]);
  const hex = (s: string, d: string) => (/^#[0-9a-fA-F]{6}$/.test(s) ? s : d);
  const prof: ProductProfile = { id: "hero", name: raw.name || "Hero product", points: pts, color: hex(raw.bodyColor, "#E9DFCF"), capColor: hex(raw.capColor, "#B08D57"), glass: raw.glass !== false };
  const h = Math.max(...pts.map((p) => p[1]));
  const d = Math.max(...pts.map((p) => p[0])) * 2;
  emit({ kind: "model", title: "Read product photo → 3D silhouette", model: r.model, ms: r.ms, cost: r.estCostUSD, detail: `${pts.length}-point lathe profile · ${(h * 100).toFixed(1)} cm tall · Ø ${(d * 100).toFixed(1)} cm` });
  return prof;
}
