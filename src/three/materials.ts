import * as THREE from "three";
import { MATERIALS } from "../core/materials";
import type { MaterialId } from "../core/types";

const cache = new Map<string, THREE.MeshPhysicalMaterial>();

export function getMaterial(id: MaterialId, tint?: string, opts: { ghost?: boolean; highlight?: boolean } = {}) {
  const key = `${id}|${tint ?? ""}|${opts.ghost ? 1 : 0}|${opts.highlight ? 1 : 0}`;
  let m = cache.get(key);
  if (m) return m;
  const spec = MATERIALS[id] ?? MATERIALS["ivory-plaster"];
  m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(tint ?? spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    clearcoat: spec.clearcoat ?? (spec.metalness > 0.5 ? 0.3 : 0.05),
    clearcoatRoughness: 0.4,
    transmission: opts.ghost ? 0 : spec.transmission ?? 0,
    thickness: spec.transmission ? 0.05 : 0,
    transparent: !!opts.ghost,
    opacity: opts.ghost ? 0.35 : 1,
    envMapIntensity: 1.5,
  });
  if (opts.highlight) {
    m.emissive = new THREE.Color("#ffffff");
    m.emissiveIntensity = 0.12;
  }
  cache.set(key, m);
  return m;
}
