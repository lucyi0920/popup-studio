import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import type { Scene } from "../core/types";
import { defLookup, defMetrics } from "../core/dsl";
import { PRESETS } from "../core/presets";
import { useStore } from "../store";
import { FixtureMesh } from "./FixtureMesh";
import { Room } from "./Room";
import { geometricIssues, poseIsLegal } from "../core/validate";

const SNAP = 0.05;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

export function SceneContent({ scene, ghost, interactive = true, stage = 3 }: { scene: Scene; ghost?: Scene | null; interactive?: boolean; stage?: number }) {
  const defs = useMemo(() => defLookup(scene, PRESETS), [scene]);
  const ghostDefs = useMemo(() => (ghost ? defLookup(ghost, PRESETS) : null), [ghost]);
  const profiles = useMemo(() => new Map(scene.profiles.map((p) => [p.id, p])), [scene.profiles]);
  const selectedId = useStore((s) => s.selectedId);
  const select = useStore((s) => s.select);
  const setLive = useStore((s) => s.setLive);
  const commit = useStore((s) => s.commit);
  const { controls } = useThree() as any;
  const drag = useRef<{ id: string; dx: number; dz: number; start: Scene } | null>(null);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const hit = useMemo(() => new THREE.Vector3(), []);

  const overlapIds = useMemo(() => {
    const ids = new Set<string>();
    for (const i of geometricIssues(scene)) if (i.code === "OVERLAP" || i.code === "OUT_OF_BOUNDS" || i.code === "ENTRANCE_BLOCKED") i.ids.forEach((x) => ids.add(x));
    return ids;
  }, [scene]);

  const onDown = (id: string) => (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    select(id);
    const f = scene.fixtures.find((x) => x.id === id);
    if (!f || f.locked) return;
    e.ray.intersectPlane(plane, hit);
    drag.current = { id, dx: f.position[0] - hit.x, dz: f.position[1] - hit.z, start: scene };
    if (controls) controls.enabled = false;
    (e.target as any)?.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    if (!e.ray.intersectPlane(plane, hit)) return;
    const cur = useStore.getState().scene!;
    const me = cur.fixtures.find((f) => f.id === d.id);
    if (!me) return;
    const x = snap(hit.x + d.dx);
    const z = snap(hit.z + d.dz);
    const at = (px: number, pz: number) => ({ ...cur, fixtures: cur.fixtures.map((f) => (f.id === d.id ? { ...f, position: [px, pz] as [number, number] } : f)) });
    // physically blocked: try the full move, then slide along each axis, else stay put
    for (const [px, pz] of [
      [x, z],
      [x, me.position[1]],
      [me.position[0], z],
    ] as [number, number][]) {
      if (px === me.position[0] && pz === me.position[1]) continue;
      const cand = at(px, pz);
      if (poseIsLegal(cand, d.id)) {
        setLive(cand);
        return;
      }
    }
  };
  const onUp = (e: ThreeEvent<PointerEvent>) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    drag.current = null;
    if (controls) controls.enabled = true;
    const cur = useStore.getState().scene!;
    const moved = cur.fixtures.find((f) => f.id === d.id);
    const before = d.start.fixtures.find((f) => f.id === d.id);
    if (moved && before && (moved.position[0] !== before.position[0] || moved.position[1] !== before.position[1])) {
      useStore.setState({ scene: d.start });
      commit({ ...cur, fixtures: cur.fixtures.map((f) => (f.id === d.id ? { ...f, userModified: true, source: f.source } : f)) });
    }
  };

  return (
    <group onPointerMove={onMove} onPointerUp={onUp}>
      <Room room={scene.room} brand={scene.brand} />
      {stage >= 2 &&
        scene.fixtures.map((f, i) => {
          const def = defs.get(f.defId);
          if (!def) return null;
          return (
            <Rise key={f.id} delay={i * 0.09} onPointerDown={onDown(f.id)}>
              <FixtureMesh
                fixture={f}
                def={def}
                products={stage >= 3 ? scene.products.filter((p) => p.parentId === f.id) : []}
                profiles={profiles}
                selected={selectedId === f.id}
                rise={1}
                key={`${f.id}-${i}`}
              />
              {overlapIds.has(f.id) && <Footprint scene={scene} id={f.id} color="#E5484D" />}
            </Rise>
          );
        })}
      {ghost &&
        ghostDefs &&
        ghost.fixtures.map((f) => {
          const def = ghostDefs.get(f.defId);
          const orig = scene.fixtures.find((x) => x.id === f.id);
          if (!def || (orig && orig.position[0] === f.position[0] && orig.position[1] === f.position[1] && orig.rotationY === f.rotationY && orig.defId === f.defId)) return null;
          return <FixtureMesh key={`g-${f.id}`} fixture={f} def={def} products={[]} profiles={profiles} ghost />;
        })}
      {/* labels: Gemini-designed pieces, and the selected fixture */}
      {stage >= 2 &&
        scene.fixtures.map((f) => {
          const def = defs.get(f.defId);
          if (!def) return null;
          const sig = def.origin === "gemini";
          const sel = selectedId === f.id;
          if (!sig && !sel) return null;
          const h = defMetrics(def).height;
          return (
            <Html key={`lbl-${f.id}`} position={[f.position[0], h + 0.18, f.position[1]]} center zIndexRange={[2, 0]} style={{ pointerEvents: "none" }}>
              <div
                style={{
                  whiteSpace: "nowrap",
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "3px 8px",
                  borderRadius: 999,
                  background: sig ? "rgba(239,244,255,0.95)" : "rgba(255,255,255,0.95)",
                  color: sig ? "#1d4ed8" : "#161616",
                  border: `1px solid ${sig ? "#d9e4ff" : "#e7e5e0"}`,
                  boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
                  fontFamily: "Inter, system-ui",
                }}
              >
                {sig ? "✦ Designed by Gemini · " : ""}
                {f.label || def.name}
                {f.locked ? " · 🔒" : ""}
              </div>
            </Html>
          );
        })}
      {/* invisible floor catcher so drags continue when the cursor leaves a fixture */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[scene.room.width / 2, 0.001, scene.room.depth / 2]} visible={false}>
        <planeGeometry args={[60, 60]} />
      </mesh>
    </group>
  );
}

