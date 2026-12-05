import { useStore } from "../store";
import { captureCanvas } from "../three/capture";
import { generateImage } from "../ai/api";
import { MATERIALS } from "../core/materials";
import { pushMsg } from "./flow";

export async function renderForClient() {
  const st = useStore.getState();
  const scene = st.scene;
  if (!scene) return;
  st.setBusy("Nano Banana is rendering a client concept from the 3D layout…");
  try {
    const shot = await captureCanvas(undefined, 1024, { clean: true });
    if (!shot) throw new Error("could not capture the 3D view");
    const b = scene.brand;
    const prompt = `Photorealistic architectural interior render of THIS exact pop-up store layout shown in the reference image.
Keep every fixture's position, count, shape and proportions exactly as in the reference; keep the same camera angle (isometric 3/4 view, cutaway walls).
Brand: ${b.name} — ${b.style}. Mood: ${b.mood}.
Materials: ${b.materials.map((m) => MATERIALS[m]?.label ?? m).join(", ")}. Palette: ${Object.values(b.palette).join(", ")}.
Soft natural daylight, realistic shadows and reflections, high-end retail photography, small perfume bottles on the displays, no people, no text, no logos.`;
    const img = await generateImage(prompt, [{ mimeType: "image/jpeg", data: shot }]);
    st.log({ kind: "model", title: "Client concept render (from 3D screenshot)", model: img.model, ms: img.ms, cost: img.estCostUSD });
    const view = { img: `data:${img.mimeType};base64,${img.data}`, src: `data:image/jpeg;base64,${shot}` };
    pushMsg({ role: "render", ...view });
    useStore.setState({ renderView: view });
  } catch (e: any) {
    pushMsg({ role: "error", text: `Render failed: ${e.message}` });
  } finally {
    useStore.getState().setBusy(null);
  }
}
