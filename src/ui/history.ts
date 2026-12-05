import { create } from "zustand";
import type { Scene } from "../core/types";
import { useStore } from "../store";
import { useFlow } from "./flow";

/** Designs saved in this browser (localStorage), newest first. */
export interface SavedDesign {
  id: string;
  savedAt: number;
  brand: string;
  concept?: string;
  template: string;
  thumb?: string;
  scene: Scene;
}

const KEY = "popup-studio:designs";
const MAX = 12;

function read(): SavedDesign[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

function write(list: SavedDesign[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // quota: drop thumbnails of older designs and retry once
    try {
      localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX).map((d, i) => (i > 2 ? { ...d, thumb: undefined } : d))));
    } catch {
      /* storage unavailable: history is a convenience, never block the app */
    }
  }
}

export const useHistory = create<{ designs: SavedDesign[]; currentId: string | null }>(() => ({ designs: read(), currentId: null }));

export function newDesignId() {
  const id = `d-${Date.now().toString(36)}`;
  useHistory.setState({ currentId: id });
  return id;
}

function thumbnail(): string | undefined {
  const canvas = document.querySelector(".canvas canvas") as HTMLCanvasElement | null;
  if (!canvas || !canvas.width) return undefined;
  const k = 280 / Math.max(canvas.width, canvas.height);
  const c = document.createElement("canvas");
  c.width = Math.round(canvas.width * k);
  c.height = Math.round(canvas.height * k);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f5f4f1";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7);
}

export function saveCurrent() {
  const { currentId } = useHistory.getState();
  const scene = useStore.getState().scene;
  if (!currentId || !scene || !scene.fixtures.length) return;
  const entry: SavedDesign = {
    id: currentId,
    savedAt: Date.now(),
    brand: scene.brand.name,
    concept: scene.concept?.name,
    template: scene.room.template,
    thumb: thumbnail(),
    scene,
  };
  const designs = [entry, ...useHistory.getState().designs.filter((d) => d.id !== currentId)];
  useHistory.setState({ designs });
  write(designs);
}

export function openDesign(id: string) {
  const d = useHistory.getState().designs.find((x) => x.id === id);
  if (!d) return;
  useHistory.setState({ currentId: id });
  openedWithoutChanges(d.scene.revision);
  useStore.getState().loadScene(d.scene);
  useStore.getState().clearActivity();
  useStore.setState({ phase: "workspace", simOn: true, heatmapOn: true, routesOn: true, journeyOn: true, renderView: null });
  useFlow.setState({
    stage: "ready",
    msgs: [{ id: 0, role: "ai", text: `Reopened ${d.brand}${d.concept ? ` · ${d.concept}` : ""}, saved ${new Date(d.savedAt).toLocaleString()}. Everything you approved is here; ask me to keep going.` }],
  });
}

export function deleteDesign(id: string) {
  const designs = useHistory.getState().designs.filter((d) => d.id !== id);
  useHistory.setState({ designs, currentId: useHistory.getState().currentId === id ? null : useHistory.getState().currentId });
  write(designs);
}

// autosave: whenever the committed scene changes (generation, approve, edits), debounced
let timer: number | undefined;
let lastRevision = -1;
/** Opening something is not a change: only save after the user (or Gemini) edits it. */
export function openedWithoutChanges(revision: number) {
  lastRevision = revision;
  window.clearTimeout(timer);
}
useStore.subscribe((s) => {
  if (!s.scene || s.candidate || s.scene.revision === lastRevision) return;
  lastRevision = s.scene.revision;
  window.clearTimeout(timer);
  timer = window.setTimeout(saveCurrent, 1200);
});
