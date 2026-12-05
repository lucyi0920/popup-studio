import { useState } from "react";
import type { Scene } from "../core/types";
import { useStore } from "../store";
import { useFlow } from "./flow";
import { newDesignId, openedWithoutChanges } from "./history";

/** Designs generated with the app itself (real Gemini runs), bundled so anyone can explore instantly. */
const EXAMPLES = [
  { id: "aura", title: "AURA", sub: "Niche fragrance" },
  { id: "formula01", title: "FORMULA 01", sub: "Clinical skincare" },
  { id: "bloom", title: "BLOOM", sub: "Vegan lip balm · text-only brief" },
];

export async function openExample(id: string) {
  const r = await fetch(`/examples/${id}.json`);
  if (!r.ok) return;
  const scene = (await r.json()) as Scene;
  openedWithoutChanges(scene.revision);
  useStore.getState().loadScene(scene);
  useStore.getState().clearActivity();
  useStore.setState({ phase: "workspace", simOn: true, heatmapOn: true, routesOn: true, journeyOn: true, renderView: null });
  useFlow.setState({
    stage: "ready",
    msgs: [
      {
        id: 0,
        role: "ai",
        text: `Example generated with Pop-up Studio for ${scene.brand.name}${scene.concept ? `: ${scene.concept.name}` : ""}.\n\nVisitors, routes, journey and heatmap are on; switch any of them off in the top bar. Drag a fixture, or ask me to change something.`,
      },
      { id: 1, role: "promo", exampleId: id, revision: scene.revision },
    ],
  });
  newDesignId();
}

export function Gallery() {
  const [loading, setLoading] = useState<string | null>(null);
  return (
    <div style={{ marginTop: 22 }}>
      <div className="small" style={{ fontWeight: 600, marginBottom: 10 }}>
        Explore a finished demo <span className="muted" style={{ fontWeight: 400 }}>· opens instantly</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
        {EXAMPLES.map((e) => (
          <button
            key={e.id}
            className="card"
            disabled={!!loading}
            onClick={async () => {
              setLoading(e.id);
              await openExample(e.id);
              setLoading(null);
            }}
            style={{ padding: 0, overflow: "hidden", textAlign: "left" }}
          >
            <div style={{ height: 120, background: "var(--soft)" }}>
              <img src={`/examples/${e.id}.jpg`} alt="" style={{ width: "100%", height: 120, objectFit: "cover", display: "block" }} />
            </div>
            <div style={{ padding: "8px 10px" }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{e.title}</div>
              <div className="small muted">{e.sub}</div>
              <div className="small" style={{ marginTop: 4, fontWeight: 600 }}>{loading === e.id ? "Opening…" : "Open 3D demo →"}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
