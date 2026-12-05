import type { Room } from "./types";

export const ROOM_TEMPLATES: Record<Room["template"], Room & { label: string; area: number; basis: string }> = {
  boutique: {
    template: "boutique",
    label: "Mall boutique unit",
    width: 5,
    depth: 6,
    height: 3.2,
    area: 30,
    walls: { front: "glass", back: "solid", left: "solid", right: "solid" },
    entrances: [{ side: "front", offset: 2.5, width: 2.4 }],
    basis: "Typical short-term mall unit in Singapore (24–30 m² listings)",
  },
  shophouse: {
    template: "shophouse",
    label: "Shophouse ground floor",
    width: 5,
    depth: 12,
    height: 3.5,
    area: 60,
    walls: { front: "glass", back: "solid", left: "solid", right: "solid" },
    entrances: [{ side: "front", offset: 2.5, width: 1.8 }],
    basis: "Narrow-frontage street retail, 60–70 m² beauty stores",
  },
  booth: {
    template: "booth",
    label: "Open booth with backdrop",
    width: 6,
    depth: 4,
    height: 3,
    area: 24,
    walls: { front: "open", back: "solid", left: "open", right: "open" },
    entrances: [
      { side: "front", offset: 3, width: 6 },
      { side: "left", offset: 2, width: 4 },
      { side: "right", offset: 2, width: 4 },
    ],
    basis: "Most common mall concourse pop-up: branded backdrop, open on three sides",
  },
  atrium: {
    template: "atrium",
    label: "Mall atrium island",
    width: 6,
    depth: 4,
    height: 3,
    area: 24,
    walls: { front: "open", back: "open", left: "open", right: "open" },
    entrances: [
      { side: "front", offset: 3, width: 6 },
      { side: "back", offset: 3, width: 6 },
      { side: "left", offset: 2, width: 4 },
      { side: "right", offset: 2, width: 4 },
    ],
    basis: "Open atrium activation booth, visitors enter from any side",
  },
};

export function makeRoom(template: Room["template"]): Room {
  const { label: _l, area: _a, basis: _b, ...room } = ROOM_TEMPLATES[template];
  return structuredClone(room);
}

/** Entrance span as a segment on the floor plane, plus inward normal. */
export function entranceGeometry(room: Room, e: Room["entrances"][number]) {
  const W = room.width;
  const D = room.depth;
  const h = e.width / 2;
  switch (e.side) {
    case "front":
      return { a: [e.offset - h, D] as const, b: [e.offset + h, D] as const, center: [e.offset, D] as const, inward: [0, -1] as const };
    case "back":
      return { a: [e.offset - h, 0] as const, b: [e.offset + h, 0] as const, center: [e.offset, 0] as const, inward: [0, 1] as const };
    case "left":
      return { a: [0, e.offset - h] as const, b: [0, e.offset + h] as const, center: [0, e.offset] as const, inward: [1, 0] as const };
    case "right":
      return { a: [W, e.offset - h] as const, b: [W, e.offset + h] as const, center: [W, e.offset] as const, inward: [-1, 0] as const };
  }
}

const sideLength = (room: Room, side: Room["entrances"][number]["side"]) => (side === "front" || side === "back" ? room.width : room.depth);

/**
 * Toggle a wall. An open side becomes one full-width entrance; closing a side removes its entrance.
 * The front can be glass with a centred door. At least one entrance always remains.
 */
export function setWall(room: Room, side: Room["entrances"][number]["side"], kind: Room["walls"]["front"]): Room {
  const r: Room = structuredClone(room);
  r.walls[side] = kind;
  r.entrances = r.entrances.filter((e) => e.side !== side);
  const L = sideLength(r, side);
  if (kind === "open") r.entrances.push({ side, offset: L / 2, width: L });
  else if (kind === "glass") r.entrances.push({ side, offset: L / 2, width: Math.min(2.4, L - 0.4) });
  if (!r.entrances.length) {
    r.walls.front = "glass";
    r.entrances.push({ side: "front", offset: r.width / 2, width: Math.min(2.4, r.width - 0.4) });
  }
  return r;
}

export const DEFAULT_VISITORS = {
  visitors: 20,
  mix: { browser: 0.45, experiencer: 0.4, buyer: 0.15 },
  dwellScale: 1,
  rationale: "Default assumption: most pop-up visitors browse or try the experience; a minority buy on the spot.",
  source: "default" as const,
};

/** Where visitors arrive and leave: the front (shopfront / concourse) if it has an opening, else the first entrance. */
export function mainEntrance(room: Room) {
  return room.entrances.find((e) => e.side === "front") ?? room.entrances[0];
}
