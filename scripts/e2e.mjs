// Drives the local app in system Chrome. Usage: node scripts/e2e.mjs <scenario> <outdir>
import { chromium } from "playwright-core";
const [scenario = "agent", out = "/tmp"] = process.argv.slice(2);
const BASE = process.env.BASE || "http://localhost:5173";
const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text().slice(0, 200)));
page.on("pageerror", (e) => console.log("pageerror:", e.message.slice(0, 200)));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const t0 = Date.now();
const el = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}`);
if (scenario === "agent") {
  await page.goto(`${BASE}/?demo`);
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Fix the congestion" }).click();
  el("clicked fix");
  await page.getByRole("button", { name: "Approve", exact: true }).waitFor({ timeout: 240000 }).catch(() => el("no proposal"));
  el("proposal ready");
  await page.waitForTimeout(1500);
  await shot("agent-proposal");
  await page.getByRole("button", { name: "Gemini activity" }).click();
  await page.waitForTimeout(500);
  await shot("agent-activity");
}
if (scenario === "flow") {
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: /niche fragrance/ }).click();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /Start designing/ }).click();
  el("started");
  await page.waitForSelector("text=Recommended", { timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelectorAll(".left button.card").length >= 3, null, { timeout: 120000 });
  el("styles shown");
  await page.waitForTimeout(12000);
  await shot("flow-styles");
  await page.locator(".left button.card").first().click();
  el("style picked");
  await page.waitForSelector("text=Recommended", { timeout: 30000 });
  await page.locator(".left button.card", { hasText: "Recommended" }).click();
  el("template picked");
  await page.waitForSelector("text=pop-up is ready", { timeout: 300000 }).catch(() => el("no layout msg"));
  el("layout done");
  await page.waitForTimeout(2500);
  await shot("flow-layout");
}
if (scenario === "render") {
  await page.goto(`${BASE}/?demo`);
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Render for client" }).click();
  await page.waitForSelector("text=Client concept visualisation", { timeout: 120000 }).catch(() => el("no render"));
  el("render done");
  await page.waitForTimeout(1000);
  await shot("render");
}
if (scenario === "rebrand") {
  await page.goto(`${BASE}/?demo`);
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const st = window.__store.getState();
    st.commit({ ...st.scene, fixtures: st.scene.fixtures.map((f) => (f.zone === "checkout" ? { ...f, locked: true } : f)) });
  });
  await page.getByRole("button", { name: /Rebrand for/ }).click();
  el("clicked rebrand");
  await page.getByRole("button", { name: "Approve", exact: true }).waitFor({ timeout: 300000 }).catch(() => el("no proposal"));
  el("proposal");
  await page.waitForTimeout(2000);
  await shot("rebrand-after");
  await page.getByRole("button", { name: "Approve" }).click();
  await page.waitForTimeout(1500);
  await shot("rebrand-approved");
  const locked = await page.evaluate(() => window.__store.getState().scene.fixtures.filter((f) => f.locked).map((f) => [f.id, f.position]));
  console.log("locked after:", JSON.stringify(locked));
}
if (scenario === "bottleneck") {
  await page.goto(`${BASE}/?demo`);
  await page.waitForTimeout(2500);
  // user drags the tester table toward the entrance, creating a bottleneck
  await page.evaluate(() => {
    const st = window.__store.getState();
    st.commit({ ...st.scene, fixtures: st.scene.fixtures.map((f) => (f.zone === "scent-bar" ? { ...f, position: [3.2, 4.3], rotationY: 0, userModified: true } : f)) });
  });
  await page.getByRole("button", { name: "Metrics" }).click();
  await page.waitForTimeout(800);
  await shot("bottleneck-before");
  await page.getByRole("button", { name: "Fix the congestion" }).click();
  await page.getByRole("button", { name: "Approve", exact: true }).waitFor({ timeout: 300000 }).catch(() => el("no proposal"));
  el("proposal");
  await page.getByRole("button", { name: "Metrics" }).click();
  await page.waitForTimeout(1500);
  await shot("bottleneck-after");
  const txt = await page.locator(".left").innerText();
  console.log(txt.slice(-900));
}
if (scenario === "walls") {
  await page.goto(`${BASE}/?demo&sim`);
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Metrics" }).click();
  await shot("walls-closed");
  for (const n of [/^Left/, /^Right/, /^Front/]) await page.getByRole("button", { name: n }).click();
  await page.waitForTimeout(2500);
  await shot("walls-open");
}
if (scenario === "keys") {
  await page.goto(`${BASE}/?demo`);
  await page.waitForTimeout(2500);
  const ZONE = process.env.ZONE || "scent-bar";
  const get = () => page.evaluate((z) => { const f = window.__store.getState().scene.fixtures.find((x) => x.zone === z); return f && { rot: f.rotationY, locked: f.locked, mod: f.userModified, n: window.__store.getState().scene.fixtures.length }; }, ZONE);
  await page.evaluate((z) => window.__store.getState().select(window.__store.getState().scene.fixtures.find((x) => x.zone === z).id), ZONE);
  const a = await get();
  await page.keyboard.press("d");
  const dup = await page.evaluate(() => ({ n: window.__store.getState().scene.fixtures.length, selected: window.__store.getState().selectedId }));
  console.log("after D:", JSON.stringify(dup));
  await page.keyboard.press("Meta+z");
  await page.evaluate((z) => window.__store.getState().select(window.__store.getState().scene.fixtures.find((x) => x.zone === z).id), ZONE);
  await page.keyboard.press("r");
  const b = await get();
  await page.keyboard.press("l");
  const c = await get();
  await page.keyboard.press("Delete");
  const d = await get();
  await page.keyboard.press("l");
  await page.keyboard.press("Delete");
  const e = await get();
  await page.keyboard.press("Meta+z");
  const f = await get();
  console.log(JSON.stringify({ start: a, afterR: b, afterLock: c, deleteWhileLocked: d, deleteUnlocked: e ?? "removed", undo: f }));
}
if (scenario === "compare") {
  await page.goto(`${BASE}/?demo`);
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const st = window.__store.getState();
    st.commit({ ...st.scene, fixtures: st.scene.fixtures.map((f) => (f.zone === "scent-bar" ? { ...f, position: [3.2, 4.3], rotationY: 0, userModified: true } : f)) });
  });
  await page.getByRole("button", { name: "Fix the congestion" }).first().click();
  await page.getByRole("button", { name: "Approve", exact: true }).first().waitFor({ timeout: 300000 });
  el("proposal");
  await page.waitForTimeout(1500);
  await shot("compare-after");
  await page.locator(".canvas").getByRole("button", { name: "Discard" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Review again" }).click();
  await page.waitForTimeout(1200);
  await shot("compare-reopened");
  const open = await page.evaluate(() => !!window.__store.getState().candidate);
  console.log("reopened candidate:", open);
  await page.locator(".canvas").getByRole("button", { name: "Discard" }).click();
  await page.evaluate(() => window.__store.getState().select(window.__store.getState().scene.fixtures.find((x) => x.zone === "hero").id));
  await page.waitForTimeout(800);
  await shot("toolbar");
}
await browser.close();
