import { useEffect, useRef } from "react";
import type { Metrics } from "../core/metrics";
import type { Scene } from "../core/types";
import { defLookup } from "../core/dsl";
import { PRESETS } from "../core/presets";
import { footprintSummary } from "../core/validate";
import { MATERIALS } from "../core/materials";
import { useStore } from "../store";

export const METRIC_ROWS: { key: keyof Metrics; label: string; unit: string; better: "lower" | "higher"; hint: string }[] = [
  { key: "peakCongestion", label: "Peak simulated crowding", unit: "people in 1 m² · Visitor overlap allowed", better: "lower", hint: "Most simulated visitors inside any 1×1 m area at one moment. Visitors may overlap and there is no queue model, so read it as a relative hotspot signal, not a real capacity." },
  { key: "avgRouteLength", label: "Avg. route length", unit: "m", better: "lower", hint: "Walking distance per visitor" },
  { key: "avgVisitTime", label: "Avg. visit time", unit: "s", better: "lower", hint: "Entry to exit, including dwell" },
  { key: "minClearance", label: "Narrowest aisle", unit: "m · target 0.9 m · Project default", better: "higher", hint: "Narrowest corridor width along the simulated routes. 0.9 m is this project's default target, not a regulation; confirm on site." },
  { key: "reachability", label: "Displays reachable by path", unit: "", better: "higher", hint: "Share of display interaction points a walking path reaches from the main entrance" },
  { key: "collisions", label: "Collisions", unit: "", better: "lower", hint: "Overlapping fixtures" },
];

const fmt = (k: keyof Metrics, v: number) => (k === "reachability" ? `${Math.round(v * 100)}%` : String(v));

