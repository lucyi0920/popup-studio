import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generate, modelFor, spend, type Role } from "./models";

const app = express();
app.use(express.json({ limit: "15mb" }));

const ROLES: Role[] = ["chat", "design", "agent", "image"];
const LEVELS = ["LOW", "MEDIUM", "HIGH"];

app.post("/api/gemini", async (req, res) => {
  const b = req.body ?? {};
  if (!ROLES.includes(b.role) || b.role === "image") return res.status(400).json({ error: "invalid role" });
  if (!Array.isArray(b.contents) || b.contents.length === 0) return res.status(400).json({ error: "contents required" });
  try {
    const r = await generate({
      role: b.role,
      contents: b.contents,
      systemInstruction: typeof b.systemInstruction === "string" ? b.systemInstruction : undefined,
      responseJsonSchema: b.responseJsonSchema,
      json: !!b.json,
      tools: Array.isArray(b.tools) ? b.tools : undefined,
      thinkingLevel: LEVELS.includes(b.thinkingLevel) ? b.thinkingLevel : undefined,
      maxOutputTokens: Number.isFinite(b.maxOutputTokens) ? b.maxOutputTokens : undefined,
    });
    res.json(r);
  } catch (e: any) {
    console.error("gemini error", b.role, String(e?.message ?? e).slice(0, 300));
    res.status(502).json({ error: String(e?.message ?? e).slice(0, 500) });
  }
});

app.post("/api/image", async (req, res) => {
  const { prompt, images } = req.body ?? {};
  if (typeof prompt !== "string" || !prompt.trim()) return res.status(400).json({ error: "prompt required" });
  const parts: any[] = [];
  for (const im of Array.isArray(images) ? images.slice(0, 4) : []) {
    if (im?.data && im?.mimeType) parts.push({ inlineData: { mimeType: im.mimeType, data: im.data } });
  }
  parts.push({ text: prompt });
  try {
    const r = await generate({ role: "image", contents: [{ role: "user", parts }] });
    const img = (r.content.parts ?? []).find((p: any) => p.inlineData?.data);
    if (!img) return res.status(502).json({ error: "model returned no image" });
    res.json({ mimeType: img.inlineData.mimeType, data: img.inlineData.data, model: r.model, ms: r.ms, estCostUSD: r.estCostUSD });
  } catch (e: any) {
    console.error("image error", String(e?.message ?? e).slice(0, 300));
    res.status(502).json({ error: String(e?.message ?? e).slice(0, 500) });
  }
});

let healthCache: { at: number; body: unknown } | null = null;
app.get("/api/health", async (req, res) => {
  const deep = req.query.deep === "1";
  if (!deep) return res.json({ ok: true, roles: Object.fromEntries(ROLES.map((r) => [r, modelFor(r)])), spentUSD: +spend().toFixed(3) });
  if (healthCache && Date.now() - healthCache.at < 60_000) return res.json(healthCache.body);
  const results: Record<string, unknown> = {};
  await Promise.all(
    (["chat", "design", "agent"] as Role[]).map(async (role) => {
      try {
        const r = await generate({ role, contents: [{ role: "user", parts: [{ text: "Reply with exactly: OK" }] }], thinkingLevel: "LOW", maxOutputTokens: 256 });
        results[role] = { ok: r.text.trim().startsWith("OK"), model: r.model, backend: r.backend, ms: r.ms };
      } catch (e: any) {
        results[role] = { ok: false, ...modelFor(role), error: String(e?.message ?? e).slice(0, 160) };
      }
    }),
  );
  const body = { ok: Object.values(results).every((r: any) => r.ok), results, spentUSD: +spend().toFixed(3) };
  healthCache = { at: Date.now(), body };
  res.json(body);
});

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, "../dist");
app.use(express.static(dist, { maxAge: "1h", index: false }));
app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));

const port = Number(process.env.PORT || 8080);
app.listen(port, () => console.log(`Pop-up Studio server on :${port}`));
