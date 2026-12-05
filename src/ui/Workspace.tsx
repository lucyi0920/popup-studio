import { useEffect, useState } from "react";
import { Stage } from "../three/Stage";
import { SceneContent } from "../three/SceneView";
import { Heatmap, Routes, Visitors } from "../three/SimLayer";
import { useStore } from "../store";
import { useSim } from "./useSim";
import { ActivityPanel, Inspector, MetricsPanel } from "./Panels";
import { ROOM_TEMPLATES } from "../core/rooms";
import { BuildProgress, Legend, WallToggles } from "./Guides";
import { poseIsLegal } from "../core/validate";

type Tab = "activity" | "metrics" | "inspect";

export function Workspace({ left, overlay }: { left?: React.ReactNode; overlay?: React.ReactNode }) {
  const scene = useStore((s) => s.scene)!;
  const candidate = useStore((s) => s.candidate);
  const showCandidate = useStore((s) => s.showCandidate);
  const simOn = useStore((s) => s.simOn);
  const heatmapOn = useStore((s) => s.heatmapOn);
  const routesOn = useStore((s) => s.routesOn);
  const select = useStore((s) => s.select);
  const selectedId = useStore((s) => s.selectedId);
  const busy = useStore((s) => s.busy);
  const toggle = useStore((s) => s.toggle);
  const [tab, setTab] = useState<Tab>("metrics");
  const view = candidate && showCandidate ? candidate.scene : scene;
  const bundle = useSim(scene);
  const candBundle = useSim(candidate ? candidate.scene : null);
  const shown = candidate && showCandidate && candBundle ? candBundle : bundle;

  useEffect(() => {
    if (busy) setTab("activity");
  }, [busy]);
  useEffect(() => {
    if (selectedId && !busy) setTab("inspect");
  }, [selectedId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "TEXTAREA" || (e.target as HTMLElement)?.tagName === "INPUT") return;
      const st = useStore.getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? st.redo() : st.undo();
        return;
      }
      const f = st.scene?.fixtures.find((x) => x.id === st.selectedId);
      if (!f || !st.scene) return;
      const upd = (patch: object) => st.commit({ ...st.scene!, fixtures: st.scene!.fixtures.map((x) => (x.id === f.id ? { ...x, ...patch, userModified: true } : x)) });
      if (e.key === "r" && !f.locked) {
        const rot = (f.rotationY + 15) % 360;
        const cand = { ...st.scene, fixtures: st.scene.fixtures.map((x) => (x.id === f.id ? { ...x, rotationY: rot } : x)) };
        if (poseIsLegal(cand, f.id)) upd({ rotationY: rot });
      }
      if (e.key === "l") upd({ locked: !f.locked });
      if ((e.key === "Delete" || e.key === "Backspace") && !f.locked && f.zone !== "hero") {
        st.commit({ ...st.scene, fixtures: st.scene.fixtures.filter((x) => x.id !== f.id), products: st.scene.products.filter((p) => p.parentId !== f.id) });
        st.select(null);
      }
      if (e.key === "Escape") st.select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tpl = ROOM_TEMPLATES[scene.room.template];
  return (
    <div className="ws">
      <div className="topbar">
        <span className="serif" style={{ fontSize: 20, marginRight: 6 }}>Pop-up Studio</span>
        <span className="chip" style={{ borderColor: scene.brand.palette.accent }}>
          <span style={{ width: 8, height: 8, borderRadius: 4, background: scene.brand.palette.accent }} />
          {scene.brand.name}
        </span>
        <span className="chip" title={tpl.basis}>
          {tpl.label} · {scene.room.width}×{scene.room.depth} m
        </span>
        <div style={{ flex: 1 }} />
        <button className={`btn ${simOn ? "on" : ""}`} onClick={() => toggle("simOn")}>
          {simOn ? "❚❚ Visitors" : "▶ Simulate visitors"}
        </button>
        <button className={`btn ${routesOn ? "on" : ""}`} onClick={() => toggle("routesOn")}>
          Routes
        </button>
        <button className={`btn ${heatmapOn ? "on" : ""}`} onClick={() => toggle("heatmapOn")}>
          Heatmap
        </button>
        <span style={{ width: 1, height: 22, background: "var(--line)" }} />
        <button className="btn" onClick={() => useStore.getState().undo()} title="Undo (⌘Z)">
          Undo
        </button>
        <button className="btn" onClick={() => useStore.getState().redo()} title="Redo (⇧⌘Z)">
          Redo
        </button>
      </div>
      <div className="left">{left}</div>
      <div className="canvas">
        <Stage room={view.room} onMissed={() => select(null)}>
          <SceneContent scene={view} ghost={candidate && showCandidate ? scene : null} interactive={!candidate} />
          {shown && routesOn && <Routes bundle={shown} />}
          {shown && heatmapOn && <Heatmap bundle={shown} room={view.room} />}
          {shown && simOn && <Visitors bundle={shown} playing={simOn} />}
        </Stage>
        <BuildProgress />
        <WallToggles />
        <Legend />
        {overlay}
        {candidate && (
          <div className="card fade-up" style={{ position: "absolute", left: 16, bottom: 16, padding: 6, display: "flex", gap: 4 }}>
            <button className={`btn ${!showCandidate ? "on" : ""}`} onClick={() => useStore.setState({ showCandidate: false })}>
              Before
            </button>
            <button className={`btn ${showCandidate ? "on" : ""}`} onClick={() => useStore.setState({ showCandidate: true })}>
              After
            </button>
          </div>
        )}
      </div>
      <div className="right">
        <div className="tabs">
          {(["activity", "metrics", "inspect"] as Tab[]).map((t) => (
            <button key={t} className={`tab ${tab === t ? "on" : ""}`} onClick={() => setTab(t)}>
              {t === "activity" ? "Gemini activity" : t === "metrics" ? "Metrics" : "Inspector"}
            </button>
          ))}
        </div>
        {tab === "activity" && <ActivityPanel />}
        {tab === "metrics" && bundle && <MetricsPanel metrics={bundle.metrics} compare={candidate && candBundle ? candBundle.metrics : null} scene={scene} compareScene={candidate?.scene ?? null} />}
        {tab === "inspect" && <Inspector scene={scene} />}
      </div>
    </div>
  );
}
