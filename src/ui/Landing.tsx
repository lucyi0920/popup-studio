import { useRef, useState } from "react";
import { SAMPLE_BRIEFS, type SampleBrief } from "../core/samples";
import { toInline, type InlineImage } from "../ai/api";
import { startFlow } from "./flow";
import { deleteDesign, openDesign, useHistory } from "./history";
import { useStore } from "../store";
import { Gallery } from "./Gallery";

export function Landing() {
  const current = useStore((s) => s.scene);
  const designs = useHistory((s) => s.designs);
  const [brief, setBrief] = useState("");
  const [mood, setMood] = useState<InlineImage[]>([]);
  const [product, setProduct] = useState<InlineImage | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeSample, setActiveSample] = useState<string | null>(null);
  const moodInput = useRef<HTMLInputElement>(null);
  const prodInput = useRef<HTMLInputElement>(null);

  const useSample = async (s: SampleBrief) => {
    if (activeSample === s.id) {
      // second click on the same sample clears it
      setActiveSample(null);
      setBrief("");
      setMood([]);
      setProduct(null);
      return;
    }
    setActiveSample(s.id);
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
        {current && current.fixtures.length > 0 && (
          <button className="btn" style={{ marginBottom: 18 }} onClick={() => useStore.setState({ phase: "workspace", simOn: true })}>
            ← Continue your {current.brand.name} design
          </button>
        )}
        <div className="small muted" style={{ letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 10 }}>
          Pop-up Studio · powered by Gemini 4
        </div>
        <h1 className="serif" style={{ fontSize: "clamp(32px, 6vw, 52px)", lineHeight: 1.04, margin: "0 0 14px" }}>
          Design a 3D pop-up.
          <br />
          <span className="muted">Test how visitors move.</span>
        </h1>
        <p className="muted" style={{ fontSize: 15, lineHeight: 1.6, margin: "0 0 26px", maxWidth: 600 }}>
          Gemini 4 turns your brief and moodboard into an editable 3D pop-up with a visitor journey, then tests the layout with simulated visitors and
          proposes improvements you approve.
        </p>
        <Gallery />
        <div className="small" style={{ fontWeight: 600, margin: "26px 0 10px" }}>
          Start my own design
        </div>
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
            <div style={{ display: "flex", gap: 20, margin: "6px 0 12px", flexWrap: "wrap", alignItems: "flex-start" }}>
              {mood.length > 0 && (
                <div>
                  <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
                    Moodboard <span className="muted" style={{ fontWeight: 400 }}>· the look &amp; feel: colours, materials, light</span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {mood.map((m, i) => (
                      <Thumb key={i} src={m.url} alt={`Moodboard image ${i + 1}`} onRemove={() => setMood(mood.filter((_, j) => j !== i))} />
                    ))}
                  </div>
                </div>
              )}
              {product && (
                <div>
                  <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
                    Product <span className="muted" style={{ fontWeight: 400 }}>· becomes the 3D bottle</span>
                  </div>
                  <Thumb src={product.url} alt="Hero product" outlined onRemove={() => setProduct(null)} />
                </div>
              )}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button className="btn" onClick={() => moodInput.current?.click()} title="Up to 4 reference images that capture your brand's look & feel: colours, materials, lighting, atmosphere. Gemini turns them into a palette and material system.">
              + Moodboard
            </button>
            <button className="btn" onClick={() => prodInput.current?.click()} title="One photo of your hero product. Gemini reads its shape and turns it into the 3D bottle on your displays.">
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
        {mood.length === 0 && !product && (
          <div className="small muted" style={{ marginTop: 10, lineHeight: 1.5 }}>
            Optional: a <b style={{ fontWeight: 600 }}>moodboard</b> (up to 4 images of the look &amp; feel you want) and a <b style={{ fontWeight: 600 }}>product photo</b> (your hero item, rebuilt in 3D).
          </div>
        )}
        <div style={{ display: "flex", gap: 8, marginTop: 14, alignItems: "center", flexWrap: "wrap" }}>
          <span className="small muted">Or fill the form with a sample brief:</span>
          {Object.values(SAMPLE_BRIEFS).map((s) => (
            <button key={s.id} className={`btn ${activeSample === s.id ? "on" : ""}`} onClick={() => useSample(s)} disabled={loading} title={activeSample === s.id ? "Click again to clear" : undefined}>
              Use {s.label.split(" — ")[0]}’s brief
              {activeSample === s.id ? "  ×" : ""}
            </button>
          ))}
        </div>
        {designs.length > 0 && (
          <div style={{ marginTop: 30 }}>
            <div className="small" style={{ fontWeight: 600, marginBottom: 10 }}>
              Your designs
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 10 }}>
              {designs.map((d) => (
                <div key={d.id} className="card" style={{ position: "relative", overflow: "hidden" }}>
                  <button onClick={() => openDesign(d.id)} style={{ display: "block", width: "100%", border: 0, padding: 0, background: "transparent", textAlign: "left" }}>
                    <div style={{ height: 96, background: "var(--soft)" }}>{d.thumb && <img src={d.thumb} alt="" style={{ width: "100%", height: 96, objectFit: "cover", display: "block" }} />}</div>
                    <div style={{ padding: "8px 10px" }}>
                      <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.brand}</div>
                      <div className="small muted" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.concept ?? d.template}</div>
                      <div className="small muted">{new Date(d.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                    </div>
                  </button>
                  <button title="Remove from history" onClick={() => deleteDesign(d.id)} style={{ position: "absolute", top: 6, right: 6, border: 0, borderRadius: 999, width: 22, height: 22, background: "rgba(255,255,255,0.9)", fontSize: 12, lineHeight: "22px", padding: 0 }}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Thumb({ src, alt, onRemove, outlined }: { src: string; alt: string; onRemove: () => void; outlined?: boolean }) {
  return (
    <div style={{ position: "relative" }}>
      <img src={src} alt={alt} style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 10, outline: outlined ? "2px solid var(--ink)" : undefined, display: "block" }} />
      <button
        onClick={onRemove}
        title="Remove"
        aria-label={`Remove ${alt}`}
        style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: 10, border: "1px solid var(--line)", background: "#fff", fontSize: 12, lineHeight: "18px", padding: 0, boxShadow: "0 1px 4px rgba(0,0,0,0.15)" }}
      >
        ×
      </button>
    </div>
  );
}
