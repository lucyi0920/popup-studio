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

/** Apply the user's own image to the walls as-is. */
export async function uploadWallArt(file: File) {
  const st = useStore.getState();
  const cur = st.scene;
  if (!cur) return;
  const url = await shrink(URL.createObjectURL(file));
  st.commit({ ...cur, brand: { ...cur.brand, wallGraphicUrl: url, wallGraphicSource: "upload" } });
  st.log({ kind: "note", title: "Your wall image applied", detail: "printed as-is on the solid walls" });
  pushMsg({ role: "ai", text: "Your image is on the walls as-is. Press ✦ Blend if you want Nano Banana to extend it to the wall's proportions and harmonise it with the brand palette." });
}

/** Nano Banana designs a wall graphic (or blends the user's uploaded image) and it is applied to the solid walls in 3D. */
export async function generateWallArt(request = "") {
  const st = useStore.getState();
  const scene = st.scene;
  if (!scene) return;
  st.setBusy("Nano Banana is designing the wall graphics…");
  try {
    const b = scene.brand;
    const ref = b.wallGraphicSource === "upload" && b.wallGraphicUrl ? b.wallGraphicUrl : null;
    const concept = scene.concept ? `Experience concept: ${scene.concept.name}: ${scene.concept.signatureExperience}. ` : "";
    const img = await generateImage(
      ref
        ? `Turn the reference image into a wide, seamless large-format wall graphic (2:1 landscape) for the back wall of a retail pop-up.
Keep its subject, composition and character recognisable; extend it outward to fill the wide format and harmonise its colours with the palette ${Object.values(b.palette).join(", ")}. Flat front-on artwork only, no room, no furniture, no people, no added text or logos.${request ? ` Direction: ${request}.` : ""}`
        : `A wide, seamless large-format wall graphic (mural) for the back wall of a retail pop-up, 2:1 landscape.
${concept}Brand style: ${b.style}. Mood: ${b.mood}. Palette: ${Object.values(b.palette).join(", ")}. Materials nearby: ${b.materials.map((m) => MATERIALS[m]?.label ?? m).join(", ")}.
${request ? `Direction from the user: ${request}. ` : ""}Abstract or botanical/graphic artwork printed flat on the wall, gallery quality, calm enough to sit behind products, flat front-on view of the artwork only, no room, no furniture, no people, no text, no letters, no logos.`,
      ref ? [{ mimeType: "image/jpeg", data: ref.split(",")[1] }] : [],
    );
    const url = await shrink(`data:${img.mimeType};base64,${img.data}`);
    st.log({ kind: "model", title: ref ? "Wall graphic · blended from your image" : "Wall graphic", model: img.model, ms: img.ms, cost: img.estCostUSD, detail: "applied to the solid walls in 3D" });
    const cur = useStore.getState().scene!;
    useStore.getState().commit({ ...cur, brand: { ...cur.brand, wallGraphicUrl: url, wallGraphicSource: ref ? "blend" : "gemini" } });
    pushMsg({
      role: "ai",
      text: ref
        ? "I extended your image to the wall's proportions and harmonised it with the brand palette. Undo brings back the original."
        : "I designed a wall graphic from your brand palette and concept and applied it to the solid walls. Undo removes it; ask again for another direction (e.g. \"more botanical\").",
    });
  } catch (e: any) {
    pushMsg({ role: "error", text: `Wall graphic failed: ${e.message}` });
  } finally {
    useStore.getState().setBusy(null);
  }
}
