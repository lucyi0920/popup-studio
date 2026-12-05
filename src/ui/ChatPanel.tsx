import { useEffect, useRef, useState } from "react";
import { useFlow, pickStyle, pickTemplate, previewTemplate, resolveProposal, decideProposal, type Msg } from "./flow";
import { ROOM_TEMPLATES } from "../core/rooms";
import type { Room } from "../core/types";
import { useStore } from "../store";
import { handleCommand } from "./commands";
import { RenderPromo } from "./RenderPromo";

const EXAMPLES = [
  "Make the hero visible from the entrance",
  "Widen the main aisle to at least 1 m",
  "Move the scent bar closer to the window",
  "Make the counter brass",
  "Rotate the bench to face the arch",
  "Make it more instagrammable",
];

export function ChatPanel() {
  const msgs = useFlow((s) => s.msgs);
  const stage = useFlow((s) => s.stage);
  const busy = useStore((s) => s.busy);
  const [text, setText] = useState("");
  const [exampleIdx, setExampleIdx] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setExampleIdx((i) => (i + 1) % EXAMPLES.length), 3500);
    return () => window.clearInterval(t);
  }, []);
  const brandName = useStore((s) => s.scene?.brand.name ?? "");
  const rebrandLabel = brandName.toUpperCase().includes("FORMULA") ? "Rebrand for AURA" : "Rebrand for FORMULA 01";
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs.length, busy]);
  const send = (t = text) => {
    if (!t.trim() || busy) return;
    setText("");
    handleCommand(t.trim());
  };
  return (
    <>
      <div style={{ flex: 1, overflow: "auto", padding: "14px 14px 8px" }}>
        {msgs.map((m) => (
          <MsgView key={m.id} m={m} />
        ))}
        {busy && (
          <div className="small pulse" style={{ color: "var(--blue)", padding: "6px 2px" }}>
            {busy}
          </div>
        )}
        <div ref={end} />
      </div>
      {stage === "ready" && (
        <div style={{ borderTop: "1px solid var(--line)", padding: 12 }}>
          <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
            Ask Gemini <span className="muted" style={{ fontWeight: 400 }}>— it edits the layout, tests it in simulation, then asks you to approve</span>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            {["Reimagine as an experience", "Fix the congestion", "Design the walls", rebrandLabel, "Render for client"].map((s) => (
              <button key={s} className="btn" style={{ fontSize: 12, padding: "5px 10px" }} onClick={() => send(s)} disabled={!!busy}>
                {s}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
              placeholder={`e.g. ${EXAMPLES[exampleIdx]}`}
              style={{ flex: 1, border: "1px solid var(--line)", borderRadius: 999, padding: "9px 14px", font: "inherit", fontSize: 13, outline: "none" }}
            />
            <button className="btn primary" onClick={() => send()} disabled={!!busy || !text.trim()}>
              Send
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function MsgView({ m }: { m: Msg }) {
  const stage = useFlow((s) => s.stage);
  if (m.role === "user")
    return (
      <div className="fade-up" style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", margin: "8px 0" }}>
        <div style={{ background: "var(--ink)", color: "#fff", padding: "9px 13px", borderRadius: "16px 16px 4px 16px", fontSize: 13.5, lineHeight: 1.45, maxWidth: "88%" }}>{m.text}</div>
        {m.images && m.images.length > 0 && (
          <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
            {m.images.map((u, i) => (
              <img key={i} src={u} alt="" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 8 }} />
            ))}
          </div>
        )}
      </div>
    );
  if (m.role === "ai")
    return (
      <div className="fade-up" style={{ margin: "10px 0", fontSize: 13.5, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>
        <span className="chip model" style={{ marginBottom: 6 }}>Gemini 4</span>
        <div style={{ marginTop: 6 }}>{m.text}</div>
      </div>
    );
  if (m.role === "error")
    return (
      <div className="fade-up small" style={{ margin: "10px 0", color: "var(--bad)", background: "#fff1f1", border: "1px solid #ffd5d5", borderRadius: 10, padding: 10 }}>
        {m.text}
      </div>
    );
  if (m.role === "assumptions")
    return (
      <div className="fade-up" style={{ margin: "6px 0 10px" }}>
        <div className="small muted" style={{ marginBottom: 6 }}>Assumptions I made (tell me if any are wrong):</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {m.items.map((a, i) => (
            <span key={i} className="chip" title={a.reason}>
              <b style={{ fontWeight: 600 }}>{a.slot}:</b> {a.value}
            </span>
          ))}
        </div>
      </div>
    );
  if (m.role === "styles" && m.selected && stage !== "style" && stage !== "space") {
    const o = m.options.find((x) => x.id === m.selected);
    return <Answered label="Concept" value={o?.label ?? ""} img={o?.img} />;
  }
  if (m.role === "templates" && m.selected && stage !== "space") {
    const tpl = ROOM_TEMPLATES[m.selected];
    return <Answered label="Space" value={`${tpl.label} · ${tpl.width}×${tpl.depth} m`} />;
  }
  if (m.role === "ready") return <ReadyCard m={m} />;
  if (m.role === "promo") return <RenderPromo exampleId={m.exampleId} revision={m.revision} />;
  if (m.role === "styles")
    return (
      <div className="fade-up" style={{ display: "grid", gap: 8, margin: "8px 0" }}>
        <div className="small" style={{ fontWeight: 600 }}>
          Step 1 of 2 · Experience concept <span className="muted" style={{ fontWeight: 400 }}>— why people come, what they do, how it looks</span>
        </div>
        {m.options.map((o) => {
          const sel = m.selected === o.id;
          const disabled = stage !== "style" && stage !== "space";
          return (
            <button
              key={o.id}
              onClick={() => pickStyle(m.id, o.id)}
              disabled={disabled && !sel}
              className="card"
              title={disabled ? undefined : "Pick a direction — you can change it until you choose the space"}
              style={{ textAlign: "left", padding: 0, overflow: "hidden", display: "grid", gridTemplateColumns: "92px 1fr", border: sel ? "2px solid var(--ink)" : undefined, opacity: disabled && !sel ? 0.5 : m.selected && !sel ? 0.75 : 1 }}
            >
              <div style={{ background: "var(--soft)", height: 92 }}>
                {o.img ? <img src={o.img} alt="" style={{ width: 92, height: 92, objectFit: "cover", display: "block" }} /> : <div className="small muted pulse" style={{ padding: 10 }}>{o.failed ? "—" : "Nano Banana…"}</div>}
              </div>
              <div style={{ padding: "10px 12px" }}>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{o.label}</div>
                <div className="small muted" style={{ marginTop: 3, lineHeight: 1.45 }}>{o.description}</div>
                {o.signatureExperience && (
                  <div className="small" style={{ marginTop: 5, lineHeight: 1.4 }}>
                    <b style={{ fontWeight: 600 }}>✦ </b>
                    {o.signatureExperience}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    );
  if (m.role === "templates")
    return (
      <div className="fade-up" style={{ display: "grid", gap: 8, margin: "8px 0" }}>
        {(Object.keys(ROOM_TEMPLATES) as Room["template"][]).map((t) => {
          const tpl = ROOM_TEMPLATES[t];
          const sel = m.selected === t;
          const disabled = stage !== "space";
          return (
            <button
              key={t}
              onMouseEnter={() => previewTemplate(t)}
              onClick={() => pickTemplate(m.id, t)}
              disabled={disabled && !sel}
              className="card"
              style={{ textAlign: "left", padding: "10px 12px", border: sel ? "2px solid var(--ink)" : undefined, opacity: disabled && !sel ? 0.5 : 1 }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontWeight: 600, fontSize: 13.5 }}>{tpl.label}</span>
                {m.recommended === t && <span className="chip model">Recommended</span>}
              </div>
              <div className="small muted" style={{ marginTop: 3 }}>
                {tpl.width} × {tpl.depth} m · {tpl.area} m² · {tpl.basis}
              </div>
            </button>
          );
        })}
      </div>
    );
  if (m.role === "proposal") return <ProposalView m={m} />;
  if (m.role === "render")
    return (
      <div className="fade-up" style={{ margin: "10px 0" }}>
        <span className="chip model">Nano Banana · {m.items.length} views</span>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 8 }}>
          {m.items.map((it, i) => (
            <figure key={i} style={{ margin: 0, gridColumn: i === 0 ? "1 / -1" : undefined }}>
              <img src={it.img} alt={it.label} onClick={() => useStore.setState({ renderView: { items: m.items, index: i } })} style={{ width: "100%", borderRadius: 10, cursor: "zoom-in", display: "block" }} />
              <figcaption className="small muted" style={{ marginTop: 3 }}>{it.label}</figcaption>
            </figure>
          ))}
        </div>
        <div className="small muted" style={{ marginTop: 6, lineHeight: 1.45 }}>Concept visualisations generated from the 3D layout.</div>
      </div>
    );
  return null;
}

function Answered({ label, value, img }: { label: string; value: string; img?: string }) {
  return (
    <div className="fade-up" style={{ display: "flex", alignItems: "center", gap: 10, margin: "8px 0", padding: "8px 10px", borderRadius: 12, background: "var(--soft)" }}>
      {img ? <img src={img} alt="" style={{ width: 34, height: 34, borderRadius: 8, objectFit: "cover" }} /> : <span style={{ width: 22, textAlign: "center" }}>✓</span>}
      <div className="small">
        <span className="muted">{label} · </span>
        <b style={{ fontWeight: 600 }}>{value}</b>
      </div>
    </div>
  );
}

function ReadyCard({ m }: { m: Extract<Msg, { role: "ready" }> }) {
  const simOn = useStore((s) => s.simOn);
  const busy = useStore((s) => s.busy);
  const visitors = useStore((s) => s.scene?.visitors?.visitors ?? 20);
  const steps: { n: number; label: string; hint: string; action?: () => void; done?: boolean }[] = [
    { n: 1, label: "Simulate visitors", hint: `Watch ${visitors} visitors walk the real layout`, action: () => useStore.setState({ simOn: true, routesOn: true }), done: simOn },
    { n: 2, label: "Drag a fixture", hint: "Move a table into the aisle and watch the metrics react" },
    { n: 3, label: "Fix the congestion", hint: "Gemini tests changes in simulation, then proposes", action: () => handleCommand("Fix the congestion") },
    { n: 4, label: "Render for client", hint: "Nano Banana turns the 3D view into a concept image", action: () => handleCommand("Render for client") },
  ];
  return (
    <div className="fade-up card" style={{ margin: "10px 0", padding: 14 }}>
      <span className="chip model">Gemini 4</span>
      <div className="serif" style={{ fontSize: 20, marginTop: 8 }}>Your {m.brandName} pop-up is ready</div>
      <div style={{ display: "grid", gap: 4, marginTop: 8 }} className="small">
        <div>✦ Designed by Gemini: <b style={{ fontWeight: 600 }}>{m.signatures.join(", ") || "—"}</b></div>
        <div style={{ color: m.collisions === 0 ? "var(--ok)" : "var(--bad)" }}>✓ {m.fixtures} fixtures · {m.collisions} collisions · entrance clear</div>
        <div style={{ color: m.reachability === 1 ? "var(--ok)" : "var(--warn)" }}>✓ {Math.round(m.reachability * 100)}% of displays reachable{m.repairs ? ` · fixed itself in ${m.repairs} round(s)` : " · valid on first try"}</div>
      </div>
      <div className="small" style={{ fontWeight: 600, marginTop: 12, marginBottom: 6 }}>Try next</div>
      <div style={{ display: "grid", gap: 6 }}>
        {steps.map((s) => (
          <button
            key={s.n}
            onClick={s.action}
            disabled={!s.action || !!busy}
            style={{ display: "flex", gap: 10, alignItems: "flex-start", textAlign: "left", border: s.action ? "1px solid var(--line)" : "1px dashed var(--line)", borderRadius: 10, padding: "8px 10px", background: s.done ? "var(--soft)" : "var(--panel)", cursor: s.action ? "pointer" : "default", color: "var(--ink)", opacity: 1 }}
          >
            <span style={{ width: 20, height: 20, borderRadius: 10, display: "inline-grid", placeItems: "center", fontSize: 11, background: s.done ? "var(--ink)" : "var(--soft)", color: s.done ? "#fff" : "var(--ink)", flex: "none" }}>{s.done ? "✓" : s.n}</span>
            <span>
              <span style={{ fontSize: 13, fontWeight: 600 }}>{s.label}</span>
              <span className="small muted" style={{ display: "block", marginTop: 1 }}>{s.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <details style={{ marginTop: 10 }}>
        <summary className="small muted" style={{ cursor: "pointer" }}>Why this layout</summary>
        <div className="small" style={{ marginTop: 6, lineHeight: 1.55 }}>{m.rationale}</div>
      </details>
    </div>
  );
}

const ROWS: [string, string, "lower" | "higher"][] = [
  ["peakCongestion", "Peak congestion", "lower"],
  ["avgRouteLength", "Avg. route (m)", "lower"],
  ["avgVisitTime", "Avg. visit (s)", "lower"],
  ["minClearance", "Narrowest aisle (m)", "higher"],
  ["reachability", "Reachable", "higher"],
];

function ProposalView({ m }: { m: Extract<Msg, { role: "proposal" }> }) {
  const candidate = useStore((s) => s.candidate);
  const approve = () => decideProposal("approved");
  const discard = () => decideProposal("discarded");
  const revision = useStore((s) => s.scene?.revision);
  const stale = m.baseRevision !== undefined && revision !== m.baseRevision;
  const reopen = () => {
    if (!m.candidate || stale) return;
    useStore.getState().setCandidate(m.candidate);
    resolveProposal(m.id, undefined);
  };
  return (
    <div className="fade-up card" style={{ margin: "10px 0", padding: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="chip model">Gemini 4 · proposal</span>
        {m.resolved && <span className="chip">{m.resolved}</span>}
      </div>
      <div style={{ fontSize: 13.5, lineHeight: 1.5, marginTop: 8 }}>{m.summary}</div>
      {m.tradeoffs && <div className="small muted" style={{ marginTop: 6, lineHeight: 1.45 }}>Trade-offs: {m.tradeoffs}</div>}
      <table style={{ width: "100%", fontSize: 12.5, marginTop: 10, borderCollapse: "collapse" }}>
        <tbody>
          {ROWS.map(([k, label, better]) => {
            const a = m.before?.[k];
            const b = m.after?.[k];
            const d = b - a;
            const good = d !== 0 && (better === "lower" ? d < 0 : d > 0);
            const f = (v: number) => (k === "reachability" ? `${Math.round(v * 100)}%` : v);
            return (
              <tr key={k} style={{ borderTop: "1px solid var(--line)" }}>
                <td style={{ padding: "5px 0" }}>{label}</td>
                <td style={{ textAlign: "right", color: "var(--muted)" }}>{f(a)}</td>
                <td style={{ textAlign: "center", color: "var(--muted)", width: 22 }}>→</td>
                <td style={{ textAlign: "right", fontWeight: 600 }} className={d === 0 ? "" : good ? "delta-good" : "delta-bad"}>
                  {f(b)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="small muted" style={{ marginTop: 6 }}>Same visitors, same seed, before and after: measured, not estimated.</div>
      {m.needsApproval.length > 0 && <div className="small" style={{ marginTop: 8, color: "var(--warn)" }}>Moves fixtures you edited: {m.needsApproval.join(", ")}. Approve to accept.</div>}
      {m.issues.length > 0 && <div className="small" style={{ marginTop: 8, color: "var(--bad)" }}>Unresolved: {m.issues.join("; ")}</div>}
      {m.resolved === "discarded" && m.candidate && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
          <button className="btn" onClick={reopen} disabled={stale || !!candidate}>
            Review again
          </button>
          {stale && <span className="small muted">The layout changed since this proposal. Ask Gemini again.</span>}
        </div>
      )}
      {!m.resolved && candidate && (
        <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
          <button className="btn primary" onClick={approve}>
            Approve
          </button>
          <button className="btn" onClick={discard}>
            Discard
          </button>
        </div>
      )}
    </div>
  );
}
