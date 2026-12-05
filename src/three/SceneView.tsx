import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Html, Line } from "@react-three/drei";
import type { Fixture, FixtureDef, Scene } from "../core/types";
import { defLookup, defMetrics, fixtureObb } from "../core/dsl";
import { PRESETS } from "../core/presets";
import { useStore } from "../store";
import { FixtureMesh } from "./FixtureMesh";
import { obbCorners } from "../core/geometry";
import { Room } from "./Room";
import { geometricIssues, poseIsLegal } from "../core/validate";

const SNAP = 0.05;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

export function SceneContent({ scene, ghost, interactive = true }: { scene: Scene; ghost?: Scene | null; interactive?: boolean }) {
  const defs = useMemo(() => defLookup(scene, PRESETS), [scene]);
  const ghostDefs = useMemo(() => (ghost ? defLookup(ghost, PRESETS) : null), [ghost]);
  const profiles = useMemo(() => new Map(scene.profiles.map((p) => [p.id, p])), [scene.profiles]);
  const selectedId = useStore((s) => s.selectedId);
  const select = useStore((s) => s.select);
  const journeyOn = useStore((s) => s.journeyOn);
  const setLive = useStore((s) => s.setLive);
  const { controls } = useThree() as any;
  const drag = useRef<{ id: string; dx: number; dz: number; start: Scene } | null>(null);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const hit = useMemo(() => new THREE.Vector3(), []);

  const changedCount = useMemo(() => {
    if (!ghost) return 0;
    return ghost.fixtures.filter((g) => {
      const o = scene.fixtures.find((x) => x.id === g.id);
      return !o || o.position[0] !== g.position[0] || o.position[1] !== g.position[1] || o.rotationY !== g.rotationY || o.defId !== g.defId;
    }).length;
  }, [ghost, scene]);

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
      useStore.getState().editFixture(d.id, { position: moved.position });
    }
  };

  return (
    <group onPointerMove={onMove} onPointerUp={onUp}>
      <Room room={scene.room} brand={scene.brand} />
      {scene.fixtures.map((f, i) => {
          const def = defs.get(f.defId);
          if (!def) return null;
          return (
            <Rise key={f.id} delay={i * 0.09} onPointerDown={onDown(f.id)} cursor={interactive ? (f.locked ? "not-allowed" : "grab") : "auto"}>
              <Pose x={f.position[0]} z={f.position[1]} rot={f.rotationY} animate={!!ghost}>
                <FixtureMesh
                  fixture={{ ...f, position: [0, 0], rotationY: 0 }}
                  def={def}
                  products={scene.products.filter((p) => p.parentId === f.id)}
                  profiles={profiles}
                  selected={selectedId === f.id}
                  rise={1}
                  key={`${f.id}-${i}`}
                />
              </Pose>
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
          return <BeforeMarker key={`g-${f.id}`} before={f} beforeDef={def} after={orig} height={orig && defs.get(orig.defId) ? defMetrics(defs.get(orig.defId)!).height : 1} showTag={changedCount <= 3} />;
        })}
      {/* labels: Gemini-designed pieces, and the selected fixture */}
      {scene.fixtures.map((f) => {
          const def = defs.get(f.defId);
          if (!def) return null;
          const sig = def.origin === "gemini";
          const sel = selectedId === f.id;
          if (!sig && !sel) return null;
          const h = defMetrics(def).height;
          return (
            <Html key={`lbl-${f.id}`} position={[f.position[0], h + 0.18, f.position[1]]} center zIndexRange={[2, 0]} style={{ pointerEvents: sel && interactive ? "auto" : "none" }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              {sel && interactive && <FixtureToolbar id={f.id} locked={f.locked} hero={f.zone === "hero"} />}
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
                {f.locked ? " · locked" : ""}
              </div>
              </div>
            </Html>
          );
        })}
      {journeyOn && <JourneyPins scene={scene} defs={defs} />}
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
function Rise({ delay, children, onPointerDown, cursor = "auto" }: { delay: number; children: React.ReactNode; onPointerDown?: (e: ThreeEvent<PointerEvent>) => void; cursor?: string }) {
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
    <group
      ref={g}
      scale={[1, 0.001, 1]}
      onPointerDown={onPointerDown}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = cursor;
      }}
      onPointerOut={() => {
        document.body.style.cursor = "auto";
      }}
    >
      {children}
    </group>
  );
}

