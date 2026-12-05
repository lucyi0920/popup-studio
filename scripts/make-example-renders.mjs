// Pre-generates the client renders for a bundled example (real Nano Banana calls) so the demo opens them instantly.
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const id = process.argv[2];
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto("http://localhost:5173/");
await p.waitForTimeout(1000);
await p.locator("button.card", { hasText: id === "aura" ? "AURA" : id === "formula01" ? "FORMULA 01" : "BLOOM" }).first().click();
await p.waitForTimeout(3000);
await p.getByRole("button", { name: "Render for client" }).first().click();
await p.waitForFunction(() => window.__store.getState().renderView?.items?.length >= 3, null, { timeout: 180000 });
const items = await p.evaluate(() => window.__store.getState().renderView.items);
const keys = ["iso", "front", "top"];
items.forEach((it, i) => {
  writeFileSync(`public/examples/${id}-render-${keys[i]}.jpg`, Buffer.from(it.img.split(",")[1], "base64"));
  writeFileSync(`public/examples/${id}-src-${keys[i]}.jpg`, Buffer.from(it.src.split(",")[1], "base64"));
});
console.log(id, "saved", items.map((x) => x.label).join(", "));
await b.close();
