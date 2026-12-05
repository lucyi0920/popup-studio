import { GoogleGenAI } from "@google/genai";

export type Role = "chat" | "design" | "agent" | "image";
type Backend = "vertex" | "studio";

const ROLE_MODEL: Record<Role, string> = {
  chat: process.env.MODEL_CHAT || "gemini-4-hydrogen",
  design: process.env.MODEL_DESIGN || "gemini-4-neon",
  agent: process.env.MODEL_AGENT || "gemini-4-neon",
  image: process.env.MODEL_IMAGE || "gemini-nano-banana-2.1",
};

const roleBackend = (role: Role): Backend =>
  ((process.env[`BACKEND_${role.toUpperCase()}`] as Backend) || "vertex") === "studio" ? "studio" : "vertex";

/** USD per 1M tokens [input, output incl. thinking]. Image models: flat per output image. */
const PRICES: Record<string, [number, number]> = {
  "gemini-4-carbon": [4, 20],
  "gemini-4-neon": [3, 15],
  "gemini-4-hydrogen": [1.5, 7.5],
};
const IMAGE_PRICE_USD = 0.05;

const clients = new Map<Backend, GoogleGenAI>();
function client(backend: Backend) {
  let c = clients.get(backend);
  if (!c) {
    if (backend === "studio") {
      if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set");
      c = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    } else {
      c = new GoogleGenAI({
        vertexai: true,
        project: process.env.GOOGLE_CLOUD_PROJECT,
        location: process.env.GOOGLE_CLOUD_LOCATION || "global",
      });
    }
    clients.set(backend, c);
  }
  return c;
}

const is429 = (e: any) => /\b429\b|RESOURCE_EXHAUSTED/.test(String(e?.message ?? e));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Shared event quotas return 429 under load: retry once, then try the other backend. */
async function withFallback<T>(backend: Backend, fn: (b: Backend) => Promise<T>): Promise<T> {
  try {
    return await fn(backend);
  } catch (e) {
    if (!is429(e)) throw e;
    await sleep(1200);
    try {
      return await fn(backend);
    } catch (e2) {
      const other: Backend = backend === "vertex" ? "studio" : "vertex";
      if (!is429(e2) || (other === "studio" && !process.env.GEMINI_API_KEY)) throw e2;
      console.warn(`429 on ${backend}; falling back to ${other}`);
      return await fn(other);
    }
  }
}

let spentUSD = 0;
export const spend = () => spentUSD;
const CAP = Number(process.env.SPEND_CAP_USD || 30);

export interface GenerateArgs {
  role: Role;
  contents: unknown[];
  systemInstruction?: string;
  responseJsonSchema?: unknown;
  json?: boolean;
  tools?: unknown[];
  thinkingLevel?: "LOW" | "MEDIUM" | "HIGH" | "XHIGH";
  maxOutputTokens?: number;
}

export interface GenerateResult {
  content: any;
  text: string;
  usage: any;
  model: string;
  backend: Backend;
  estCostUSD: number;
  ms: number;
  finishReason?: string;
}

export function modelFor(role: Role) {
  return { model: ROLE_MODEL[role], backend: roleBackend(role) };
}

export async function generate(a: GenerateArgs): Promise<GenerateResult> {
  if (spentUSD >= CAP) throw new Error(`Spend cap reached ($${CAP}); refusing new model calls`);
  const { model, backend } = modelFor(a.role);
  const t0 = Date.now();
  const config: Record<string, unknown> = {};
  if (a.systemInstruction) config.systemInstruction = a.systemInstruction;
  if (a.responseJsonSchema) {
    config.responseMimeType = "application/json";
    config.responseJsonSchema = a.responseJsonSchema;
  } else if (a.json) config.responseMimeType = "application/json";
  if (a.tools) config.tools = a.tools;
  if (a.thinkingLevel && a.role !== "image") config.thinkingConfig = { thinkingLevel: a.thinkingLevel };
  config.maxOutputTokens = Math.min(a.maxOutputTokens ?? 32768, 32768);
  if (a.role === "image") config.responseModalities = ["IMAGE"];

  const res = await withFallback(backend, (b) => client(b).models.generateContent({ model, contents: a.contents as any, config: config as any }));
  const usage = res.usageMetadata ?? {};
  let cost = 0;
  if (a.role === "image") cost = IMAGE_PRICE_USD;
  else {
    const [pin, pout] = PRICES[model] ?? [4, 20];
    const inTok = usage.promptTokenCount ?? 0;
    const outTok = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
    cost = (inTok * pin + outTok * pout) / 1e6;
  }
  spentUSD += cost;
  const cand = res.candidates?.[0];
  return {
    content: cand?.content ?? { role: "model", parts: [] },
    text: (cand?.content?.parts ?? []).filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join(""),
    usage,
    model,
    backend,
    estCostUSD: cost,
    ms: Date.now() - t0,
    finishReason: cand?.finishReason,
  };
}
