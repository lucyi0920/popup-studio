import { useStore } from "../store";
import { pushMsg } from "./flow";
import { setWall } from "../core/rooms";
import { geometricIssues, nudge } from "../core/validate";
import type { Room } from "../core/types";

/** Change the room size from chat: keeps walls and fixtures, re-validates, and nudges anything now out of bounds. */
export function resizeRoom(target: [number, number] | "bigger" | "smaller") {
  const st = useStore.getState();
  const scene = st.scene;
  if (!scene) return;
  const r = scene.room;
  let [w, d] = target === "bigger" ? [r.width + 1, r.depth + 1] : target === "smaller" ? [r.width - 1, r.depth - 1] : target;
  w = Math.max(3, Math.min(14, Math.round(w * 10) / 10));
  d = Math.max(3, Math.min(14, Math.round(d * 10) / 10));
  let room: Room = { ...r, width: w, depth: d, entrances: [] };
  // rebuild entrances for the new size from the same wall kinds
  for (const side of ["front", "back", "left", "right"] as const) if (r.walls[side] !== "solid") room = setWall(room, side, r.walls[side]);
  if (!room.entrances.length) room = setWall(room, "front", "glass");
  // keep fixtures where they were relative to the back-left corner; push anything now outside back in
  const moved = nudge({ ...scene, room }, 3);
  const issues = geometricIssues(moved.scene).filter((i) => i.severity === "error");
  st.commit(moved.scene);
  pushMsg({
    role: "ai",
    text: `Resized the space to ${w} × ${d} m (${Math.round(w * d)} m²).${moved.moved.length ? ` I moved ${moved.moved.length} fixture(s) back inside.` : ""}${issues.length ? ` ${issues.length} issue(s) remain: ${issues.map((i) => i.message).join("; ")}` : " Everything still fits."} Ask me to "fix the congestion" or "reimagine as an experience" to use the new space. Undo reverts it.`,
  });
}
