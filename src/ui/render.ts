import { useStore } from "../store";
import { captureCanvas } from "../three/capture";
import type { ViewKey } from "../three/cameraBridge";
import { generateImage } from "../ai/api";
import { MATERIALS } from "../core/materials";
import { pushMsg } from "./flow";

const VIEWS: { key: ViewKey; label: string; camera: string }[] = [
  { key: "front", label: "Shopfront", camera: "an eye-level photograph taken from the mall concourse, looking straight into the pop-up through its open front, perspective camera at 1.6 m height" },
  { key: "iso", label: "3/4 view", camera: "the same elevated 3/4 isometric camera angle with cutaway walls" },
  { key: "top", label: "Plan view", camera: "a straight-down overhead architectural view, like a beautifully lit floor plan photograph" },
];

export interface RenderItem {
  label: string;
  img: string;
  src: string;
}

export async function renderForClient() {
  const st = useStore.getState();
  const scene = st.scene;
  if (!scene) return;
  st.setBusy("Nano Banana is rendering three client views from the 3D layout…");
  try {
    const shots: { v: (typeof VIEWS)[number]; shot: string }[] = [];
    for (const v of VIEWS) {
      const shot = await captureCanvas(undefined, 1024, { clean: true, view: v.key });
      if (shot) shots.push({ v, shot });
    }
    if (!shots.length) throw new Error("could not capture the 3D view");
    const b = scene.brand;
    const concept = scene.concept ? ` Experience concept: ${scene.concept.name}: ${scene.concept.signatureExperience}.` : "";
    const results = await Promise.allSettled(
      shots.map(({ v, shot }) =>
        generateImage(
          `Photorealistic architectural interior render of THIS exact pop-up store layout shown in the reference image.
Keep every fixture's position, count, shape and proportions exactly as in the reference. Render it as ${v.camera}.
Brand mood: ${b.style}. ${b.mood}.${concept}
Materials: ${b.materials.map((m) => MATERIALS[m]?.label ?? m).join(", ")}. Palette: ${Object.values(b.palette).join(", ")}.
Soft natural light, realistic shadows and reflections, high-end retail photography, small cosmetic bottles on the displays, no people, no text, no logos.`,
          [{ mimeType: "image/jpeg", data: shot }],
        ).then((img) => {
          st.log({ kind: "model", title: `Client render · ${v.label}`, model: img.model, ms: img.ms, cost: img.estCostUSD });
          return { label: v.label, img: `data:${img.mimeType};base64,${img.data}`, src: `data:image/jpeg;base64,${shot}` } as RenderItem;
        }),
      ),
    );
    const items = results.filter((r): r is PromiseFulfilledResult<RenderItem> => r.status === "fulfilled").map((r) => r.value);
    if (!items.length) throw new Error(results.find((r) => r.status === "rejected")?.reason?.message ?? "no render");
    pushMsg({ role: "render", items });
    useStore.setState({ renderView: { items, index: 0 } });
  } catch (e: any) {
    pushMsg({ role: "error", text: `Render failed: ${e.message}` });
  } finally {
    useStore.getState().setBusy(null);
  }
}
