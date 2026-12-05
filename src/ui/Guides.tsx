import { useEffect, useState } from "react";
import { useFlow } from "./flow";
import { useStore } from "../store";

/** Top-of-canvas stepper: tells a first-time viewer what Gemini is doing right now. */
export function BuildProgress() {
  const steps = useFlow((s) => s.steps);
  const stage = useFlow((s) => s.stage);
  const [hide, setHide] = useState(false);
  useEffect(() => {
    if (stage === "ready") {
      const t = setTimeout(() => setHide(true), 2500);
      return () => clearTimeout(t);
    }
    setHide(false);
  }, [stage]);
  if (stage === "idle" || hide) return null;
  const active = steps.find((s) => s.status === "active");
  return (
    <div style={{ position: "absolute", top: 14, left: 0, right: 0, display: "flex", justifyContent: "center", pointerEvents: "none", zIndex: 3 }}>
    <div className="card fade-up" style={{ padding: "10px 14px", maxWidth: "calc(100% - 32px)", pointerEvents: "auto" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
        {steps.map((s, i) => (
          <div key={s.key} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12.5,
                fontWeight: s.status === "active" ? 600 : 500,
                color: s.status === "todo" ? "var(--muted)" : s.status === "error" ? "var(--bad)" : "var(--ink)",
              }}
              className={s.status === "active" ? "pulse" : ""}
            >
              <span
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 9,
                  display: "inline-grid",
                  placeItems: "center",
                  fontSize: 11,
                  background: s.status === "done" ? "var(--ink)" : s.status === "active" ? "var(--blue)" : s.status === "error" ? "var(--bad)" : "var(--soft)",
                  color: s.status === "todo" ? "var(--muted)" : "#fff",
                }}
              >
                {s.status === "done" ? "✓" : s.status === "error" ? "!" : i + 1}
              </span>
              {s.label}
            </span>
            {i < steps.length - 1 && <span style={{ width: 14, height: 1, background: "var(--line)" }} />}
          </div>
        ))}
      </div>
      {active?.detail && (
        <div className="small muted" style={{ textAlign: "center", marginTop: 6 }}>
          {active.detail}
        </div>
      )}
    </div>
    </div>
  );
}

/** Explains what the overlays mean, only when they are visible. */
export function Legend() {
  const simOn = useStore((s) => s.simOn);
  const routesOn = useStore((s) => s.routesOn);
  const heatmapOn = useStore((s) => s.heatmapOn);
  const hasFixtures = useStore((s) => (s.scene?.fixtures.length ?? 0) > 0);
  const candidate = useStore((s) => s.candidate);
  if (!hasFixtures || (!simOn && !routesOn && !heatmapOn && !candidate)) return null;
  const Item = ({ sw, label }: { sw: React.ReactNode; label: string }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      {sw}
      <span>{label}</span>
    </div>
  );
  return (
    <div className="card small" style={{ position: "absolute", right: 14, bottom: 14, padding: "10px 12px", display: "grid", gap: 6, zIndex: 2 }}>
      <Item sw={<span style={{ width: 22, textAlign: "center", color: "#2f6bff", fontWeight: 700 }}>✦</span>} label="Designed by Gemini (hover for name)" />
      {routesOn && <Item sw={<span style={{ width: 22, borderTop: "2px dashed var(--blue)" }} />} label="Visitor routes (thicker = busier)" />}
      {simOn && (
        <>
          <Item sw={<span style={{ width: 9, height: 9, borderRadius: 5, background: "#9AA3B2" }} />} label="Browser · glances at 1–2 things, leaves" />
          <Item sw={<span style={{ width: 9, height: 9, borderRadius: 5, background: "#3D6FE0" }} />} label="Experiencer · hero, testing, photo spot" />
          <Item sw={<span style={{ width: 9, height: 9, borderRadius: 5, background: "#D9822B" }} />} label="Buyer · hero → checkout" />
        </>
      )}
      {heatmapOn && <Item sw={<span style={{ width: 22, height: 8, borderRadius: 4, background: "linear-gradient(90deg, #FFC457, #E5484D)" }} />} label="Where visitors spent time" />}
      {candidate && <Item sw={<span style={{ width: 14, height: 10, borderRadius: 2, border: "1.5px dashed #2F6BFF" }} />} label="Dashed outline = before · blue tag = what changed" />}
    </div>
  );
}

import { setWall } from "../core/rooms";
import type { Side } from "../core/types";

/** Toggle each wall open/closed to compare an enclosed unit with an open booth. */
export function WallToggles() {
  const scene = useStore((s) => s.scene);
  const candidate = useStore((s) => s.candidate);
  const busy = useStore((s) => s.busy);
  const stage = useFlow((s) => s.stage);
  if (!scene || candidate || (stage !== "ready" && stage !== "idle")) return null;
  const sides: Side[] = ["back", "left", "right", "front"];
  const toggle = (side: Side) => {
    const cur = scene.room.walls[side];
    const next = cur === "open" ? (side === "front" ? "glass" : "solid") : "open";
    useStore.getState().commit({ ...scene, room: setWall(scene.room, side, next) });
  };
  return (
    <div className="card small" style={{ position: "absolute", left: 14, top: 14, padding: "8px 10px", display: "flex", alignItems: "center", gap: 6, zIndex: 2 }}>
      <span style={{ fontWeight: 600, marginRight: 2 }}>Walls</span>
      {sides.map((sd) => {
        const k = scene.room.walls[sd];
        return (
          <button key={sd} className={`btn ${k !== "open" ? "on" : ""}`} style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => toggle(sd)} title={k === "open" ? `${sd}: open — click to close` : `${sd}: ${k} — click to open`}>
            {sd[0].toUpperCase() + sd.slice(1)} {k === "open" ? "○" : k === "glass" ? "▭" : "■"}
          </button>
        );
      })}
      <span style={{ width: 1, height: 20, background: "var(--line)", margin: "0 2px" }} />
      <button
        className="btn"
        style={{ padding: "4px 10px", fontSize: 12 }}
        disabled={!!busy || !Object.values(scene.room.walls).includes("solid")}
        title="Nano Banana designs a wall graphic for your brand and prints it on the solid walls"
        onClick={() => import("../ai/wallart").then((m) => m.generateWallArt())}
      >
        ✦ {scene.brand.wallGraphicSource === "upload" ? "Blend" : scene.brand.wallGraphicUrl ? "New wall art" : "Wall art"}
      </button>
      <label className="btn" style={{ padding: "4px 10px", fontSize: 12, cursor: busy ? "default" : "pointer", opacity: busy ? 0.45 : 1 }} title="Use your own image on the walls">
        Upload
        <input
          type="file"
          accept="image/*"
          hidden
          disabled={!!busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) import("../ai/wallart").then((m) => m.uploadWallArt(f));
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
}
