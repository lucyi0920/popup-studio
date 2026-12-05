import { CATEGORIES, MATERIAL_IDS, ZONES } from "../core/types";

const num = { type: "number" };
const vec = (_n: number) => ({ type: "array", items: num });

export const PART_SCHEMA = {
  type: "object",
  properties: {
    shape: { type: "string", enum: ["box", "roundedBox", "cylinder", "lathe", "extrude", "arch"] },
    params: {
      type: "object",
      description:
        "box:{w,h,d} roundedBox:{w,h,d,r} cylinder:{rTop,rBottom,h} lathe:{points:[[r,y],...]} extrude:{outline:[[x,z],...],h} arch:{w,h,t,d}",
      properties: {
        w: num,
        h: num,
        d: num,
        r: num,
        t: num,
        rTop: num,
        rBottom: num,
        points: { type: "array", items: vec(2) },
        outline: { type: "array", items: vec(2) },
      },
    },
    offset: { ...vec(3), description: "[x, y, z] of the centre of the part's BOTTOM face, in the fixture's local frame (m)" },
    rotationY: { type: "number", description: "degrees, optional" },
    material: { type: "string", enum: [...MATERIAL_IDS] },
    tint: { type: "string", description: "optional #RRGGBB colour override" },
  },
  required: ["shape", "params", "offset", "material"],
};

export const FIXTURE_DEF_SCHEMA = {
  type: "object",
  properties: {
    id: { type: "string", description: "kebab-case, unique, e.g. 'sig-halo-arch'" },
    name: { type: "string" },
    category: { type: "string", enum: [...CATEGORIES] },
    parts: { type: "array", items: PART_SCHEMA },
    surfaces: {
      type: "array",
      description: "flat tops where products can stand",
      items: {
        type: "object",
        properties: { y: num, w: num, d: num, offset: vec(2) },
        required: ["y", "w", "d", "offset"],
      },
    },
    wallMounted: { type: "boolean" },
  },
  required: ["id", "name", "category", "parts", "surfaces"],
};

export const FIXTURE_SCHEMA = {
  type: "object",
  properties: {
    id: { type: "string", description: "unique, e.g. 'plinth-1'" },
    defId: { type: "string", description: "a preset id or one of your signatureDefs ids" },
    zone: { type: "string", enum: [...ZONES] },
    position: { ...vec(2), description: "[x, z] centre of the footprint in room coordinates (m)" },
    rotationY: { type: "number", description: "degrees; 0 = front faces +z (toward the shopfront)" },
    label: { type: "string" },
  },
  required: ["id", "defId", "zone", "position", "rotationY"],
};

export const LAYOUT_SCHEMA = {
  type: "object",
  properties: {
    rationale: { type: "string", description: "2–4 sentences: the spatial idea and visitor journey" },
    signatureDefs: { type: "array", items: FIXTURE_DEF_SCHEMA },
    fixtures: { type: "array", items: FIXTURE_SCHEMA },
    products: {
      type: "array",
      items: {
        type: "object",
        properties: {
          profileId: { type: "string", enum: ["hero", "bottle-a", "bottle-b"] },
          parentId: { type: "string" },
          count: { type: "integer" },
        },
        required: ["profileId", "parentId", "count"],
      },
    },
  },
  required: ["rationale", "signatureDefs", "fixtures", "products"],
};