/** "Before" position of a fixture the proposal moved: dashed floor outline plus an arrow to where it went. */
function BeforeMarker({ before, beforeDef, after, height, showTag }: { before: Fixture; beforeDef: FixtureDef; after?: Fixture; height: number; showTag: boolean }) {
  const outline = useMemo(() => {
    const c = obbCorners(fixtureObb(before, beforeDef));
    return [...c, c[0]].map(([x, z]) => new THREE.Vector3(x, 0.015, z));
  }, [before, beforeDef]);
  const arrow = useMemo(() => {
    if (!after) return null;
    const a = new THREE.Vector3(before.position[0], 0.02, before.position[1]);
    const b = new THREE.Vector3(after.position[0], 0.02, after.position[1]);
    const len = a.distanceTo(b);
    if (len < 0.05) return null;
    const dir = b.clone().sub(a).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(0.09);
    const tip = b.clone().sub(dir.clone().multiplyScalar(0.05));
    const base = tip.clone().sub(dir.clone().multiplyScalar(0.16));
    return { shaft: [a, base], head: [base.clone().add(side), tip, base.clone().sub(side)] };
  }, [before, after]);
  return (
    <group>
      <Line points={outline} color="#2F6BFF" lineWidth={1.6} dashed dashSize={0.08} gapSize={0.06} />
      {arrow && <Line points={arrow.shaft} color="#2F6BFF" lineWidth={2} />}
      {arrow && <Line points={arrow.head} color="#2F6BFF" lineWidth={2} />}
      {after && showTag && (
        <Html position={[after.position[0], height + 0.45, after.position[1]]} center zIndexRange={[3, 0]} style={{ pointerEvents: "none" }}>
          <div style={{ whiteSpace: "nowrap", fontSize: 11, fontWeight: 600, color: "#fff", background: "#2F6BFF", borderRadius: 999, padding: "3px 9px", fontFamily: "Inter, system-ui", boxShadow: "0 2px 8px rgba(47,107,255,0.35)" }}>
            {changeLabel(before, after)}
          </div>
        </Html>
      )}
      {!after && showTag && (
        <Html position={[before.position[0], 0.4, before.position[1]]} center style={{ pointerEvents: "none" }}>
          <div style={{ whiteSpace: "nowrap", fontSize: 11, fontWeight: 600, color: "#fff", background: "#E5484D", borderRadius: 999, padding: "3px 9px", fontFamily: "Inter, system-ui" }}>Removed</div>
        </Html>
      )}
    </group>
  );
}

function changeLabel(before: Fixture, after: Fixture) {
  const parts: string[] = [];
  const d = Math.hypot(after.position[0] - before.position[0], after.position[1] - before.position[1]);
  if (d >= 0.05) parts.push(`Moved ${d.toFixed(1)} m`);
  const r = Math.round((((after.rotationY - before.rotationY) % 360) + 540) % 360 - 180);
  if (r) parts.push(`Rotated ${r > 0 ? "+" : ""}${r}°`);
  if (after.defId !== before.defId) parts.push("Swapped");
  return parts.join(" · ") || "Changed";
}

