import { useEffect, useState } from "react";
import { Stage } from "../three/Stage";
import { SceneContent } from "../three/SceneView";
import { Heatmap, Routes, Visitors } from "../three/SimLayer";
import { useStore } from "../store";
import { useSim } from "./useSim";
import { ActivityPanel, Inspector, JourneyPanel, MetricsPanel } from "./Panels";
import { handleCommand } from "./commands";
import { ROOM_TEMPLATES } from "../core/rooms";
import { BuildProgress, Legend, WallToggles } from "./Guides";
import { decideProposal } from "./flow";

type Tab = "journey" | "activity" | "metrics" | "inspect";

export function Workspace({ left, overlay }: { left?: React.ReactNode; overlay?: React.ReactNode }) {
  const scene = useStore((s) => s.scene)!;
  const candidate = useStore((s) => s.candidate);
  const showCandidate = useStore((s) => s.showCandidate);
  const simOn = useStore((s) => s.simOn);
  const simSpeed = useStore((s) => s.simSpeed);
  const simPaused = useStore((s) => s.simPaused);
  const journeyOn = useStore((s) => s.journeyOn);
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
    else if (scene.journey?.length || candidate?.scene.journey?.length) setTab("journey");
  }, [busy]);
  useEffect(() => {
    if (selectedId && !busy && !useStore.getState().keepTab) setTab("inspect");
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
      if (e.key === "r") st.editFixture(f.id, { rotationY: (f.rotationY + 15) % 360 });
      if (e.key === "l") st.toggleLock(f.id);
      if (e.key === "d") st.duplicateFixture(f.id);
      if (e.key === "Delete" || e.key === "Backspace") st.removeFixture(f.id);
      if (e.key === "Escape") st.select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tpl = ROOM_TEMPLATES[scene.room.template];
  return (
    <div className="ws">
      <div className="topbar">
        <button
          className="serif"
          onClick={() => {
            if (location.search) history.replaceState(null, "", "/");
            useStore.setState({ phase: "landing", simOn: false, candidate: null, renderView: null });
          }}
          title="Back to the start page (your current design is kept)"
          style={{ fontSize: 20, marginRight: 6, border: 0, background: "transparent", padding: 0, color: "var(--ink)" }}
        >
          Pop-up Studio
        </button>
        <BrandChip />
        <span className="chip" title={tpl.basis}>
          {tpl.label} · {scene.room.width}×{scene.room.depth} m
        </span>
        <div style={{ flex: 1 }} />
        <button className={`btn ${simOn ? "on" : ""}`} onClick={() => useStore.setState({ simOn: !simOn, simPaused: false })} title={simOn ? "Hide visitors" : "Show simulated visitors"}>
          Visitors
        </button>
        {simOn && (
          <>
            <button className="btn" onClick={() => toggle("simPaused")} title={simPaused ? "Play" : "Pause (visitors stay where they are)"} aria-label={simPaused ? "Play" : "Pause"}>
              {simPaused ? "▶" : "❚❚"}
            </button>
            <button className="btn" onClick={() => useStore.setState({ simEpoch: useStore.getState().simEpoch + 1, simPaused: false })} title="Restart from the first visitor" aria-label="Restart">
              ↺
            </button>
          </>
        )}
        {simOn && (
          <div style={{ display: "flex", background: "var(--soft)", borderRadius: 999, padding: 3 }} title="Playback speed (× real time)">
            {[1, 2, 4].map((v) => (
              <button key={v} className={`btn ${simSpeed === v ? "on" : ""}`} style={{ border: 0, padding: "5px 10px" }} onClick={() => useStore.setState({ simSpeed: v })}>
                {v}×
              </button>
            ))}
          </div>
        )}
        <button className={`btn ${routesOn ? "on" : ""}`} onClick={() => toggle("routesOn")}>
          Routes
        </button>
        {(scene.journey?.length ?? 0) > 0 && (
          <button className={`btn ${journeyOn ? "on" : ""}`} onClick={() => toggle("journeyOn")}>
            Journey
          </button>
        )}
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
          {shown && simOn && <Visitors bundle={shown} playing={!simPaused} />}
        </Stage>
        <BuildProgress />
        <WallToggles />
        <Legend />
        {overlay}
        {candidate && (
          <div style={{ position: "absolute", left: 0, right: 0, top: 14, display: "flex", justifyContent: "center", pointerEvents: "none", zIndex: 4 }}>
          <div className="card fade-up" style={{ padding: 6, display: "flex", gap: 6, alignItems: "center", pointerEvents: "auto", whiteSpace: "nowrap" }}>
            <span className="small" style={{ fontWeight: 600, padding: "0 6px" }}>Gemini's proposal</span>
            <div style={{ display: "flex", background: "var(--soft)", borderRadius: 999, padding: 3 }}>
              <button className={`btn ${!showCandidate ? "on" : ""}`} style={{ border: 0 }} onClick={() => useStore.setState({ showCandidate: false })}>
                Before
              </button>
              <button className={`btn ${showCandidate ? "on" : ""}`} style={{ border: 0 }} onClick={() => useStore.setState({ showCandidate: true })}>
                After
              </button>
            </div>
            <span style={{ width: 1, height: 22, background: "var(--line)" }} />
            <button className="btn primary" onClick={() => decideProposal("approved")}>
              Approve
            </button>
            <button className="btn" onClick={() => decideProposal("discarded")}>
              Discard
            </button>
          </div>
          </div>
        )}
      </div>
      <div className="right">
        <div className="tabs">
          {(["journey", "activity", "metrics", "inspect"] as Tab[]).map((t) => (
            <button key={t} className={`tab ${tab === t ? "on" : ""}`} onClick={() => setTab(t)}>
              {t === "journey" ? "Journey" : t === "activity" ? "Gemini" : t === "metrics" ? "Metrics" : "Inspector"}
            </button>
          ))}
        </div>
        {tab === "journey" && <JourneyPanel scene={candidate && showCandidate ? candidate.scene : scene} onReimagine={() => handleCommand("Reimagine this space as a memorable, shareable experience")} />}
        {tab === "activity" && <ActivityPanel />}
        {tab === "metrics" && bundle && <MetricsPanel metrics={bundle.metrics} compare={candidate && candBundle ? candBundle.metrics : null} scene={scene} compareScene={candidate?.scene ?? null} />}
        {tab === "inspect" && <Inspector scene={scene} />}
      </div>
    </div>
  );
}

function BrandChip() {
  const brand = useStore((s) => s.scene?.brand);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  if (!brand) return null;
  const save = () => {
    const name = value.trim();
    const st = useStore.getState();
    if (name && st.scene && name !== brand.name) st.commit({ ...st.scene, brand: { ...st.scene.brand, name } });
    setEditing(false);
  };
  if (editing)
    return (
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") setEditing(false);
        }}
        placeholder="Brand name"
        style={{ border: "1px solid var(--ink)", borderRadius: 999, padding: "4px 10px", font: "inherit", fontSize: 12, width: 160, outline: "none" }}
      />
    );
  const unnamed = brand.name === "Your brand";
  return (
    <button
      className="chip"
      title="Click to rename"
      onClick={() => {
        setValue(unnamed ? "" : brand.name);
        setEditing(true);
      }}
      style={{ borderColor: brand.palette.accent, cursor: "text", background: "var(--panel)" }}
    >
      <span style={{ width: 8, height: 8, borderRadius: 4, background: brand.palette.accent }} />
      {unnamed ? <span className="muted">Your brand · add name</span> : brand.name}
    </button>
  );
}
