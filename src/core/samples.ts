import type { Brand } from "./types";

export interface SampleBrief {
  id: "aura" | "formula01";
  label: string;
  brief: string;
  brand: Brand;
  moodboard: string[];
  product: string;
}

export const SAMPLE_BRIEFS: Record<SampleBrief["id"], SampleBrief> = {
  aura: {
    id: "aura",
    label: "AURA — niche fragrance",
    brief:
      "A luxurious pop-up for AURA, my niche perfume brand, with a scent experience and a photo spot. Warm, sculptural, gallery-like. Hero product: AURA Eau de Parfum No.1.",
    brand: {
      name: "AURA",
      style: "The Gallery — warm sculptural minimalism",
      palette: { primary: "#E8DFD0", secondary: "#B9A58A", accent: "#B08D57", floor: "#D9CDBB", wall: "#F1EBE0" },
      materials: ["travertine", "oak", "brass", "ivory-plaster", "linen"],
      mood: "quiet, warm, sculptural, gallery negative space, soft amber light",
      rules: ["Few pieces, each treated like an artwork", "Rounded and turned forms, no sharp chrome", "Hero on a central axis from the door"],
    },
    moodboard: ["/brands/aura/mood-1.jpg", "/brands/aura/mood-2.jpg", "/brands/aura/mood-3.jpg", "/brands/aura/mood-4.jpg"],
    product: "/brands/aura/product.jpg",
  },
  formula01: {
    id: "formula01",
    label: "FORMULA 01 — clinical skincare",
    brief:
      "A pop-up for FORMULA 01, a clinical, futuristic skincare line. Feels like a lab: precise, bright, chrome and cobalt. Include a skin-test bar and a photo moment. Hero product: Serum 01.",
    brand: {
      name: "FORMULA 01",
      style: "The Laboratory — clinical precision",
      palette: { primary: "#EEF1F5", secondary: "#C9D1DC", accent: "#1F3FA8", floor: "#E4E7EB", wall: "#F6F7F9" },
      materials: ["chrome", "frosted-acrylic", "cobalt-lacquer", "concrete", "frosted-glass"],
      mood: "bright, precise, geometric, linear light, cobalt accents",
      rules: ["Orthogonal grid, aligned edges", "Repeated modules like lab benches", "One cobalt statement piece"],
    },
    moodboard: ["/brands/formula01/mood-1.jpg", "/brands/formula01/mood-2.jpg", "/brands/formula01/mood-3.jpg", "/brands/formula01/mood-4.jpg"],
    product: "/brands/formula01/product.jpg",
  },
};
