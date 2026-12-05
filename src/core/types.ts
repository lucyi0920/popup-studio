import { z } from "zod";

export const MATERIAL_IDS = [
  "travertine",
  "oak",
  "brass",
  "ivory-plaster",
  "linen",
  "frosted-glass",
  "chrome",
  "cobalt-lacquer",
  "mirror",
  "concrete",
  "olive-velvet",
  "frosted-acrylic",
] as const;
export const MaterialId = z.enum(MATERIAL_IDS);
export type MaterialId = z.infer<typeof MaterialId>;

export const ZONES = ["entrance", "hero", "scent-bar", "product-wall", "photo-spot", "checkout"] as const;
export const Zone = z.enum(ZONES);
export type Zone = z.infer<typeof Zone>;

export const CATEGORIES = ["display", "table", "shelf", "counter", "seating", "photo", "decor"] as const;
export const Category = z.enum(CATEGORIES);
export type Category = z.infer<typeof Category>;

const num = z.number().finite();
const dim = num.min(0.02).max(2.8);
const vec2 = z.array(num).length(2);
const vec3 = z.array(num).length(3);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const ShapeParams = z.union([
  z.object({ w: dim, h: dim, d: dim, r: num.min(0).max(1.4).optional() }),
  z.object({ rTop: num.min(0).max(1.4), rBottom: num.min(0).max(1.4), h: dim }),
  z.object({ points: z.array(vec2).min(3).max(16) }),
  z.object({ outline: z.array(vec2).min(3).max(16), h: dim }),
  z.object({ w: dim, h: dim, t: num.min(0.02).max(0.6), d: dim }),
]);

export const Part = z.object({
  shape: z.enum(["box", "roundedBox", "cylinder", "lathe", "extrude", "arch"]),
  params: z.record(z.string(), z.any()),
  offset: vec3,
  rotationY: num.optional(),
  material: MaterialId,
  tint: hex.optional(),
});
export type Part = z.infer<typeof Part>;

export const Surface = z.object({ y: num.min(0).max(2.8), w: dim, d: dim, offset: vec2 });
export type Surface = z.infer<typeof Surface>;

export const FixtureDef = z.object({
  id: z.string().min(1).max(40),
  name: z.string().min(1).max(60),
  category: Category,
  parts: z.array(Part).min(1).max(12),
  surfaces: z.array(Surface).max(6),
  wallMounted: z.boolean().optional(),
  signature: z.boolean().optional(),
  origin: z.enum(["preset", "gemini"]),
});
export type FixtureDef = z.infer<typeof FixtureDef>;

export const Fixture = z.object({
  id: z.string().min(1).max(40),
  defId: z.string(),
  zone: Zone,
  position: vec2,
  rotationY: num,
  label: z.string().max(60).optional(),
  materialOverrides: z.record(z.string(), MaterialId).optional(),
  locked: z.boolean(),
  userModified: z.boolean(),
  source: z.enum(["ai", "user"]),
});
export type Fixture = z.infer<typeof Fixture>;

export const ProductProfile = z.object({
  id: z.string(),
  name: z.string(),
  points: z.array(vec2).min(3).max(24),
  color: hex,
  capColor: hex,
  glass: z.boolean(),
});
export type ProductProfile = z.infer<typeof ProductProfile>;

export const Product = z.object({
  id: z.string(),
  profileId: z.string(),
  parentId: z.string(),
  surface: z.number().int().min(0),
  local: vec2,
});
export type Product = z.infer<typeof Product>;

export type Side = "front" | "back" | "left" | "right";
export type WallKind = "solid" | "glass" | "open";
export interface Entrance {
  side: Side;
  offset: number;
  width: number;
}
export interface Room {
  template: "boutique" | "shophouse" | "atrium" | "booth";
  width: number;
  depth: number;
  height: number;
  walls: Record<Side, WallKind>;
  entrances: Entrance[];
}

export const Brand = z.object({
  name: z.string(),
  style: z.string(),
  palette: z.object({ primary: hex, secondary: hex, accent: hex, floor: hex, wall: hex }),
  materials: z.array(MaterialId).min(2).max(6),
  mood: z.string(),
  rules: z.array(z.string()).max(8),
  wallGraphicUrl: z.string().optional(),
  wallGraphicSource: z.enum(["gemini", "upload", "blend"]).optional(),
});
export type Brand = z.infer<typeof Brand>;

export interface VisitorProfile {
  visitors: number; // people simulated
  mix: { browser: number; experiencer: number; buyer: number }; // shares, sum ≈ 1
  dwellScale: number; // 0.6 (quick) – 1.6 (lingering)
  rationale: string;
  source: "default" | "gemini" | "user";
}

export const JOURNEY_STAGES = ["attract", "discover", "engage", "share", "convert"] as const;
export type JourneyStage = (typeof JOURNEY_STAGES)[number];

/** One step of the customer journey, anchored to a real fixture. Dwell is an assumption, not a measurement. */
export interface JourneyStep {
  stage: JourneyStage;
  title: string;
  activity: string;
  fixtureId: string;
  dwellSeconds: number;
  optional: boolean;
}

export interface ExperienceConcept {
  name: string;
  whyVisit: string;
  signatureExperience: string;
}

export interface Scene {
  revision: number;
  visitors?: VisitorProfile;
  concept?: ExperienceConcept;
  journey?: JourneyStep[];
  room: Room;
  brand: Brand;
  defs: FixtureDef[];
  fixtures: Fixture[];
  profiles: ProductProfile[];
  products: Product[];
}

export type Vec2 = [number, number];
