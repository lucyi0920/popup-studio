import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import type { SimBundle } from "../ui/useSim";
import { HEAT_CELL } from "../core/metrics";
import { useStore } from "../store";


export function Routes({ bundle, color = "#2F6BFF" }: { bundle: SimBundle; color?: string }) {
  const lines = useMemo(() => {
    const maxUse = Math.max(1, ...bundle.sim.legs.map((l) => l.uses));
    return bundle.sim.legs
      .filter((l) => l.pts.length > 1 && l.uses > 0)
      .map((l) => ({ key: l.key, pts: l.pts.map(([x, z]) => new THREE.Vector3(x, 0.02, z)), w: 1 + (l.uses / maxUse) * 2.2, o: 0.35 + (l.uses / maxUse) * 0.5 }));
  }, [bundle]);
  const refs = useRef<any[]>([]);
  useFrame((_, dt) => {
    if (useStore.getState().simPaused) return;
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
  const epoch = useStore((s) => s.simEpoch);
  useEffect(() => {
    t.current = 0;
  }, [bundle.key, epoch]);
  useFrame((_, dt) => {
    const m = mesh.current;
    const frames = bundle.sim.frames;
    if (!m || !frames.length) return;
    const total = frames[frames.length - 1].t;
    if (playing) t.current = (t.current + dt * useStore.getState().simSpeed) % (total + 2);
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

const UPSAMPLE = 4; // display texels per metric cell (0.25 m → 6 cm)
const STOPS: [number, [number, number, number], number][] = [
  [0.0, [255, 230, 160], 0],
  [0.12, [255, 230, 160], 0.16],
  [0.4, [255, 196, 92], 0.36],
  [0.7, [255, 138, 61], 0.5],
  [1.0, [229, 72, 77], 0.64],
];
function ramp(v: number): [number, number, number, number] {
  for (let i = 1; i < STOPS.length; i++) {
    const [p1, c1, a1] = STOPS[i];
    const [p0, c0, a0] = STOPS[i - 1];
    if (v <= p1) {
      const k = (v - p0) / (p1 - p0 || 1);
      return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k, a0 + (a1 - a0) * k];
    }
  }
  const last = STOPS[STOPS.length - 1];
  return [...last[1], last[2]];
}

/** Separable Gaussian blur on a W×H grid (display only; metrics use the raw counts). */
function blur(src: Float32Array, W: number, H: number, sigma: number) {
  const r = Math.ceil(sigma * 2.5);
  const kern = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const tmp = new Float32Array(W * H);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let acc = 0, wsum = 0;
      for (let k = -r; k <= r; k++) {
        const xx = x + k;
        if (xx < 0 || xx >= W) continue;
        acc += src[y * W + xx] * kern[k + r];
        wsum += kern[k + r];
      }
      tmp[y * W + x] = acc / wsum;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let acc = 0, wsum = 0;
      for (let k = -r; k <= r; k++) {
        const yy = y + k;
        if (yy < 0 || yy >= H) continue;
        acc += tmp[yy * W + x] * kern[k + r];
        wsum += kern[k + r];
      }
      out[y * W + x] = acc / wsum;
    }
  return out;
}

export function Heatmap({ bundle }: { bundle: SimBundle; room?: { width: number; depth: number } }) {
  const { nx, nz } = bundle.metrics.heat;
  const tex = useMemo(() => {
    const { values } = bundle.metrics.heat;
    // bilinear upsample, then a soft blur (~0.35 m) so dwell spots read as natural density, not blocks
    const W = nx * UPSAMPLE;
    const H = nz * UPSAMPLE;
    const up = new Float32Array(W * H);
    const at = (i: number, k: number) => values[Math.min(nz - 1, Math.max(0, k)) * nx + Math.min(nx - 1, Math.max(0, i))];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const fx = (x + 0.5) / UPSAMPLE - 0.5;
        const fy = (y + 0.5) / UPSAMPLE - 0.5;
        const i0 = Math.floor(fx), k0 = Math.floor(fy);
        const tx = fx - i0, ty = fy - k0;
        up[y * W + x] = (at(i0, k0) * (1 - tx) + at(i0 + 1, k0) * tx) * (1 - ty) + (at(i0, k0 + 1) * (1 - tx) + at(i0 + 1, k0 + 1) * tx) * ty;
      }
    const soft = blur(up, W, H, 0.35 / (0.25 / UPSAMPLE));
    // normalise by the 98th percentile so one extreme spot doesn't wash out the rest
    const nonzero = Array.from(soft).filter((v) => v > 1e-6).sort((a, b) => a - b);
    const ref = nonzero.length ? nonzero[Math.floor(nonzero.length * 0.98)] : 1;
    const data = new Uint8Array(W * H * 4);
    for (let p = 0; p < W * H; p++) {
      const v = Math.pow(Math.min(1, soft[p] / ref), 0.75);
      const [r, g, b, a] = ramp(v);
      data[p * 4] = r;
      data[p * 4 + 1] = g;
      data[p * 4 + 2] = b;
      data[p * 4 + 3] = Math.round(a * 255);
    }
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }, [bundle, nx, nz]);
  const w = nx * HEAT_CELL;
  const d = nz * HEAT_CELL;
  return (
    <mesh position={[w / 2, 0.012, d / 2]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, -1, 1]}>
      <planeGeometry args={[w, d]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} />
    </mesh>
  );
}
