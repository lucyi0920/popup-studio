import { useEffect, useMemo, useRef, useState } from "react";
import type { Scene } from "../core/types";
import { simulate, type SimResult } from "../core/sim";
import { computeMetrics, type Metrics } from "../core/metrics";

export interface SimBundle {
  sim: SimResult;
  metrics: Metrics;
  key: string;
}

export function sceneKey(s: Scene) {
  return JSON.stringify(s.fixtures.map((f) => [f.id, f.defId, f.position, f.rotationY])) + s.room.template;
}

export function runSim(scene: Scene): SimBundle {
  const sim = simulate(scene);
  return { sim, metrics: computeMetrics(scene, sim), key: sceneKey(scene) };
}

/** Recomputes the simulation whenever geometry changes; throttled during drags. */
export function useSim(scene: Scene | null): SimBundle | null {
  const key = useMemo(() => (scene ? sceneKey(scene) : ""), [scene]);
  const [bundle, setBundle] = useState<SimBundle | null>(() => (scene ? runSim(scene) : null));
  const last = useRef(0);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (!scene) return;
    const run = () => {
      last.current = performance.now();
      setBundle(runSim(scene));
    };
    const since = performance.now() - last.current;
    if (timer.current) window.clearTimeout(timer.current);
    if (since > 120) run();
    else timer.current = window.setTimeout(run, 120 - since);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [key]);
  return bundle;
}
