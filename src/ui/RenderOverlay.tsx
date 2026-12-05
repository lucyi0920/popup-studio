import { useStore } from "../store";

export function RenderOverlay() {
  const rv = useStore((s) => s.renderView);
  if (!rv) return null;
  const cur = rv.items[rv.index] ?? rv.items[0];
  const go = (i: number) => useStore.setState({ renderView: { ...rv, index: i } });
  return (
    <div className="fade-up" style={{ position: "absolute", inset: 0, background: "rgba(245,244,241,0.97)", display: "flex", flexDirection: "column", padding: 20, gap: 12, zIndex: 5 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="small" style={{ fontWeight: 600 }}>Client concept</span>
        <div style={{ display: "flex", background: "var(--soft)", borderRadius: 999, padding: 3 }}>
          {rv.items.map((it, i) => (
            <button key={i} className={`btn ${i === rv.index ? "on" : ""}`} style={{ border: 0 }} onClick={() => go(i)}>
              {it.label}
            </button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        <button className="btn" onClick={() => useStore.setState({ renderView: null })}>
          Close
        </button>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "1fr 2.2fr", gap: 16, alignItems: "center" }}>
        <figure style={{ margin: 0 }}>
          <img src={cur.src} alt="3D layout" style={{ width: "100%", borderRadius: 12, border: "1px solid var(--line)", background: "#fff" }} />
          <figcaption className="small muted" style={{ marginTop: 6 }}>3D layout used for simulation · {cur.label}</figcaption>
        </figure>
        <figure style={{ margin: 0, minHeight: 0 }}>
          <img src={cur.img} alt={cur.label} style={{ width: "100%", maxHeight: "calc(100vh - 200px)", objectFit: "contain", borderRadius: 12, boxShadow: "var(--shadow)" }} />
          <figcaption className="small muted" style={{ marginTop: 6 }}>AI-generated concept preview{cur.sample ? " · sample render" : ""}</figcaption>
        </figure>
      </div>
    </div>
  );
}
