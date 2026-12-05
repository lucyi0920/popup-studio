/**
 * Generates the fictional sample-brand assets (moodboards + hero product photos) with Nano Banana.
 * Usage: npx tsx --env-file=.env scripts/gen-assets.ts
 */
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { generate } from "../server/models";

const STYLE = "editorial photograph, natural light, high detail, no text, no logos, no watermark";

const JOBS: { out: string; prompt: string }[] = [
  // AURA — warm sculptural niche fragrance
  { out: "public/brands/aura/mood-1.jpg", prompt: `Close-up of honed travertine stone and brushed brass detail, warm ivory and amber tones, soft shadow, ${STYLE}` },
  { out: "public/brands/aura/mood-2.jpg", prompt: `Minimal gallery interior with sculptural plaster forms and an arched niche, warm afternoon light, ivory walls, oak floor, ${STYLE}` },
  { out: "public/brands/aura/mood-3.jpg", prompt: `Linen drapery and dried amber botanicals on a turned oak plinth, warm muted palette, ${STYLE}` },
  { out: "public/brands/aura/mood-4.jpg", prompt: `Abstract still life of a glass sphere casting amber light on travertine, quiet luxury, ${STYLE}` },
  {
    out: "public/brands/aura/product.jpg",
    prompt: `Studio product photo of a niche perfume bottle: heavy clear glass flacon with softly rounded shoulders, pale amber liquid, brushed brass round cap, standing upright, front view, plain warm-white seamless background, centred, ${STYLE}`,
  },
  // FORMULA 01 — clinical futuristic skincare
  { out: "public/brands/formula01/mood-1.jpg", prompt: `Polished chrome and frosted acrylic laboratory surfaces, cool white light, a single cobalt blue accent, ${STYLE}` },
  { out: "public/brands/formula01/mood-2.jpg", prompt: `Futuristic clinical skincare lab interior, repeated modular white benches, linear ceiling light strips, cobalt blue wall, ${STYLE}` },
  { out: "public/brands/formula01/mood-3.jpg", prompt: `Macro of clear serum droplets on frosted glass with cobalt blue reflection, precise, clean, ${STYLE}` },
  { out: "public/brands/formula01/mood-4.jpg", prompt: `Grid of identical glass vials in a chrome rack, micro-concrete background, cool palette, ${STYLE}` },
  {
    out: "public/brands/formula01/product.jpg",
    prompt: `Studio product photo of a clinical skincare serum bottle: slim cylindrical frosted glass bottle with a cobalt blue dropper cap, standing upright, front view, plain light-grey seamless background, centred, ${STYLE}`,
  },
];

await Promise.all(
  JOBS.map(async (j) => {
    if (existsSync(j.out)) return console.log("skip", j.out);
    mkdirSync(j.out.split("/").slice(0, -1).join("/"), { recursive: true });
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const r = await generate({ role: "image", contents: [{ role: "user", parts: [{ text: j.prompt }] }] });
        const img = (r.content.parts ?? []).find((p: any) => p.inlineData?.data);
        if (!img) throw new Error("no image part");
        writeFileSync(j.out, Buffer.from(img.inlineData.data, "base64"));
        console.log("ok", j.out, img.inlineData.mimeType, `${(r.ms / 1000).toFixed(1)}s`);
        return;
      } catch (e: any) {
        console.log("retry", j.out, attempt, String(e?.message ?? e).slice(0, 120));
        await new Promise((res) => setTimeout(res, 2000 * attempt));
      }
    }
    console.log("FAILED", j.out);
  }),
);
