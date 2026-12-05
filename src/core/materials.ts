import type { MaterialId } from "./types";

export interface PbrSpec {
  color: string;
  roughness: number;
  metalness: number;
  transmission?: number;
  clearcoat?: number;
  label: string;
}

export const MATERIALS: Record<MaterialId, PbrSpec> = {
  travertine: { color: "#E6DCCB", roughness: 0.85, metalness: 0, label: "Travertine" },
  oak: { color: "#B48A5E", roughness: 0.7, metalness: 0, label: "Natural oak" },
  brass: { color: "#D2AE6D", roughness: 0.32, metalness: 0.55, clearcoat: 0.4, label: "Brushed brass" },
  "ivory-plaster": { color: "#F1EBE0", roughness: 0.95, metalness: 0, label: "Ivory plaster" },
  linen: { color: "#DCD3C2", roughness: 1, metalness: 0, label: "Linen" },
  "frosted-glass": { color: "#EEF3F5", roughness: 0.35, metalness: 0, transmission: 0.6, label: "Frosted glass" },
  chrome: { color: "#E3E7EB", roughness: 0.12, metalness: 0.6, clearcoat: 0.6, label: "Polished chrome" },
  "cobalt-lacquer": { color: "#1F3FA8", roughness: 0.25, metalness: 0.1, clearcoat: 1, label: "Cobalt lacquer" },
  mirror: { color: "#EEF2F4", roughness: 0.04, metalness: 0.7, clearcoat: 1, label: "Mirror" },
  concrete: { color: "#A9A7A2", roughness: 0.9, metalness: 0, label: "Micro-concrete" },
  "olive-velvet": { color: "#6B6B3F", roughness: 1, metalness: 0, label: "Olive velvet" },
  "frosted-acrylic": { color: "#F4F6FA", roughness: 0.45, metalness: 0, transmission: 0.35, label: "Frosted acrylic" },
};

/** Indicative SGD cost per m³ of envelope volume, used only for labelled estimates. */
export const MATERIAL_RATE_SGD: Record<MaterialId, number> = {
  travertine: 900,
  oak: 600,
  brass: 1400,
  "ivory-plaster": 350,
  linen: 300,
  "frosted-glass": 900,
  chrome: 1300,
  "cobalt-lacquer": 700,
  mirror: 800,
  concrete: 400,
  "olive-velvet": 500,
  "frosted-acrylic": 650,
};
