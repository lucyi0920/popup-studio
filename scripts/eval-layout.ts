/**
 * Layout eval: runs N layout generations on the AURA sample brief and reports
 * validity before/after self-repair, nudge usage, latency and estimated cost.
 * Usage: npx tsx --env-file=.env scripts/eval-layout.ts [N] [THINKING]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { generate } from "../server/models";
import { generateLayout } from "../src/ai/layout";
import { makeRoom } from "../src/core/rooms";
import { BOTTLE_PROFILES } from "../src/core/presets";
import { SAMPLE_BRIEFS } from "../src/core/samples";

const N = Number(process.argv[2] || 1);
const thinking = (process.argv[3] || "HIGH") as "LOW" | "MEDIUM" | "HIGH";
const sample = SAMPLE_BRIEFS.aura;

const rows: any[] = [];
for (let i = 0; i < N; i++) {
  const t0 = Date.now();
  try {
    const r = await generateLayout({
      call: (a) => generate(a as any),
      brief: sample.brief,
      brand: sample.brand,
      room: makeRoom("boutique"),
      profiles: BOTTLE_PROFILES,
      thinkingLevel: thinking,
      onActivity: (e) => console.log(`  [${i + 1}] ${e.kind}: ${e.title}${"detail" in e && e.detail ? " — " + e.detail : ""}${e.kind === "model" ? ` (${(e.ms / 1000).toFixed(1)}s, $${e.cost.toFixed(3)})` : ""}`),
    });
    rows.push({
      run: i + 1,
      validFirst: r.issuesPerAttempt[0] === 0,
      validAfterRepair: r.issuesPerAttempt.at(-1) === 0,
      repairs: r.attempts - 1,
      nudged: r.nudged.length,
      finalValid: r.finalIssues.length === 0,
      fixtures: r.scene.fixtures.length,
      signature: r.scene.defs.map((d) => `${d.id}(${d.parts.length}p)`).join(" "),
      seconds: +((Date.now() - t0) / 1000).toFixed(1),
      cost: +r.totalCost.toFixed(3),
    });
    mkdirSync("eval/raw", { recursive: true });
    writeFileSync(`eval/raw/layout-${Date.now()}.json`, JSON.stringify({ rationale: r.rationale, scene: r.scene, issues: r.finalIssues, rawTexts: r.rawTexts }, null, 2));
  } catch (e: any) {
    rows.push({ run: i + 1, error: String(e?.message ?? e).slice(0, 160) });
  }
}
console.table(rows);
const ok = rows.filter((r) => !r.error);
const pct = (f: (r: any) => boolean) => (ok.length ? Math.round((ok.filter(f).length / ok.length) * 100) : 0);
const p = (xs: number[], q: number) => xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))];
const summary = {
  runs: rows.length,
  errors: rows.length - ok.length,
  validFirstTry: pct((r) => r.validFirst),
  validAfterRepair: pct((r) => r.validAfterRepair),
  finalValid: pct((r) => r.finalValid),
  nudgeUsed: pct((r) => r.nudged > 0),
  avgRepairs: ok.length ? +(ok.reduce((s, r) => s + r.repairs, 0) / ok.length).toFixed(2) : 0,
  p50s: ok.length ? p(ok.map((r) => r.seconds), 0.5) : 0,
  p90s: ok.length ? p(ok.map((r) => r.seconds), 0.9) : 0,
  totalCost: +ok.reduce((s, r) => s + r.cost, 0).toFixed(3),
};
console.log(summary);
mkdirSync("eval", { recursive: true });
writeFileSync(
  "eval/results.md",
  `# Layout eval\n\nModel role: design (${process.env.MODEL_DESIGN}), thinking ${thinking}, AURA brief, boutique room, ${new Date().toISOString()}\n\n| metric | value |\n|---|---|\n${Object.entries(summary)
    .map(([k, v]) => `| ${k} | ${v} |`)
    .join("\n")}\n\n| run | valid 1st | valid after repair | repairs | nudged | fixtures | signature | s | $ |\n|---|---|---|---|---|---|---|---|---|\n${ok
    .map((r) => `| ${r.run} | ${r.validFirst} | ${r.validAfterRepair} | ${r.repairs} | ${r.nudged} | ${r.fixtures} | ${r.signature} | ${r.seconds} | ${r.cost} |`)
    .join("\n")}\n`,
);
