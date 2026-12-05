import { pushMsg } from "./flow";

/** Routes free-text requests from the chat box once the workspace is ready. */
export async function handleCommand(text: string) {
  pushMsg({ role: "user", text });
  const t = text.toLowerCase();
  if (/render|client|photo ?real/.test(t)) {
    const { renderForClient } = await import("./render");
    return renderForClient();
  }
  if (/wall|mural|graphic|backdrop/.test(t)) {
    const { generateWallArt } = await import("../ai/wallart");
    return generateWallArt(text);
  }
  if (/reimagine|experience|memorable|shareable|instagram|immersive/.test(t)) {
    const { runReimagine } = await import("../ai/reimagine");
    return runReimagine(text);
  }
  if (/rebrand|formula|aura/.test(t)) {
    const { runRebrand } = await import("../ai/rebrand");
    return runRebrand();
  }
  const { runOptimizer } = await import("../ai/agent");
  return runOptimizer(text);
}
