import * as THREE from "three";
import { useMemo } from "react";
import type { Brand, Room as RoomT } from "../core/types";
import { entranceGeometry, mainEntrance } from "../core/rooms";
import { Html } from "@react-three/drei";

const T = 0.12; // wall thickness

export function Room({ room, brand }: { room: RoomT; brand: Brand }) {
  const { width: W, depth: D, height: H } = room;
  const floorMat = useMemo(() => new THREE.MeshStandardMaterial({ color: brand.palette.floor, roughness: 0.85 }), [brand.palette.floor]);
  const wallMat = useMemo(() => new THREE.MeshStandardMaterial({ color: brand.palette.wall, roughness: 0.95 }), [brand.palette.wall]);
  const baseMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#EDEBE6", roughness: 0.9 }), []);
  const curbMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#CFCBC3", roughness: 0.8 }), []);
  const glassMat = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: "#dfe8ec", roughness: 0.05, transmission: 0.9, thickness: 0.01, transparent: true, opacity: 0.35 }),
    [],
  );

  const front = room.entrances.find((e) => e.side === "front");
  const main = mainEntrance(room);
  const frontSegs: [number, number][] = [];
  if (room.walls.front !== "open") {
    if (front) {
      const g = entranceGeometry(room, front);
      if (g.a[0] > 0) frontSegs.push([0, g.a[0]]);
      if (g.b[0] < W) frontSegs.push([g.b[0], W]);
    } else frontSegs.push([0, W]);
  }

  return (
    <group>
      {/* diorama base */}
      <mesh position={[W / 2, -0.16, D / 2]} receiveShadow material={baseMat}>
        <boxGeometry args={[W + 0.9, 0.3, D + 0.9]} />
      </mesh>
      <mesh position={[W / 2, -0.005, D / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={floorMat}>
        <planeGeometry args={[W, D]} />
      </mesh>
      {room.walls.back === "solid" && (
        <mesh position={[W / 2, H / 2, -T / 2]} castShadow receiveShadow material={wallMat}>
          <boxGeometry args={[W + 2 * T, H, T]} />
        </mesh>
      )}
      {room.walls.left === "solid" && (
        <mesh position={[-T / 2, H / 2, D / 2]} castShadow receiveShadow material={wallMat}>
          <boxGeometry args={[T, H, D]} />
        </mesh>
      )}
      {/* cutaway: right wall shown as a low curb so the interior stays visible */}
      {room.walls.right === "solid" && (
        <mesh position={[W + T / 2, 0.12, D / 2]} receiveShadow material={curbMat}>
          <boxGeometry args={[T, 0.24, D]} />
        </mesh>
      )}
      {frontSegs.map(([a, b], i) => (
        <group key={i}>
          <mesh position={[(a + b) / 2, 0.06, D + T / 2]} material={curbMat}>
            <boxGeometry args={[b - a, 0.12, T]} />
          </mesh>
          {room.walls.front === "glass" && (
            <mesh position={[(a + b) / 2, 0.55, D + T / 2]} material={glassMat}>
              <boxGeometry args={[b - a, 0.9, 0.02]} />
            </mesh>
          )}
        </group>
      ))}
      {main && <EntranceMarker room={room} />}
      {brand.wallGraphicUrl && <WallArt url={brand.wallGraphicUrl} room={room} />}
    </group>
  );
}

function EntranceMarker({ room }: { room: RoomT }) {
  const e = mainEntrance(room);
  if (!e) return null;
  const g = entranceGeometry(room, e);
  return (
    <Html position={[g.center[0] - g.inward[0] * 0.35, 0.05, g.center[1] - g.inward[1] * 0.35]} center zIndexRange={[1, 0]} style={{ pointerEvents: "none" }}>
      <div style={{ whiteSpace: "nowrap", fontSize: 11, fontWeight: 600, color: "#3b3a37", background: "rgba(255,255,255,0.92)", border: "1px solid #e7e5e0", borderRadius: 999, padding: "2px 8px", fontFamily: "Inter, system-ui" }}>
        Entrance
      </div>
    </Html>
  );
}

/** Brand wall graphic printed on the inner faces of the solid walls. */
function WallArt({ url, room }: { url: string; room: RoomT }) {
  const tex = useMemo(() => {
    const t = new THREE.TextureLoader().load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [url]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), [tex]);
  const { width: W, depth: D, height: H } = room;
  const h = H * 0.82;
  const y = 0.12 + h / 2;
  return (
    <group>
      {room.walls.back === "solid" && (
        <mesh position={[W / 2, y, 0.004]} material={mat} receiveShadow>
          <planeGeometry args={[W - 0.1, h]} />
        </mesh>
      )}
      {room.walls.left === "solid" && (
        <mesh position={[0.004, y, D / 2]} rotation={[0, Math.PI / 2, 0]} material={mat} receiveShadow>
          <planeGeometry args={[D - 0.1, h]} />
        </mesh>
      )}
    </group>
  );
}