function Footprint({ scene, id, color }: { scene: Scene; id: string; color: string }) {
  const f = scene.fixtures.find((x) => x.id === id);
  const def = f ? defLookup(scene, PRESETS).get(f.defId) : undefined;
  if (!f || !def) return null;
  const m = defMetrics(def);
  return (
    <mesh position={[f.position[0], 0.006, f.position[1]]} rotation={[-Math.PI / 2, 0, (f.rotationY * Math.PI) / 180]}>
      <planeGeometry args={[m.w + 0.06, m.d + 0.06]} />
      <meshBasicMaterial color={color} transparent opacity={0.35} />
    </mesh>
  );
}

/** Fixtures rise out of the floor when they first appear (staged build). */
function Rise({ delay, children, onPointerDown }: { delay: number; children: React.ReactNode; onPointerDown?: (e: ThreeEvent<PointerEvent>) => void }) {
  const g = useRef<THREE.Group>(null);
  const start = useRef<number | null>(null);
  const done = useRef(false);
  useFrame(({ clock }) => {
    if (done.current || !g.current) return;
    if (start.current === null) start.current = clock.elapsedTime;
    const t = Math.min(1, Math.max(0, (clock.elapsedTime - start.current - delay) / 0.55));
    const e = 1 - Math.pow(1 - t, 3);
    g.current.scale.set(1, Math.max(0.001, e), 1);
    g.current.position.y = (1 - e) * -0.05;
    if (t >= 1) done.current = true;
  });
  return (
    <group ref={g} scale={[1, 0.001, 1]} onPointerDown={onPointerDown}>
      {children}
    </group>
  );
}
