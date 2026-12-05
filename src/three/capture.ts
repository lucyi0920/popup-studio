import type { Scene } from "../core/types";
import { useStore } from "../store";
import { restoreView, saveView, setView, type ViewKey } from "./cameraBridge";

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Capture the 3D canvas as base64 JPEG. If a scene is given, it is temporarily shown
 * as the candidate (without touching history), captured, and the previous view restored.
 */
export async function captureCanvas(scene?: Scene, maxSide = 900, opts: { clean?: boolean; view?: ViewKey } = {}): Promise<string | null> {
  const prev = useStore.getState();
  const restore = { candidate: prev.candidate, showCandidate: prev.showCandidate, simOn: prev.simOn, routesOn: prev.routesOn, heatmapOn: prev.heatmapOn, selectedId: prev.selectedId };
  if (scene) useStore.setState({ candidate: { scene, summary: "", needsApproval: [], moved: [] }, showCandidate: true });
  useStore.setState({ simOn: false, ...(opts.clean ? { routesOn: false, heatmapOn: false, selectedId: null } : {}) });
  const saved = opts.view ? saveView() : null;
  const room = (scene ?? prev.scene)?.room;
  if (opts.view && room) setView(opts.view, room, Math.round(560 / (Math.max(room.width, room.depth) + 1.5)));
  await frame();
  await frame();
  await frame();
  const canvas = document.querySelector(".canvas canvas") as HTMLCanvasElement | null;
  let out: string | null = null;
  if (canvas) {
    const k = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
    const c = document.createElement("canvas");
    c.width = Math.round(canvas.width * k);
    c.height = Math.round(canvas.height * k);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#f5f4f1";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(canvas, 0, 0, c.width, c.height);
    out = c.toDataURL("image/jpeg", 0.85).split(",")[1];
  }
  if (saved) restoreView(saved);
  useStore.setState(restore);
  return out;
}
