import { useEffect } from "react";
import { useStore } from "./store";
import { Workspace } from "./ui/Workspace";
import fixtureScene from "./core/fixture-scene.json";
import type { Scene } from "./core/types";

export default function App() {
  const scene = useStore((s) => s.scene);
  useEffect(() => {
    if (!scene) {
      useStore.getState().loadScene(fixtureScene as unknown as Scene);
      useStore.getState().setPhase("workspace");
      const q = new URLSearchParams(location.search);
      if (q.has("sim")) useStore.setState({ simOn: true });
      if (q.has("heat")) useStore.setState({ heatmapOn: true });
    }
  }, [scene]);
  if (!scene) return null;
  return <Workspace />;
}
