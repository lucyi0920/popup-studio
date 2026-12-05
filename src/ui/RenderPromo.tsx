import { useStore } from "../store";
import { handleCommand } from "./commands";

const VIEWS = [
  { key: "front", label: "Shopfront" },
  { key: "iso", label: "3/4 view" },
  { key: "top", label: "Plan view" },
];

/** Invites people to see the 3D layout as a client-ready image: bundled sample renders for an untouched example, a live render otherwise. */
export function RenderPromo({ exampleId, revision }: { exampleId?: string; revision?: number }) {
  const scene = useStore((s) => s.scene);
  const busy = useStore((s) => s.busy);
  const untouched = !!exampleId && scene?.revision === revision;
  const open = () => {
    if (untouched && exampleId) {
      useStore.setState({
        renderView: {
          index: 0,
          items: VIEWS.map((v) => ({ label: v.label, img: `/examples/${exampleId}-render-${v.key}.jpg`, src: `/examples/${exampleId}-src-${v.key}.jpg`, sample: true })),
        },
      });
    } else handleCommand("Render for client");
  };
  return (
    <div className="card fade-up" style={{ margin: "12px 0", overflow: "hidden" }}>
      {untouched && exampleId ? (
        <img src={`/examples/${exampleId}-render-front.jpg`} alt="Shopfront concept preview" onClick={open} style={{ width: "100%", height: 150, objectFit: "cover", display: "block", cursor: "zoom-in" }} />
      ) : null}
      <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{untouched ? "See it in a mall" : "See this layout as a client image"}</div>
          <div className="small muted">{untouched ? "Shopfront, 3/4 and plan views · sample render" : "Shopfront, 3/4 and plan views · about 50 s"}</div>
        </div>
        <button className="btn primary" disabled={!!busy} onClick={open}>
          {untouched ? "See it in a mall →" : "Render this layout →"}
        </button>
      </div>
    </div>
  );
}
