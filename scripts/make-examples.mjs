// Generates gallery examples with the real app (real Gemini calls) and saves scene JSON + thumbnail.
// Usage: node scripts/make-examples.mjs <id> <"sample"|"text"> <sampleNameOrPrompt>
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const [id, kind, arg] = process.argv.slice(2);
const BASE = process.env.BASE || "http://localhost:5173";
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.on("pageerror", (e) => console.log(id, "pageerror", e.message));
const t0 = Date.now();
const log = (s) => console.log(`[${id} ${Math.round((Date.now() - t0) / 1000)}s] ${s}`);
await p.goto(`${BASE}/`);
await p.waitForTimeout(1000);
if (kind === "sample") {
  await p.getByRole("button", { name: new RegExp(arg) }).click();
  await p.waitForTimeout(1500);
} else await p.locator("textarea").fill(arg);
await p.getByRole("button", { name: /Start designing/ }).click();
await p.waitForFunction(() => document.querySelectorAll(".left button.card").length >= 3, null, { timeout: 120000 });
await p.waitForTimeout(1500);
await p.locator(".left button.card").first().click();
await p.locator(".left button.card", { hasText: "Recommended" }).click();
await p.getByText("pop-up is ready").waitFor({ timeout: 300000 });
log("ready");
await p.getByRole("button", { name: /Wall art/ }).click().catch(() => log("no solid walls for art"));
await p.getByText("I designed a wall graphic").waitFor({ timeout: 120000 }).catch(() => log("wall art skipped"));
await p.waitForTimeout(2500);
const out = await p.evaluate(() => {
  const st = window.__store.getState();
  st.select(null);
  const c = document.querySelector(".canvas canvas");
  const k = 520 / Math.max(c.width, c.height);
  const t = document.createElement("canvas");
  t.width = Math.round(c.width * k);
  t.height = Math.round(c.height * k);
  const ctx = t.getContext("2d");
  ctx.fillStyle = "#f5f4f1";
  ctx.fillRect(0, 0, t.width, t.height);
  ctx.drawImage(c, 0, 0, t.width, t.height);
  return { scene: { ...st.scene, revision: 0 }, thumb: t.toDataURL("image/jpeg", 0.8) };
});
writeFileSync(`public/examples/${id}.json`, JSON.stringify(out.scene));
writeFileSync(`public/examples/${id}.jpg`, Buffer.from(out.thumb.split(",")[1], "base64"));
log(`saved: ${out.scene.brand.name} · ${out.scene.concept?.name ?? "-"} · ${out.scene.room.template} · journey ${out.scene.journey?.length ?? 0}`);
await b.close();
