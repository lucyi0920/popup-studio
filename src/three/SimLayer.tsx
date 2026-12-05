import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import type { SimBundle } from "../ui/useSim";
import { HEAT_CELL } from "../core/metrics";

const PLAYBACK_SECONDS = 22; // whole simulated session compressed into ~22 s

export function Routes({ bundle, color = "#2F6BFF" }: { bundle: SimBundle; color?: string }) {
  const lines = useMemo(() => {
    const maxUse = Math.max(1, ...bundle.sim.legs.map((l) => l.uses));
    return bundle.sim.legs
      .filter((l) => l.pts.length > 1 && l.uses > 0)
      .map((l) => ({ key: l.key, pts: l.pts.map(([x, z]) => new THREE.Vector3(x, 0.02, z)), w: 1 + (l.uses / maxUse) * 2.2, o: 0.35 + (l.uses / maxUse) * 0.5 }));
  }, [bundle]);
  const refs = useRef<any[]>([]);
  useFrame((_, dt) => {
    for (const r of refs.current) if (r?.material) r.material.dashOffset -= dt * 0.6;
  });
  return (
    <group>
      {lines.map((l, i) => (
        <Line key={l.key} ref={(r) => { refs.current[i] = r; }} points={l.pts} color={color} lineWidth={l.w} dashed dashSize={0.12} gapSize={0.08} transparent opacity={l.o} />
      ))}
    </group>
  );
}

export function Visitors({ bundle, playing }: { bundle: SimBundle; playing: boolean }) {
  const n = bundle.sim.frames[0] ? bundle.sim.frames[0].pos.length / 4 : 0;
  const mesh = useRef<THREE.InstancedMesh>(null);
  const t = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colors = useMemo(() => [new THREE.Color("#9AA3B2"), new THREE.Color("#3D6FE0"), new THREE.Color("#D9822B")], []);
  useEffect(() => {
    t.current = 0;
  }, [bundle.key]);
  useFrame((_, dt) => {
    const m = mesh.current;
    const frames = bundle.sim.frames;
    if (!m || !frames.length) return;
    const total = frames[frames.length - 1].t;
    if (playing) t.current = (t.current + dt * (total / PLAYBACK_SECONDS)) % (total + 2);
    const f = Math.min(frames.length - 1, t.current / bundle.sim.config.frameEvery);
    const i0 = Math.floor(f);
    const i1 = Math.min(frames.length - 1, i0 + 1);
    const a = f - i0;
    const A = frames[i0].pos;
    const B = frames[i1].pos;
    for (let i = 0; i < n; i++) {
      const active = A[i * 4 + 3] > 0;
      const x = A[i * 4] + (B[i * 4] - A[i * 4]) * a;
      const z = A[i * 4 + 1] + (B[i * 4 + 1] - A[i * 4 + 1]) * a;
      dummy.position.set(x, active ? 0.18 : -5, z);
      dummy.scale.setScalar(active ? 1 : 0.0001);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, colors[Math.round(A[i * 4 + 2])] ?? colors[0]);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, Math.max(1, n)]} castShadow>
      <capsuleGeometry args={[0.075, 0.2, 4, 12]} />
      <meshStandardMaterial roughness={0.5} />
    </instancedMesh>
  );
}

export function Heatmap({ bundle, room }: { bundle: SimBundle; room: { width: number; depth: number } }) {
  const tex = useMemo(() => {
    const { nx, nz, values, max } = bundle.metrics.heat;
    const data = new Uint8Array(nx * nz * 4);
    const ramp = (v: number): [number, number, number] => {
      // transparent → amber → red
      const c1 = [255, 196, 87];
      const c2 = [229, 72, 77];
      const k = Math.min(1, v * 1.6);
      return [c1[0] + (c2[0] - c1[0]) * k, c1[1] + (c2[1] - c1[1]) * k, c1[2] + (c2[2] - c1[2]) * k] as [number, number, number];
    };
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const v = max ? Math.sqrt(values[k * nx + i] / max) : 0;
        const [r, g, b] = ramp(v);
        const p = (k * nx + i) * 4;
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
        data[p + 3] = v < 0.04 ? 0 : Math.round(Math.min(1, 0.25 + v) * 215);
      }
    const t = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }, [bundle]);
  const { nx, nz } = bundle.metrics.heat;
  const w = nx * HEAT_CELL;
  const d = nz * HEAT_CELL;
  void room;
  return (
    <mesh position={[w / 2, 0.012, d / 2]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, -1, 1]}>
      <planeGeometry args={[w, d]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} />
    </mesh>
  );
}
