import { Canvas } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls, OrthographicCamera } from "@react-three/drei";
import type { ReactNode } from "react";
import type { Room } from "../core/types";
import { CameraBridge } from "./cameraBridge";

export function Stage({ room, children, onMissed }: { room: Room; children: ReactNode; onMissed?: () => void }) {
  const { width: W, depth: D } = room;
  const span = Math.max(W, D);
  const target: [number, number, number] = [W / 2, 0.6, D / 2];
  return (
    <Canvas shadows dpr={[1, 2]} gl={{ preserveDrawingBuffer: true, antialias: true }} onPointerMissed={onMissed} style={{ background: "transparent" }}>
      <OrthographicCamera makeDefault position={[W / 2 + span * 1.25, span * 1.15, D / 2 + span * 1.45]} zoom={Math.round(560 / (span + 1.5))} near={-50} far={200} />
      <CameraBridge />
      <OrbitControls makeDefault target={target} enableDamping dampingFactor={0.12} minPolarAngle={0.2} maxPolarAngle={1.35} minZoom={20} maxZoom={260} />
      <hemisphereLight args={["#fffaf2", "#d9d4ca", 0.55]} />
      <directionalLight
        position={[W / 2 + 4, 9, D / 2 + 6]}
        intensity={1.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-camera-left={-span}
        shadow-camera-right={span}
        shadow-camera-top={span}
        shadow-camera-bottom={-span}
        color="#fff4e3"
      />
      <Environment resolution={256} frames={1}>
        <Lightformer intensity={2.2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} color="#fffaf0" />
        <Lightformer intensity={1.2} position={[-6, 3, 2]} rotation-y={Math.PI / 2} scale={[8, 4, 1]} color="#ffe9cf" />
        <Lightformer intensity={0.9} position={[6, 3, -2]} rotation-y={-Math.PI / 2} scale={[8, 4, 1]} color="#eef3ff" />
        <Lightformer intensity={0.6} position={[0, 2, 8]} scale={[10, 3, 1]} color="#ffffff" />
      </Environment>
      <group>{children}</group>
      <ContactShadows position={[W / 2, -0.31, D / 2]} scale={span * 2.6} blur={2.6} opacity={0.35} far={1.2} resolution={512} />
    </Canvas>
  );
}
