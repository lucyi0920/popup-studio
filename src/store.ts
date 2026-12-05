import { create } from "zustand";
import type { Fixture, Scene } from "./core/types";
import { poseIsLegal } from "./core/validate";
import type { ActivityEvent } from "./ai/layout";

export interface ActivityItem {
  id: number;
  at: number;
  event: ActivityEvent;
}

export interface Candidate {
  scene: Scene;
  summary: string;
  tradeoffs?: string;
  needsApproval: string[];
  moved: string[];
}

export type Phase = "landing" | "workspace";

interface State {
  phase: Phase;
  scene: Scene | null;
  history: Scene[];
  future: Scene[];
  selectedId: string | null;
  candidate: Candidate | null;
  showCandidate: boolean;
  simOn: boolean;
  heatmapOn: boolean;
  routesOn: boolean;
  /** Playback speed of the visitor simulation, as a multiple of real time. */
  simSpeed: number;
  journeyOn: boolean;
  simPaused: boolean;
  /** Bumped to restart the visitor playback from t = 0. */
  simEpoch: number;
  activity: ActivityItem[];
  busy: string | null;
  renderView: { items: { label: string; img: string; src: string; sample?: boolean }[]; index: number } | null;
  setPhase: (p: Phase) => void;
  loadScene: (s: Scene) => void;
  commit: (s: Scene) => void;
  /** Replace scene without history (e.g. live drag); call commit on drag end. */
  setLive: (s: Scene) => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null) => void;
  /** Select a fixture from a side panel (journey step, busiest spot): highlight it but keep the current tab. */
  highlight: (id: string) => void;
  keepTab: boolean;
  setCandidate: (c: Candidate | null) => void;
  toggle: (k: "simOn" | "heatmapOn" | "routesOn" | "showCandidate" | "journeyOn" | "simPaused") => void;
  /** A user's geometric edit: refused if the fixture is locked or the new pose collides; marks it user-modified. */
  editFixture: (id: string, patch: Partial<Pick<Fixture, "position" | "rotationY">>) => boolean;
  toggleLock: (id: string) => void;
  /** Refused for locked fixtures and the hero. */
  removeFixture: (id: string) => boolean;
  /** Copy a fixture (and its products) to the nearest free spot; returns the new id or null. */
  duplicateFixture: (id: string) => string | null;
  log: (e: ActivityEvent) => void;
  clearActivity: () => void;
  setBusy: (b: string | null) => void;
}

let nextId = 1;

export const useStore = create<State>((set, get) => ({
  phase: "landing",
  scene: null,
  history: [],
  future: [],
  selectedId: null,
  candidate: null,
  showCandidate: true,
  simOn: true,
  heatmapOn: true,
  routesOn: true,
  simSpeed: 2,
  journeyOn: true,
  simPaused: false,
  simEpoch: 0,
  activity: [],
  busy: null,
  renderView: null,
  setPhase: (phase) => set({ phase }),
  loadScene: (scene) => set({ scene, history: [], future: [], selectedId: null, candidate: null }),
  commit: (s) => {
    const prev = get().scene;
    const next = { ...s, revision: (prev?.revision ?? 0) + 1 };
    set({ scene: next, history: prev ? [...get().history.slice(-49), prev] : get().history, future: [] });
  },
  setLive: (scene) => set({ scene }),
  undo: () => {
    const { history, scene, future } = get();
    if (!history.length || !scene) return;
    set({ scene: history[history.length - 1], history: history.slice(0, -1), future: [scene, ...future] });
  },
  redo: () => {
    const { history, scene, future } = get();
    if (!future.length || !scene) return;
    set({ scene: future[0], future: future.slice(1), history: [...history, scene] });
  },
  select: (selectedId) => set({ selectedId, keepTab: false }),
  highlight: (selectedId) => set({ selectedId, keepTab: true }),
  keepTab: false,
  setCandidate: (candidate) => set({ candidate, showCandidate: true }),
  toggle: (k) => set({ [k]: !get()[k] } as Partial<State>),
  editFixture: (id, patch) => {
    const s = get().scene;
    const f = s?.fixtures.find((x) => x.id === id);
    if (!s || !f || f.locked) return false;
    const next = { ...s, fixtures: s.fixtures.map((x) => (x.id === id ? { ...x, ...patch, userModified: true } : x)) };
    if (!poseIsLegal(next, id)) return false;
    get().commit(next);
    return true;
  },
  toggleLock: (id) => {
    const s = get().scene;
    if (!s || !s.fixtures.some((x) => x.id === id)) return;
    get().commit({ ...s, fixtures: s.fixtures.map((x) => (x.id === id ? { ...x, locked: !x.locked } : x)) });
  },
  duplicateFixture: (id) => {
    const s = get().scene;
    const f = s?.fixtures.find((x) => x.id === id);
    if (!s || !f) return null;
    let n = 2;
    while (s.fixtures.some((x) => x.id === `${id}-${n}`)) n++;
    const nid = `${id}-${n}`;
    const products = s.products.filter((p) => p.parentId === id).map((p, i) => ({ ...p, id: `${p.id}-c${n}-${i}`, parentId: nid }));
    for (let d = 0.3; d <= 3; d += 0.1) {
      for (const [dx, dz] of [[d, 0], [-d, 0], [0, -d], [0, d]]) {
        const copy = { ...f, id: nid, zone: f.zone === "hero" ? ("product-wall" as const) : f.zone, position: [+(f.position[0] + dx).toFixed(2), +(f.position[1] + dz).toFixed(2)] as [number, number], locked: false, userModified: true, source: "user" as const, label: f.label ? `${f.label} (copy)` : undefined };
        const next = { ...s, fixtures: [...s.fixtures, copy], products: [...s.products, ...products] };
        if (poseIsLegal(next, nid)) {
          get().commit(next);
          set({ selectedId: nid });
          return nid;
        }
      }
    }
    return null;
  },
  removeFixture: (id) => {
    const s = get().scene;
    const f = s?.fixtures.find((x) => x.id === id);
    if (!s || !f || f.locked || f.zone === "hero") return false;
    get().commit({ ...s, fixtures: s.fixtures.filter((x) => x.id !== id), products: s.products.filter((p) => p.parentId !== id) });
    if (get().selectedId === id) set({ selectedId: null });
    return true;
  },
  log: (event) => set({ activity: [...get().activity, { id: nextId++, at: Date.now(), event }] }),
  clearActivity: () => set({ activity: [] }),
  setBusy: (busy) => set({ busy }),
}));

if (import.meta.env.DEV) (window as any).__store = useStore;
