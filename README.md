# Pop-up Studio

**A spatial creative director powered by Gemini 4.** It reads your brand, designs the space, proves the layout works by simulating real visitors, and then improves it on its own.

Small beauty and fragrance brands spend weeks and agency fees just to *see* a pop-up. Pop-up Studio turns a one-line brief and a moodboard into an editable 3D store. Every change, whether you make it by hand or Gemini makes it, is checked against real geometry and a seeded visitor simulation.

- **Live app:** https://popup-studio-8147406614.asia-southeast1.run.app
- **Demo video:** https://youtu.be/tJ35AaQtmdE

---

## What it does

1. **Understand.** You type a short prompt and add a moodboard (look & feel images) and a product photo, or just the sentence. Gemini 4 infers the brief, states its assumptions, and asks only two questions: an **experience concept** (why people come, what they do, the signature moment; shown as live Nano Banana image cards) and space type. The space templates are based on real Singapore pop-up formats: a 30 m² mall boutique, a 60 m² shophouse, and an atrium island.
2. **Design the experience.** Gemini 4 extracts a brand design system, reads the product photo into a 3D bottle silhouette, and turns the concept into a **customer journey** (Attract → Discover → Engage → Share → Convert) where every step is anchored to a real fixture, with an activity and an assumed dwell time. It then places every fixture with real coordinates and invents 1–2 **signature fixtures** in a parametric DSL. The DSL is data, not code: lathe, extrude, arch, rounded box and so on, each with a size limit.
3. **Verify.** A deterministic validator checks bounds, overlaps, entrance clearance, wall mounting and DSL limits. Gemini repairs its own layout from the validator's messages, up to 2 rounds. A bounded nudge is the last resort, and any issue that remains is shown, never hidden.
4. **Simulate.** Seeded visitors (browsers, experiencers, buyers; mix proposed by Gemini, editable) enter through the main entrance and walk the real floor plan on an A* occupancy grid. They have a 0.25 m body radius, dwell, and slow down in crowds. **Experiencers follow the designed journey**, so changing the concept changes behaviour, not just colours. You can watch the routes, visitors and a time-aggregated heatmap.
5. **Improve.** Ask *"Fix the congestion"*. A Gemini 4 agent uses **function calling** to run what-if simulations on copies of the layout, looks at rendered views, and proposes a patch with **measured** before/after metrics (same seed, same visitors). You approve or discard. Locked fixtures are never touched, and fixtures you edited by hand are flagged for approval.
6. **Reimagine / rebrand.** "Reimagine as an experience" turns a functional layout into a concept with a journey, re-validated and re-simulated before you approve it. Rebrand switches to a contrasting brand. The room and your locked fixtures stay, and the layout, signature pieces and materials are redesigned.
7. **Render & walls.** Nano Banana turns the verified 3D layout into client-ready concept images (shopfront, 3/4 and plan views, each next to its 3D source), and designs brand wall graphics that are printed onto the solid walls in 3D (or uses your own image).
8. **Explore without waiting.** Three finished demos (AURA, FORMULA 01, BLOOM) were generated with the app itself and open instantly; your own designs are kept in the browser.

You can drag, rotate (R), lock (L), delete, undo and redo at any time, and every change re-runs the simulation.

## How Pop-up Studio uses Gemini 4

| Step | Model | Gemini features |
|---|---|---|
| Brief + moodboard understanding | `gemini-4-hydrogen` | Multimodal input (4 images + product photo), JSON mode, `thinking_level: LOW` |
| Brand design system | `gemini-4-neon` | Multimodal, JSON mode validated with Zod and retried |
| Product photo → 3D lathe silhouette | `gemini-4-neon` | Image understanding to spatial geometry in metres |
| Layout + signature fixtures | `gemini-4-neon` | Spatial reasoning with real coordinates; **self-repair loop** driven by validator feedback in multi-turn `contents` |
| Layout optimisation agent | `gemini-4-neon` | **Function calling** (`run_simulation`, `render_view`, `propose_patch`), image parts in tool results, `thoughtSignature` preserved by sending back the full model `content` each turn, tool and simulation budgets |
| Style cards, client render | `gemini-nano-banana-2.1` | Text-to-image; image-to-image from the 3D screenshot |

The **Gemini activity** panel shows every call live: model, tool and latency (per-call cost is logged too). You can see which step is AI and which is deterministic.

**Division of labour:** Gemini decides *what* and *why*: intent, style, placement ideas, hypotheses, trade-offs. Deterministic TypeScript decides *whether it's true*: geometry, collisions, pathfinding, simulation, metrics and cost. Gemini never computes a metric. It calls a tool and quotes the result.

## Google Cloud

- **Vertex AI** (Gemini API) for Nano Banana image generation. Text roles can use Vertex or the Gemini API through a per-role env switch. The server falls back across backends automatically when a shared quota returns 429.
- **Cloud Run** (`asia-southeast1`) serves the app and a thin, stateless API proxy that holds the keys and enforces a spend cap.
- **Secret Manager** stores the Gemini API key. Cloud Build handles source deploys.