export function MetricsPanel({ metrics, compare, scene }: { metrics: Metrics; compare?: Metrics | null; scene?: Scene; compareScene?: Scene | null }) {
  return (
    <div style={{ padding: "4px 16px 16px" }}>
      {METRIC_ROWS.map((r) => {
        const v = metrics[r.key] as number;
        const c = compare ? (compare[r.key] as number) : null;
        const diff = c === null ? 0 : c - v;
        const good = diff !== 0 && (r.better === "lower" ? diff < 0 : diff > 0);
        const warn = r.key === "minClearance" ? v < 0.9 : r.key === "collisions" ? v > 0 : r.key === "reachability" ? v < 1 : false;
        return (
          <div className="metric" key={r.key} title={r.hint}>
            <span>
              {r.label} <span className="muted small">{r.unit}</span>
            </span>
            <span>
              <b style={{ color: warn ? "var(--bad)" : undefined }}>{fmt(r.key, v)}</b>
              {c !== null && diff !== 0 && (
                <span className={good ? "delta-good" : "delta-bad"} style={{ marginLeft: 8 }}>
                  → {fmt(r.key, c)}
                </span>
              )}
            </span>
          </div>
        );
      })}
      {scene && <VisitorAssumptions scene={scene} />}
      {metrics.hotspots.length > 0 && scene && (
        <div style={{ marginTop: 14 }}>
          <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
            Busiest spots <span className="muted" style={{ fontWeight: 400 }}>· where simulated visitors spent the most time</span>
          </div>
          {metrics.hotspots.map((h, i) => {
            const names = h.nearbyFixtureIds
              .slice(0, 2)
              .map((id) => {
                const f = scene.fixtures.find((x) => x.id === id);
                return f ? f.label || defLookup(scene, PRESETS).get(f.defId)?.name || id : null;
              })
              .filter(Boolean);
            return (
              <button
                key={i}
                className="small"
                onClick={() => h.nearbyFixtureIds[0] && useStore.getState().highlight(h.nearbyFixtureIds[0])}
                title="Show in 3D"
                style={{ display: "flex", width: "100%", justifyContent: "space-between", padding: "6px 0", border: 0, borderBottom: "1px solid var(--line)", background: "transparent", textAlign: "left", color: "var(--ink)" }}
              >
                <span>
                  {i + 1}. {names.length ? `Around ${names.join(" & ")}` : "Open floor"} <span className="muted">→ show</span>
                </span>
                <span className="muted">up to {h.peak} people</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Inspector({ scene }: { scene: Scene }) {
  const selectedId = useStore((s) => s.selectedId);
  const f = scene.fixtures.find((x) => x.id === selectedId);
  if (!f) return <div className="muted small" style={{ padding: 16 }}>Select a fixture to inspect it. Drag to move · R rotate · D duplicate · L lock · Delete remove.</div>;
  const def = defLookup(scene, PRESETS).get(f.defId);
  const fp = def ? footprintSummary(def) : null;
  return (
    <div style={{ padding: 16 }} className="fade-up">
      <div className="serif" style={{ fontSize: 20 }}>{f.label || def?.name || f.id}</div>
      <div className="muted small" style={{ marginTop: 2 }}>
        {f.id} · {def?.origin === "gemini" ? "Designed by Gemini" : "Preset"} · zone {f.zone}
      </div>
      {fp && (
        <div className="small" style={{ marginTop: 10 }}>
          Footprint {fp.w} × {fp.d} m · height {fp.h} m
        </div>
      )}
      <div className="small" style={{ marginTop: 4 }}>
        Position ({f.position[0].toFixed(2)}, {f.position[1].toFixed(2)}) · rotation {f.rotationY}°
      </div>
      {def && (
        <div className="small muted" style={{ marginTop: 4 }}>
          Materials: {[...new Set(def.parts.map((p) => MATERIALS[p.material]?.label))].join(", ")}
        </div>
      )}
      <div style={{ display: "flex", gap: 6, marginTop: 12, flexWrap: "wrap" }}>
        <button className="btn" onClick={() => useStore.getState().editFixture(f.id, { rotationY: (f.rotationY + 15) % 360 })} disabled={f.locked}>
          Rotate 15°
        </button>
        <button className="btn" onClick={() => useStore.getState().duplicateFixture(f.id)} title="Duplicate (D)">
          Duplicate
        </button>
        <button className={`btn ${f.locked ? "on" : ""}`} onClick={() => useStore.getState().toggleLock(f.id)}>
          {f.locked ? "Locked" : "Lock"}
        </button>
        <button
          className="btn"
          disabled={f.locked || f.zone === "hero"}
          onClick={() => useStore.getState().removeFixture(f.id)}
        >
          Remove
        </button>
      </div>
      {f.userModified && <div className="small muted" style={{ marginTop: 10 }}>Edited by you — the AI will ask before changing it.</div>}
    </div>
  );
}

/** Costs are always logged; they are shown only with ?debug so the product view stays clean. */
const DEBUG = typeof location !== "undefined" && new URLSearchParams(location.search).has("debug");

export function ActivityPanel() {
  const items = useStore((s) => s.activity);
  const busy = useStore((s) => s.busy);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [items.length]);
  const models = items.filter((i) => i.event.kind === "model").map((i) => i.event as Extract<typeof i.event, { kind: "model" }>);
  const tools = items.filter((i) => i.event.kind === "tool").length;
  return (
    <div style={{ padding: "8px 14px 16px" }}>
      {items.length > 0 && (
        <div className="small" style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "4px 0 8px", borderBottom: "1px solid var(--line)" }}>
          <span className="chip model">{models.length} Gemini calls</span>
          <span className="chip">{tools} deterministic checks</span>
          {DEBUG && <span className="chip">${models.reduce((a, b) => a + b.cost, 0).toFixed(2)}</span>}
        </div>
      )}
      {items.length === 0 && <div className="muted small" style={{ padding: 4 }}>Every Gemini call and tool step appears here with its model, timing and cost.</div>}
      {items.map(({ id, event: e }) => (
        <div key={id} className="fade-up" style={{ display: "flex", gap: 10, padding: "9px 0", borderBottom: "1px solid var(--line)" }}>
          <div style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, flex: "none", background: e.kind === "model" ? "var(--blue)" : e.kind === "tool" ? (e.ok ? "var(--ok)" : "var(--bad)") : "var(--muted)" }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 500 }}>
              {e.kind === "tool" ? <span className="mono">{e.title}</span> : e.title}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              {e.kind === "model" && (
                <>
                  <span className="chip model">{e.model}</span>
                  <span className="chip">{(e.ms / 1000).toFixed(1)} s</span>
                  {DEBUG && <span className="chip">${e.cost.toFixed(3)}</span>}
                </>
              )}
            </div>
            {"detail" in e && e.detail && <div className="small muted" style={{ marginTop: 4, lineHeight: 1.45, wordBreak: "break-word" }}>{e.detail}</div>}
          </div>
        </div>
      ))}
      {busy && (
        <div className="small pulse" style={{ padding: "10px 0", color: "var(--blue)" }}>
          {busy}
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

import { DEFAULT_VISITORS } from "../core/rooms";
import type { VisitorProfile } from "../core/types";

function VisitorAssumptions({ scene }: { scene: Scene }) {
  const commit = useStore((s) => s.commit);
  const candidate = useStore((s) => s.candidate);
  const vp: VisitorProfile = scene.visitors ?? DEFAULT_VISITORS;
  const set = (patch: Partial<VisitorProfile>) => commit({ ...scene, visitors: { ...vp, ...patch, source: "user" } });
  const setMix = (key: keyof VisitorProfile["mix"], v: number) => {
    const rest = (Object.keys(vp.mix) as (keyof VisitorProfile["mix"])[]).filter((k) => k !== key);
    const remain = 1 - v;
    const otherSum = rest.reduce((a, k) => a + vp.mix[k], 0) || 1;
    const mix = { ...vp.mix, [key]: v } as VisitorProfile["mix"];
    for (const k of rest) mix[k] = +((vp.mix[k] / otherSum) * remain).toFixed(2);
    set({ mix });
  };
  const rows: [keyof VisitorProfile["mix"], string, string][] = [
    ["browser", "Browsers", "#9AA3B2"],
    ["experiencer", "Experiencers", "#3D6FE0"],
    ["buyer", "Buyers", "#D9822B"],
  ];
  return (
    <div style={{ marginTop: 14, padding: 12, borderRadius: 12, background: "var(--soft)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="small" style={{ fontWeight: 600 }}>Visitor assumptions</span>
        <span className={`chip ${vp.source === "gemini" ? "model" : ""}`}>{vp.source === "gemini" ? "Proposed by Gemini" : vp.source === "user" ? "Edited by you" : "Default"}</span>
      </div>
      {vp.rationale && <div className="small muted" style={{ marginTop: 6, lineHeight: 1.45 }}>{vp.rationale}</div>}
      {rows.map(([k, label, color]) => (
        <label key={k} className="small" style={{ display: "grid", gridTemplateColumns: "92px 1fr 36px", alignItems: "center", gap: 8, marginTop: 8 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: color }} />
            {label}
          </span>
          <input type="range" min={0} max={1} step={0.05} value={vp.mix[k]} disabled={!!candidate} onChange={(e) => setMix(k, +e.target.value)} />
          <span style={{ textAlign: "right" }}>{Math.round(vp.mix[k] * 100)}%</span>
        </label>
      ))}
      <label className="small" style={{ display: "grid", gridTemplateColumns: "92px 1fr 36px", alignItems: "center", gap: 8, marginTop: 8 }}>
        <span>Visitors</span>
        <input type="range" min={5} max={40} step={1} value={vp.visitors} disabled={!!candidate} onChange={(e) => set({ visitors: +e.target.value })} />
        <span style={{ textAlign: "right" }}>{vp.visitors}</span>
      </label>
      <label className="small" style={{ display: "grid", gridTemplateColumns: "92px 1fr 36px", alignItems: "center", gap: 8, marginTop: 8 }}>
        <span>Dwell time</span>
        <input type="range" min={0.6} max={1.6} step={0.05} value={vp.dwellScale} disabled={!!candidate} onChange={(e) => set({ dwellScale: +e.target.value })} />
        <span style={{ textAlign: "right" }}>×{vp.dwellScale.toFixed(1)}</span>
      </label>
      <div className="small muted" style={{ marginTop: 10, lineHeight: 1.45 }}>
        Assumptions, not observed footfall. Everyone enters and leaves through the main entrance, one arrival every 1.5 s, seed 42, A* on a 0.1 m grid with 0.25 m body radius and crowd slowdown. Visitors may overlap; no queue model. Before/after comparisons always reuse the same assumptions.
      </div>
    </div>
  );
}

const STAGE_HINT: Record<string, string> = {
  attract: "Draws people in",
  discover: "Find something new",
  engage: "Do something",
  share: "A moment worth posting",
  convert: "Buy or take home",
};
const STAGE_DOT: Record<string, string> = { attract: "#7C5CFF", discover: "#2F6BFF", engage: "#0E9F8E", share: "#E0732B", convert: "#161616" };

export function JourneyPanel({ scene, onReimagine }: { scene: Scene; onReimagine: () => void }) {
  const selectedId = useStore((s) => s.selectedId);
  const busy = useStore((s) => s.busy);
  const steps = (scene.journey ?? []).filter((j) => scene.fixtures.some((f) => f.id === j.fixtureId));
  return (
    <div style={{ padding: 16 }}>
      {scene.concept ? (
        <div style={{ marginBottom: 14 }}>
          <div className="small muted" style={{ textTransform: "uppercase", letterSpacing: "0.08em" }}>Experience concept</div>
          <div className="serif" style={{ fontSize: 22, marginTop: 4 }}>{scene.concept.name}</div>
          <div className="small" style={{ marginTop: 6, lineHeight: 1.5 }}>
            <b style={{ fontWeight: 600 }}>Why visit · </b>
            {scene.concept.whyVisit}
          </div>
          <div className="small" style={{ marginTop: 4, lineHeight: 1.5 }}>
            <b style={{ fontWeight: 600 }}>Signature · </b>
            {scene.concept.signatureExperience}
          </div>
        </div>
      ) : null}
      {steps.length ? (
        <>
          <div className="small" style={{ fontWeight: 600, marginBottom: 8 }}>Visitor journey</div>
          <div style={{ display: "grid", gap: 6 }}>
            {steps.map((st, i) => {
              const f = scene.fixtures.find((x) => x.id === st.fixtureId);
              const sel = selectedId === st.fixtureId;
              return (
                <button
                  key={i}
                  onClick={() => useStore.getState().highlight(st.fixtureId)}
                  style={{ textAlign: "left", display: "grid", gridTemplateColumns: "26px 1fr", gap: 10, border: `1px solid ${sel ? "var(--ink)" : "var(--line)"}`, borderRadius: 12, padding: "10px 12px", background: "var(--panel)" }}
                >
                  <span style={{ width: 24, height: 24, borderRadius: 12, background: STAGE_DOT[st.stage], color: "#fff", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 600 }}>{i + 1}</span>
                  <span>
                    <span className="small muted" style={{ textTransform: "uppercase", letterSpacing: "0.06em" }}>
                      {st.stage} · {STAGE_HINT[st.stage]}
                      {st.optional ? " · optional" : ""}
                    </span>
                    <span style={{ display: "block", fontSize: 13.5, fontWeight: 600, marginTop: 2 }}>{st.title}</span>
                    <span className="small" style={{ display: "block", marginTop: 2, lineHeight: 1.45 }}>{st.activity}</span>
                    <span className="small muted" style={{ display: "block", marginTop: 4 }}>
                      at {f?.label || f?.id} · ~{st.dwellSeconds}s assumed
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="small muted" style={{ marginTop: 10, lineHeight: 1.5 }}>
            Experiencers in the simulation follow this journey in order; optional steps are taken by about 70%. Dwell times are assumptions.
          </div>
        </>
      ) : (
        <div className="small muted" style={{ lineHeight: 1.55 }}>
          This layout has no visitor journey yet. Ask Gemini to turn it into an experience: a reason to visit, something to do, a moment to share.
        </div>
      )}
      <button className="btn" style={{ marginTop: 14 }} disabled={!!busy} onClick={onReimagine}>
        ✦ Reimagine as an experience
      </button>
    </div>
  );
}
