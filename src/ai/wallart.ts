import { useStore } from "../store";
import { pushMsg } from "../ui/flow";
import { generateImage } from "./api";
import { MATERIALS } from "../core/materials";

/** Downscale a generated image so it fits comfortably in the scene and in saved history. */
async function shrink(dataUrl: string, maxW = 1024): Promise<string> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const k = Math.min(1, maxW / img.width);
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}

/** Nano Banana designs a brand wall graphic that is applied to the solid walls of the 3D room. */
export async function generateWallArt(request = "") {
  const st = useStore.getState();
  const scene = st.scene;
  if (!scene) return;
  st.setBusy("Nano Banana is designing the wall graphics…");
  try {
    const b = scene.brand;
    const concept = scene.concept ? `Experience concept: ${scene.concept.name}: ${scene.concept.signatureExperience}. ` : "";
    const img = await generateImage(
      `A wide, seamless large-format wall graphic (mural) for the back wall of a retail pop-up, 2:1 landscape.
${concept}Brand style: ${b.style}. Mood: ${b.mood}. Palette: ${Object.values(b.palette).join(", ")}. Materials nearby: ${b.materials.map((m) => MATERIALS[m]?.label ?? m).join(", ")}.
${request ? `Direction from the user: ${request}. ` : ""}Abstract or botanical/graphic artwork printed flat on the wall, gallery quality, calm enough to sit behind products, flat front-on view of the artwork only, no room, no furniture, no people, no text, no letters, no logos.`,
    );
    const url = await shrink(`data:${img.mimeType};base64,${img.data}`);
    st.log({ kind: "model", title: "Wall graphic", model: img.model, ms: img.ms, cost: img.estCostUSD, detail: "applied to the solid walls in 3D" });
    const cur = useStore.getState().scene!;
    useStore.getState().commit({ ...cur, brand: { ...cur.brand, wallGraphicUrl: url } });
    pushMsg({ role: "ai", text: "I designed a wall graphic from your brand palette and concept and applied it to the solid walls. Undo removes it; ask again for another direction (e.g. \"more botanical\")." });
  } catch (e: any) {
    pushMsg({ role: "error", text: `Wall graphic failed: ${e.message}` });
  } finally {
    useStore.getState().setBusy(null);
  }
}
