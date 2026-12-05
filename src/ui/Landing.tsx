import { useRef, useState } from "react";
import { SAMPLE_BRIEFS, type SampleBrief } from "../core/samples";
import { toInline, type InlineImage } from "../ai/api";
import { startFlow } from "./flow";

export function Landing() {
  const [brief, setBrief] = useState("");
  const [mood, setMood] = useState<InlineImage[]>([]);
  const [product, setProduct] = useState<InlineImage | null>(null);
  const [loading, setLoading] = useState(false);
  const moodInput = useRef<HTMLInputElement>(null);
  const prodInput = useRef<HTMLInputElement>(null);

  const useSample = async (s: SampleBrief) => {
    setLoading(true);
    setBrief(s.brief);
    const [m, p] = await Promise.all([Promise.all(s.moodboard.map((u) => toInline(u, 640))), toInline(s.product, 640)]);
    setMood(m);
    setProduct(p);
    setLoading(false);
  };
  const go = () => brief.trim() && startFlow(brief.trim(), mood, product);

  return (
    <div style={{ minHeight: "100%", display: "grid", placeItems: "center", padding: 24, background: "radial-gradient(1200px 600px at 50% -10%, #fff 0%, var(--bg) 60%)" }}>
      <div style={{ width: "min(760px, 100%)" }} className="fade-up">
        <div className="small muted" style={{ letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 10 }}>
          Pop-up Studio · powered by Gemini 4
        </div>
        <h1 className="serif" style={{ fontSize: 52, lineHeight: 1.04, margin: "0 0 14px" }}>
          Describe your pop-up.
          <br />
          <span className="muted">Gemini designs it, then proves it works.</span>
        </h1>
        <p className="muted" style={{ fontSize: 15, lineHeight: 1.6, margin: "0 0 26px", maxWidth: 600 }}>
          A spatial creative director for small beauty &amp; fragrance brands: brief and moodboard in, an editable 3D store out — with visitor
          simulation, honest metrics and an AI that improves the layout on its own.
        </p>
        <div className="card" style={{ padding: 16 }}>
          <textarea
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && go()}
            placeholder="e.g. A luxurious pop-up for my niche perfume brand, with a scent experience and a photo spot."
            rows={3}
            style={{ width: "100%", border: 0, outline: "none", resize: "none", fontSize: 17, lineHeight: 1.5, font: "inherit", background: "transparent" }}
          />
          {(mood.length > 0 || product) && (
            <div style={{ display: "flex", gap: 8, margin: "6px 0 10px", flexWrap: "wrap" }}>
              {mood.map((m, i) => (
                <img key={i} src={m.url} alt="" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 10 }} />
              ))}
              {product && (
                <div style={{ position: "relative" }}>
                  <img src={product.url} alt="" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 10, outline: "2px solid var(--ink)" }} />
                  <span className="chip" style={{ position: "absolute", bottom: -8, left: 4, fontSize: 10, padding: "1px 6px" }}>
                    product
                  </span>
                </div>
              )}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button className="btn" onClick={() => moodInput.current?.click()}>
              + Moodboard
            </button>
            <button className="btn" onClick={() => prodInput.current?.click()}>
              + Product photo
            </button>
            <input ref={moodInput} type="file" accept="image/*" multiple hidden onChange={async (e) => setMood(await Promise.all([...(e.target.files ?? [])].slice(0, 4).map((f) => toInline(f, 640))))} />
            <input ref={prodInput} type="file" accept="image/*" hidden onChange={async (e) => e.target.files?.[0] && setProduct(await toInline(e.target.files[0], 640))} />
            <div style={{ flex: 1 }} />
            <button className="btn primary" disabled={!brief.trim() || loading} onClick={go} style={{ padding: "9px 18px" }}>
              Start designing →
            </button>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 14, alignItems: "center", flexWrap: "wrap" }}>
          <span className="small muted">Try a sample brand:</span>
          {Object.values(SAMPLE_BRIEFS).map((s) => (
            <button key={s.id} className="btn" onClick={() => useSample(s)} disabled={loading}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="small" style={{ marginTop: 10 }}>
          <a href="/?demo" style={{ color: "var(--ink-2)" }}>
            Short on time? Open a layout Gemini 4 generated earlier →
          </a>
        </div>
        <div className="small muted" style={{ marginTop: 28, lineHeight: 1.6 }}>
          Gemini 4 (Hydrogen · Neon) · Nano Banana · Vertex AI · Cloud Run. Sample brands and their imagery are fictional and AI-generated.
        </div>
      </div>
    </div>
  );
}