/** Holds a fixture's world pose; when `animate` is on (comparing before/after), it glides to new poses instead of jumping. */
function Pose({ x, z, rot, animate, children }: { x: number; z: number; rot: number; animate: boolean; children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const target = useRef({ x, z, r: (rot * Math.PI) / 180 });
  target.current = { x, z, r: (rot * Math.PI) / 180 };
  useFrame((_, dt) => {
    const o = g.current;
    if (!o) return;
    const t = target.current;
    const k = animate ? 1 - Math.exp(-dt * 7) : 1;
    o.position.x += (t.x - o.position.x) * k;
    o.position.z += (t.z - o.position.z) * k;
    o.rotation.y += (t.r - o.rotation.y) * k;
  });
  return (
    <group ref={g} position={[x, 0, z]} rotation={[0, (rot * Math.PI) / 180, 0]}>
      {children}
    </group>
  );
}

function FixtureToolbar({ id, locked, hero }: { id: string; locked: boolean; hero: boolean }) {
  const st = useStore.getState();
  const B = ({ label, title, onClick, disabled }: { label: string; title: string; onClick: () => void; disabled?: boolean }) => (
    <button
      title={title}
      disabled={disabled}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      style={{ border: 0, background: "transparent", color: disabled ? "#bbb" : "#161616", fontSize: 12, fontWeight: 600, padding: "5px 9px", borderRadius: 8, cursor: disabled ? "default" : "pointer", fontFamily: "Inter, system-ui" }}
    >
      {label}
    </button>
  );
  const f = () => useStore.getState().scene?.fixtures.find((x) => x.id === id);
  return (
    <div style={{ display: "flex", gap: 2, background: "rgba(255,255,255,0.97)", border: "1px solid #e7e5e0", borderRadius: 10, padding: 3, boxShadow: "0 6px 20px rgba(0,0,0,0.12)" }}>
      <B label="Rotate" title="Rotate 15° (R)" disabled={locked} onClick={() => st.editFixture(id, { rotationY: ((f()?.rotationY ?? 0) + 15) % 360 })} />
      <B label="Duplicate" title="Duplicate (D)" onClick={() => st.duplicateFixture(id)} />
      <B label={locked ? "Unlock" : "Lock"} title="Lock (L): Gemini will never move it" onClick={() => st.toggleLock(id)} />
      <B label="Delete" title={hero ? "The hero display can't be deleted" : "Delete (⌫)"} disabled={locked || hero} onClick={() => st.removeFixture(id)} />
    </div>
  );
}

const STAGE_COLOR: Record<string, string> = { attract: "#7C5CFF", discover: "#2F6BFF", engage: "#0E9F8E", share: "#E0732B", convert: "#161616" };

/** Numbered journey steps floating above the fixtures they happen at. */
function JourneyPins({ scene, defs }: { scene: Scene; defs: Map<string, FixtureDef> }) {
  const steps = scene.journey ?? [];
  const byFixture = new Map<string, { n: number; stage: string; title: string }[]>();
  steps.forEach((st, i) => {
    if (!scene.fixtures.some((f) => f.id === st.fixtureId)) return;
    byFixture.set(st.fixtureId, [...(byFixture.get(st.fixtureId) ?? []), { n: i + 1, stage: st.stage, title: st.title }]);
  });
  return (
    <>
      {[...byFixture.entries()].map(([id, list]) => {
        const f = scene.fixtures.find((x) => x.id === id)!;
        const def = defs.get(f.defId);
        const h = def ? defMetrics(def).height : 1;
        return (
          <Html key={`jp-${id}`} position={[f.position[0], h + 0.62, f.position[1]]} center zIndexRange={[4, 0]} style={{ pointerEvents: "none" }}>
            <div style={{ display: "flex", gap: 4 }}>
              {list.map((x) => (
                <div key={x.n} style={{ display: "flex", alignItems: "center", gap: 5, whiteSpace: "nowrap", fontSize: 11, fontWeight: 600, fontFamily: "Inter, system-ui", color: "#fff", background: STAGE_COLOR[x.stage] ?? "#161616", borderRadius: 999, padding: "3px 9px 3px 3px", boxShadow: "0 2px 8px rgba(0,0,0,0.18)" }}>
                  <span style={{ width: 16, height: 16, borderRadius: 8, background: "rgba(255,255,255,0.25)", display: "inline-grid", placeItems: "center", fontSize: 10 }}>{x.n}</span>
                  {x.stage[0].toUpperCase() + x.stage.slice(1)}
                </div>
              ))}
            </div>
          </Html>
        );
      })}
    </>
  );
}
