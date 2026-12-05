import type { Caller, CallResult } from "./layout";

export const callGemini: Caller = async (args) => {
  const r = await fetch("/api/gemini", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const body = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
  return body as CallResult;
};

export async function generateImage(prompt: string, images: { mimeType: string; data: string }[] = []) {
  const r = await fetch("/api/image", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, images }) });
  const body = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
  return body as { mimeType: string; data: string; model: string; ms: number; estCostUSD: number };
}

export interface InlineImage {
  mimeType: string;
  data: string; // base64
  url: string; // object/data URL for display
}

/** Load an image (URL or File), downscale to maxSide, return base64 JPEG. */
export async function toInline(src: string | File, maxSide = 768): Promise<InlineImage> {
  const url = typeof src === "string" ? src : URL.createObjectURL(src);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  const k = Math.min(1, maxSide / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const dataUrl = c.toDataURL("image/jpeg", 0.85);
  return { mimeType: "image/jpeg", data: dataUrl.split(",")[1], url: dataUrl };
}

export const imagePart = (i: { mimeType: string; data: string }) => ({ inlineData: { mimeType: i.mimeType, data: i.data } });

export function parseJson<T = any>(text: string): T {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  return JSON.parse(t);
}