## Architecture

```
Browser (React + three.js / R3F)
 ├─ UI: chat · 3D workspace · metrics · Gemini activity
 ├─ core/ (pure TS, unit-tested): scene schema, DSL, OBB/SAT geometry, validator,
 │        patch ops, occupancy grid + A*, seeded simulation, metrics
 └─ ai/ : discovery, brand, silhouette, layout (+ self-repair), agent loop (tools run in the browser)
            │  POST /api/gemini, /api/image
Cloud Run (Express) ── role → model/backend map, spend guard, 429 fallback
            ├─ Vertex AI (Nano Banana, Gemini)
            └─ Gemini API (Gemini 4 Hydrogen / Neon)
```

The agent's tools run client-side. `render_view` captures the real WebGL canvas, and `run_simulation` uses the same engine as the UI, so the numbers Gemini sees are the numbers you see.

## The hard parts and how they were verified

- **Rotated-fixture geometry.** OBB footprints come from arbitrary DSL parts, and overlap uses the separating-axis theorem with a minimum-translation vector. Wall mounting and the entrance keep-clear zone are validated too.
- **Navigation.** A 0.1 m grid with obstacles inflated by the body radius, 8-neighbour A* with no corner cutting, string-pulled paths, interaction anchors with fallback, and an aisle-width metric from a distance transform.
- **Simulation and metrics.** Peak congestion is the most visitors inside any 1 × 1 m window at one moment. It is computed from the same trace that drives the animation.
- **Generative reliability.** Gemini's layouts must pass the validator before they are shown.

**Tests:** `npm test` runs 12 Vitest tests: SAT overlap including rotation and touching, validation codes, nudge respecting locks, A* correctness and no corner cutting, unreachable detection, simulation determinism (same seed gives the same metrics), and the patch lock and approval rules.

**Layout eval:** `npx tsx --env-file=.env scripts/eval-layout.ts 5 LOW` runs the real Gemini layout pipeline repeatedly and writes [`eval/results.md`](eval/results.md):

| Metric (5 runs, `gemini-4-neon`, thinking LOW, AURA brief, 30 m² boutique) | Result |
|---|---|
| Valid on first try (no repair needed) | **5 / 5** |
| Valid after self-repair | 5 / 5 |
| Deterministic nudge needed | 0 / 5 |
| Latency p50 / p90 | 42 s / 50 s |
| Cost per layout | ~US$0.09 |

Lesson learned: the first version forced a strict, deeply nested `responseSchema`. The decoder either rejected it ("too many states") or produced degenerate output (empty arrays, runaway numbers), and 0 of 3 attempts were valid. Switching to JSON mode, with the target type given in the prompt and correctness enforced by the app's own validator plus Gemini's self-repair loop, fixed it. After that, 5 of 5 were valid on the first try. HIGH thinking took 2–3× longer (74–124 s) and was no more valid than LOW on this task.

**Agent check (end-to-end, real Gemini):** the tester table was dragged into the entrance path and Gemini was asked to "Fix the congestion". Gemini ran 3 `run_simulation` experiments and proposed moving the scent bar to the right wall. Measured peak congestion fell from **13 to 9** and average route from 20.7 m to 18.9 m, with reachability unchanged at 100%. On the untouched layout, the narrowest aisle widened from 0.6 m to 0.9 m.

**End-to-end:** `node scripts/e2e.mjs <flow|agent|rebrand|render>` drives the real app in Chrome and screenshots each step.

## Honest limits

- Visitor behaviour (mix, dwell, speed) is assumed, not observed footfall. Visitors can overlap, and there is no queue model. This is a planning aid, not a safety or compliance tool.
- No price estimates are shown: without verified supplier data, a number would be invented.
- Concept renders are visualisations. The 3D scene and its metrics are the source of truth.
- Sample brands (AURA, FORMULA 01) and their imagery are fictional and were generated with Nano Banana.

## What's next

- **Venue and supplier partnerships:** real rental rates for malls and atriums, and verified prices for fixtures, so the plan can carry a budget that is sourced, not guessed.
- **Floor-plan import** for real venues, and **queue / capacity modelling** for experience stations.

## Run locally

```bash
npm install
cp .env.example .env     # fill GEMINI_API_KEY and/or GOOGLE_CLOUD_PROJECT
npm run server           # API on :8080
npm run dev              # app on :5173
npm test
```

## Deploy

```bash
gcloud run deploy popup-studio --source . --region asia-southeast1 --allow-unauthenticated \
  --set-env-vars GOOGLE_CLOUD_PROJECT=<project>,GOOGLE_CLOUD_LOCATION=global,BACKEND_CHAT=studio,BACKEND_DESIGN=studio,BACKEND_AGENT=studio \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest
```

## License

MIT
