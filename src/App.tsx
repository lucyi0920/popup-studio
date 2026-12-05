import { useEffect } from "react";
import { useStore } from "./store";
import { Workspace } from "./ui/Workspace";
import { Landing } from "./ui/Landing";
import { ChatPanel } from "./ui/ChatPanel";
import { RenderOverlay } from "./ui/RenderOverlay";
import fixtureScene from "./core/fixture-scene.json";
import type { Scene } from "./core/types";
import { useFlow } from "./ui/flow";
import { newDesignId, openedWithoutChanges } from "./ui/history";

export default function App() {
  const phase = useStore((s) => s.phase);
  const hasScene = useStore((s) => s.scene !== null);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.has("demo")) {
      openedWithoutChanges(0);
      useStore.getState().loadScene(fixtureScene as unknown as Scene);
      useStore.setState({ phase: "workspace", simOn: q.has("sim"), heatmapOn: q.has("heat") });
      useFlow.setState({ stage: "ready" });
      newDesignId();
      useFlow.setState({ msgs: [{ id: 0, role: "ai", text: `Example layout generated earlier by Gemini 4 for the fictional brand AURA. ${(fixtureScene as any).rationale ?? ""}\n\nPress ▶ Simulate visitors, drag a fixture, or ask me to improve the layout.` }] });
    }
  }, []);
  // The workspace stays mounted behind the start page: unmounting the WebGL canvas with its HTML labels
  // makes drei's <Html> portals throw on removal, and keeping it also preserves the camera view.
  return (
    <>
      {hasScene && (
        <div style={{ display: phase === "landing" ? "none" : "contents" }}>
          <Workspace left={<ChatPanel />} overlay={<RenderOverlay />} />
        </div>
      )}
      {(phase === "landing" || !hasScene) && <Landing />}
    </>
  );
}
