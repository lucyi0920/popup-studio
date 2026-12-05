import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import type { Room } from "../core/types";

/** Gives non-React code (capture, renders) access to the live camera and orbit controls. */
const cam: { camera?: any; controls?: any } = {};

export function CameraBridge() {
  const { camera, controls } = useThree() as any;
  useEffect(() => {
    cam.camera = camera;
    cam.controls = controls;
  }, [camera, controls]);
  return null;
}

export type ViewKey = "iso" | "front" | "top";

export function saveView() {
  const { camera, controls } = cam;
  if (!camera || !controls) return null;
  return { pos: camera.position.clone(), zoom: camera.zoom, target: controls.target.clone() };
}

export function restoreView(v: ReturnType<typeof saveView>) {
  const { camera, controls } = cam;
  if (!v || !camera || !controls) return;
  camera.position.copy(v.pos);
  camera.zoom = v.zoom;
  controls.target.copy(v.target);
  camera.updateProjectionMatrix();
  controls.update();
}

/** Point the camera at a preset view of the room (orthographic). */
export function setView(view: ViewKey, room: Room, baseZoom: number) {
  const { camera, controls } = cam;
  if (!camera || !controls) return;
  const W = room.width;
  const D = room.depth;
  const span = Math.max(W, D);
  if (view === "iso") {
    camera.position.set(W / 2 + span * 1.25, span * 1.15, D / 2 + span * 1.45);
    controls.target.set(W / 2, 0.6, D / 2);
    camera.zoom = baseZoom;
  } else if (view === "front") {
    camera.position.set(W / 2, 1.6, D + 12);
    controls.target.set(W / 2, 1.1, D / 2);
    camera.zoom = baseZoom * 1.25;
  } else {
    camera.position.set(W / 2, 20, D / 2 + 0.001);
    controls.target.set(W / 2, 0, D / 2);
    camera.zoom = baseZoom * 1.1;
  }
  camera.updateProjectionMatrix();
  controls.update();
}
