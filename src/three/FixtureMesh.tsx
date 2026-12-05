import { useMemo } from "react";
import * as THREE from "three";
import { RoundedBox } from "@react-three/drei";
import type { Fixture, FixtureDef, Part, Product, ProductProfile } from "../core/types";
import { defMetrics, partHeight } from "../core/dsl";
import { deg2rad } from "../core/geometry";
import { getMaterial } from "./materials";

function archShape(w: number, h: number, t: number) {
  const s = new THREE.Shape();
  const r = w / 2;
  const legH = Math.max(0.01, h - r);
  s.moveTo(-r, 0);
  s.lineTo(-r, legH);
  s.absarc(0, legH, r, Math.PI, 0, true);
  s.lineTo(r, 0);
  s.lineTo(r - t, 0);
  s.lineTo(r - t, legH);
  const ri = Math.max(0.01, r - t);
  s.absarc(0, legH, ri, 0, Math.PI, false);
  s.lineTo(-r + t, 0);
  s.closePath();
  return s;
}

function PartMesh({ part, ghost, highlight, overrideMat }: { part: Part; ghost?: boolean; highlight?: boolean; overrideMat?: string }) {
  const q = part.params as any;
  const mat = getMaterial((overrideMat as any) ?? part.material, part.tint, { ghost, highlight });
  const h = partHeight(part);
  const rot = deg2rad(part.rotationY ?? 0);
  const [ox, oy, oz] = part.offset;

  const geom = useMemo(() => {
    switch (part.shape) {
      case "cylinder":
        return new THREE.CylinderGeometry(q.rTop, q.rBottom, q.h, 48);
      case "lathe": {
        const pts = (q.points as number[][]).map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
        return new THREE.LatheGeometry(pts, 64);
      }
      case "extrude": {
        const s = new THREE.Shape();
        (q.outline as number[][]).forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
        s.closePath();
        const g = new THREE.ExtrudeGeometry(s, { depth: q.h, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 });
        g.rotateX(-Math.PI / 2);
        return g;
      }
      case "arch": {
        const g = new THREE.ExtrudeGeometry(archShape(q.w, q.h, q.t), { depth: q.d, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 32 });
        g.translate(0, 0, -q.d / 2);
        return g;
      }
      case "box":
        return new THREE.BoxGeometry(q.w, q.h, q.d);
      default:
        return null;
    }
  }, [part]);

  if (part.shape === "roundedBox") {
    return (
      <RoundedBox args={[q.w, q.h, q.d]} radius={Math.min(q.r ?? 0.02, Math.min(q.w, q.h, q.d) / 2 - 0.001)} smoothness={4} position={[ox, oy + q.h / 2, oz]} rotation={[0, rot, 0]} castShadow receiveShadow material={mat} />
    );
  }
  const centerY = part.shape === "cylinder" || part.shape === "box" ? oy + h / 2 : oy;
  return <mesh geometry={geom!} material={mat} position={[ox, centerY, oz]} rotation={[0, rot, 0]} castShadow receiveShadow />;
}

export function BottleMesh({ profile, ghost }: { profile: ProductProfile; ghost?: boolean }) {
  const { body, cap } = useMemo(() => {
    const pts = profile.points.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
    const top = Math.max(...profile.points.map((p) => p[1]));
    // cap = top ~22% of the profile, body = the rest
    const split = top * 0.78;
    const bodyPts = pts.filter((p) => p.y <= split);
    bodyPts.push(new THREE.Vector2(0, split));
    const capPts = [new THREE.Vector2(0, split), ...pts.filter((p) => p.y > split)];
    return { body: new THREE.LatheGeometry(bodyPts, 40), cap: new THREE.LatheGeometry(capPts.length > 2 ? capPts : [...capPts, new THREE.Vector2(0, top)], 40) };
  }, [profile]);
  const bodyMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: profile.color,
        roughness: 0.08,
        metalness: 0,
        transmission: profile.glass && !ghost ? 0.85 : 0,
        thickness: 0.02,
        ior: 1.45,
        transparent: !!ghost,
        opacity: ghost ? 0.3 : 1,
      }),
    [profile, ghost],
  );
  const capMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: profile.capColor, roughness: 0.3, metalness: 0.9 }), [profile]);
  return (
    <group>
      <mesh geometry={body} material={bodyMat} castShadow />
      <mesh geometry={cap} material={capMat} castShadow />
    </group>
  );
}

export function FixtureMesh({
  fixture,
  def,
  products,
  profiles,
  ghost,
  selected,
  rise = 1,
  showProducts = true,
}: {
  fixture: Fixture;
  def: FixtureDef;
  products: Product[];
  profiles: Map<string, ProductProfile>;
  ghost?: boolean;
  selected?: boolean;
  rise?: number;
  showProducts?: boolean;
}) {
  const m = defMetrics(def);
  return (
    <group position={[fixture.position[0], (rise - 1) * 0.6, fixture.position[1]]} rotation={[0, deg2rad(fixture.rotationY), 0]} scale={[1, Math.max(0.001, rise), 1]}>
      <group position={[-m.cx, 0, -m.cz]}>
        {def.parts.map((p, i) => (
          <PartMesh key={i} part={p} ghost={ghost} highlight={selected} overrideMat={fixture.materialOverrides?.[String(i)]} />
        ))}
        {showProducts &&
          products.map((pr) => {
            const surf = def.surfaces[pr.surface];
            const prof = profiles.get(pr.profileId);
            if (!surf || !prof) return null;
            return (
              <group key={pr.id} position={[pr.local[0], surf.y, pr.local[1]]}>
                <BottleMesh profile={prof} ghost={ghost} />
              </group>
            );
          })}
      </group>
      {selected && (
        <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[m.w + 0.08, m.d + 0.08]} />
          <meshBasicMaterial color="#2F6BFF" transparent opacity={0.18} />
        </mesh>
      )}
    </group>
  );
}
