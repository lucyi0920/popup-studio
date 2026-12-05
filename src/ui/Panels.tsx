import { useEffect, useRef } from "react";
import type { Metrics } from "../core/metrics";
import type { Scene } from "../core/types";
import { defLookup } from "../core/dsl";
import { PRESETS } from "../core/presets";
import { footprintSummary, poseIsLegal } from "../core/validate";
import { MATERIALS } from "../core/materials";
import { useStore } from "../store";
import { estimate } from "../core/cost";

export const METRIC_ROWS: { key: keyof Metrics; label: string; unit: string; better: "lower" | "higher"; hint: string }[] = [
  { key: "peakCongestion", label: "Peak congestion", unit: "people / m²", better: "lower", hint: "Most visitors inside any 1×1 m area at one moment" },
  { key: "avgRouteLength", label: "Avg. route length", unit: "m", better: "lower", hint: "Walking distance per visitor" },
  { key: "avgVisitTime", label: "Avg. visit time", unit: "s", better: "lower", hint: "Entry to exit, including dwell" },
  { key: "minClearance", label: "Narrowest aisle", unit: "m", better: "higher", hint: "Target ≥ 0.9 m along visitor routes" },
  { key: "reachability", label: "Reachable displays", unit: "", better: "higher", hint: "Share of interaction points reachable from the entrance" },
  { key: "collisions", label: "Collisions", unit: "", better: "lower", hint: "Overlapping fixtures" },
];

const fmt = (k: keyof Metrics, v: number) => (k === "reachability" ? `${Math.round(v * 100)}%` : String(v));

export function MetricsPanel({ metrics, compare, scene, compareScene }: { metrics: Metrics; compare?: Metrics | null; scene?: Scene; compareScene?: Scene | null }) {
  const est = scene ? estimate(scene) : null;
  const est2 = compareScene ? estimate(compareScene) : null;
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
      <div className="muted small" style={{ marginTop: 12, lineHeight: 1.5 }}>
        Simulated: 20 visitors (60% explorers, 40% buyers), one every 1.5 s, seed 42, grid A* with 0.25 m body radius and density slowdown.
        Assumptions, not observed footfall. Visitors may overlap; no queue model.
      </div>
      {est && (
        <details style={{ marginTop: 14 }}>
          <summary className="metric" style={{ cursor: "pointer", listStyle: "none" }}>
            <span>
              Fixture estimate <span className="muted small">SGD</span>
            </span>
            <span>
              <b>S${est.total.toLocaleString()}</b>
              {est2 && est2.total !== est.total && <span className="muted" style={{ marginLeft: 8 }}>→ S${est2.total.toLocaleString()}</span>}
            </span>
          </summary>
          {est.lines.map((l) => (
            <div key={l.id} className="small" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}>
              <span>
                {l.name} <span className="muted">· {l.basis}</span>
              </span>
              <span>S${l.sgd}</span>
            </div>
          ))}
          <div className="small muted" style={{ marginTop: 6 }}>Indicative estimate only: excludes rent, labour, delivery and GST. Custom pieces are priced by envelope volume × material rate.</div>
        </details>
      )}
      {metrics.hotspots.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
            Hotspots
          </div>
          {metrics.hotspots.map((h, i) => (
            <div key={i} className="small muted" style={{ padding: "3px 0" }}>
              ({h.center[0]}, {h.center[1]}) · peak {h.peak} · {h.personSeconds} person·s · near {h.nearbyFixtureIds.join(", ") || "—"}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Inspector({ scene }: { scene: Scene }) {
  const selectedId = useStore((s) => s.selectedId);
  const commit = useStore((s) => s.commit);
  const f = scene.fixtures.find((x) => x.id === selectedId);
  if (!f) return <div className="muted small" style={{ padding: 16 }}>Select a fixture to inspect it. Drag to move · R rotate · L lock · Delete remove.</div>;
  const def = defLookup(scene, PRESETS).get(f.defId);
  const fp = def ? footprintSummary(def) : null;
  const update = (patch: Partial<typeof f>) => commit({ ...scene, fixtures: scene.fixtures.map((x) => (x.id === f.id ? { ...x, ...patch, userModified: true } : x)) });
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
        <button
          className="btn"
          onClick={() => {
            const rot = (f.rotationY + 15) % 360;
            if (poseIsLegal({ ...scene, fixtures: scene.fixtures.map((x) => (x.id === f.id ? { ...x, rotationY: rot } : x)) }, f.id)) update({ rotationY: rot });
          }}
          disabled={f.locked}
        >
          Rotate 15°
        </button>
        <button className={`btn ${f.locked ? "on" : ""}`} onClick={() => update({ locked: !f.locked })}>
          {f.locked ? "Locked" : "Lock"}
        </button>
        <button
          className="btn"
          disabled={f.locked || f.zone === "hero"}
          onClick={() => {
            commit({ ...scene, fixtures: scene.fixtures.filter((x) => x.id !== f.id), products: scene.products.filter((p) => p.parentId !== f.id) });
            useStore.getState().select(null);
          }}
        >
          Remove
        </button>
      </div>
      {f.userModified && <div className="small muted" style={{ marginTop: 10 }}>Edited by you — the AI will ask before changing it.</div>}
    </div>
  );
}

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
          <span className="chip">${models.reduce((a, b) => a + b.cost, 0).toFixed(2)}</span>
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
                  <span className="chip">${e.cost.toFixed(3)}</span>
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
