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
