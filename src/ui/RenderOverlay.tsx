import { useStore } from "../store";

export function RenderOverlay() {
  const rv = useStore((s) => s.renderView);
  if (!rv) return null;
  return (
    <div className="fade-up" style={{ position: "absolute", inset: 0, background: "rgba(245,244,241,0.96)", display: "grid", gridTemplateColumns: "1fr 1.6fr", gap: 16, padding: 20, alignItems: "center", zIndex: 5 }}>
      <figure style={{ margin: 0 }}>
        <img src={rv.src} alt="3D layout" style={{ width: "100%", borderRadius: 12, border: "1px solid var(--line)", background: "#fff" }} />
        <figcaption className="small muted" style={{ marginTop: 6 }}>Verified 3D layout (source of truth)</figcaption>
      </figure>
      <figure style={{ margin: 0 }}>
        <img src={rv.img} alt="Concept render" style={{ width: "100%", borderRadius: 12, boxShadow: "var(--shadow)" }} />
        <figcaption className="small muted" style={{ marginTop: 6 }}>Client concept visualisation · Nano Banana</figcaption>
      </figure>
      <button className="btn" style={{ position: "absolute", top: 14, right: 14 }} onClick={() => useStore.setState({ renderView: null })}>
        Close
      </button>
    </div>
  );
}
