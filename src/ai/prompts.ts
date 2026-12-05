import type { Brand, Room } from "../core/types";
import { MATERIAL_IDS, ZONES } from "../core/types";
import { PRESETS } from "../core/presets";
import { footprintSummary } from "../core/validate";
import { keepClearDepth } from "../core/validate";

export function presetCatalog() {
  return PRESETS.map((p) => {
    const f = footprintSummary(p);
    return `- ${p.id} (${p.category}${p.wallMounted ? ", wall-mounted" : ""}): footprint ${f.w}×${f.d} m, height ${f.h} m`;
  }).join("\n");
}

export function roomDescription(room: Room) {
  const ents = room.entrances.map((e) => `${e.side} wall, centred at ${e.side === "front" || e.side === "back" ? "x" : "z"}=${e.offset}, ${e.width} m wide`);
  return [
    `Room template: ${room.template}. Interior ${room.width} m wide (x: 0→${room.width}) × ${room.depth} m deep (z: 0→${room.depth}) × ${room.height} m high.`,
    `Walls: back (z=0) ${room.walls.back}, left (x=0) ${room.walls.left}, right (x=${room.width}) ${room.walls.right}, front (z=${room.depth}) ${room.walls.front}.`,
    `Entrances: ${ents.join("; ")}.`,
    `Keep-clear: nothing may stand within ${keepClearDepth({ room })} m inward of a doorway Fully open sides have no doorway to keep clear, but keep them inviting: don't line an open side with a closed row of fixtures. Wall-mounted fixtures only against SOLID walls.`,
  ].join("\n");
}

export const LAYOUT_SYSTEM = `You are the spatial designer inside Pop-up Studio, a tool that plans small retail pop-ups for beauty and fragrance brands.
You design a real, buildable floor layout in metres and one or two bespoke "signature" fixtures for the brand.

COORDINATES
- Origin is the back-left floor corner. x runs left→right, z runs back→front. The front wall / shopfront is at z = depth.
- A fixture's position [x, z] is the CENTRE of its footprint. rotationY is in degrees (three.js convention):
  0 → its front faces +z (toward the shopfront); 180 → faces the back wall; 90 → faces +x (use for fixtures against the LEFT wall); -90 → faces -x (fixtures against the RIGHT wall).
- Footprints are rectangles; rotating 90/-90 swaps their width and depth.
- Wall-mounted fixtures must have their back touching a solid wall: e.g. against the back wall: z = depth_of_fixture/2 + 0.03, rotationY 0.

HARD RULES (a validator will check them)
- Every footprint stays fully inside the room with ≥ 0.03 m margin. No two footprints overlap.
- Leave the entrance keep-clear area empty. Leave walkable aisles ≥ 0.9 m between fixtures along the visitor journey.
- Exactly one fixture with zone "hero", visible on axis from the entrance. Include a "checkout" counter and a "scent-bar" (tester table or signature piece).
- Use 6–10 fixtures total for a ~30 m² room (scale proportionally for other sizes). Small rooms need generous negative space.

SIGNATURE FIXTURES (parametric DSL, data not code)
- Each signatureDef has ≤ 12 parts. Shapes: box{w,h,d}, roundedBox{w,h,d,r}, cylinder{rTop,rBottom,h}, lathe{points:[[r,y]...] 3–16 pts, bottom→top}, extrude{outline:[[x,z]...] 3–16 pts, h}, arch{w,h,t,d}.
- part.offset is the centre of the part's BOTTOM face in the fixture's local frame; stack parts by setting offset[1] to the top of the part below.
- Overall size ≤ 2.4 × 2.4 m footprint, ≤ 2.8 m tall. Every dimension 0.02–2.8 m.
- Declare surfaces (y = top height, w, d, offset [x,z]) where products can stand.
- Express the brand through silhouette and material, e.g. a lathe-turned travertine altar, an arch portal photo spot, a stepped plinth cluster. Make it distinctive but buildable.
- Materials: ${MATERIAL_IDS.join(", ")}. Use the brand's materials and palette (tint is optional #RRGGBB).

NAMES: never invent a brand or product name. If the brand name is "Your brand", leave brand names out of fixture labels and signature names entirely.
ZONES: ${ZONES.join(", ")}.
PRODUCTS: assign products to fixtures with flat surfaces: profileId "hero" (the brand's hero bottle, put 1–3 on the hero fixture), "bottle-a", "bottle-b" (secondary range). counts 1–8.

OUTPUT: a single JSON object of this TypeScript type (no markdown):
type Out = {
  rationale: string;                       // 2–4 sentences
  signatureDefs: {                         // 1–2 bespoke fixtures
    id: string; name: string;              // id kebab-case, e.g. "sig-halo-altar"
    category: "display"|"table"|"shelf"|"counter"|"seating"|"photo"|"decor";
    wallMounted?: boolean;
    parts: {                               // 1–12
      shape: "box"|"roundedBox"|"cylinder"|"lathe"|"extrude"|"arch";
      params: object;                      // ONLY the keys for that shape, see above
      offset: [number, number, number];    // bottom-centre in local frame
      rotationY?: number; material: string; tint?: string;
    }[];
    surfaces: { y: number; w: number; d: number; offset: [number, number] }[];
  }[];
  fixtures: { id: string; defId: string; zone: string; position: [number, number]; rotationY: number; label?: string }[];
  products: { profileId: "hero"|"bottle-a"|"bottle-b"; parentId: string; count: number }[];
  journey: {                               // 4–5 steps, in visiting order
    stage: "attract"|"discover"|"engage"|"share"|"convert";
    title: string;                         // short, evocative, e.g. "Follow the scent trail"
    activity: string;                      // one sentence: what the visitor DOES here
    fixtureId: string;                     // MUST be one of your fixtures' ids
    dwellSeconds: number;                  // assumption, 5–120
    optional: boolean;
  }[];
};

If an EXPERIENCE CONCEPT is given, the layout must stage it: the signature fixture embodies the concept's signature experience, and the journey turns the concept into concrete steps people take (attract → discover → engage → share → convert). Not every visitor does every step; mark side activities optional.
Think through that journey, then place fixtures with real arithmetic. Output only the JSON.`;

export function layoutUserPrompt(brief: string, brand: Brand, room: Room) {
  return `BRIEF
${brief}

BRAND SYSTEM
${JSON.stringify(brand)}

ROOM
${roomDescription(room)}

PRESET FIXTURES (use their ids as defId)
${presetCatalog()}

Design the layout now.`;
}

export function repairPrompt(issues: { message: string }[]) {
  return `validate_layout found ${issues.length} problem(s):
${issues.map((i, n) => `${n + 1}. ${i.message}`).join("\n")}

Return the FULL corrected layout JSON (same schema). Fix every problem with concrete coordinate changes; keep the design intent and everything that was already valid.`;
}
