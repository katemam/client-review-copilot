"use client";

import { useEffect, useRef } from "react";
import { ArrowRight } from "lucide-react";

const INK = "#16201b", MUTED = "#64716a", BRAND = "#17402b";

/* Kept with the component so the animation never depends on a stylesheet being refreshed. */
const MOTION = `
@keyframes offer-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
@keyframes offer-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }
@keyframes offer-in { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
@keyframes offer-line { from { transform: scaleY(0); } to { transform: scaleY(1); } }
@keyframes offer-glow { 0% { transform: translate(-18%, -12%); } 100% { transform: translate(18%, 14%); } }
.offer-float { animation: offer-float 5s ease-in-out 1.4s infinite; }
.offer-card { animation: offer-rise 0.8s cubic-bezier(0.22, 1, 0.36, 1) 0.3s both; }
.offer-chip { animation: offer-in 0.5s ease 0.9s both; }
.offer-title { animation: offer-in 0.5s ease 1.1s both; }
.offer-quote { animation: offer-in 0.5s ease 1.4s both; }
.offer-quote::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 2px; border-radius: 2px; background: #9fe3bb; transform-origin: top; animation: offer-line 0.7s cubic-bezier(0.22, 1, 0.36, 1) 1.4s both; }
.offer-glow { position: absolute; inset: -30%; pointer-events: none; background: radial-gradient(38% 32% at 50% 42%, rgba(159, 227, 187, 0.32), transparent 70%); animation: offer-glow 8s ease-in-out infinite alternate; }
.offer-box { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); min-height: 440px; }
.offer-text { padding: 48px 44px; }
.offer-art { display: grid; }
.offer-handle { display: none; }
/* Phone: a bottom sheet, with the finding card floating above it over the app. */
@media (max-width: 767px) {
  .offer-veil { padding: 0 !important; align-items: end !important; place-items: end stretch !important; }
  .offer-box { grid-template-columns: 1fr; min-height: 0; max-width: none !important; background: transparent !important; box-shadow: none !important; border-radius: 0 !important; overflow: visible !important; }
  .offer-art { order: -1; background: none !important; padding: 0 28px 22px !important; display: grid; place-items: center; }
  .offer-glow { display: none; }
  .offer-text { position: relative; background: #ffffff; border-radius: 28px 28px 0 0; padding: 30px 24px calc(20px + env(safe-area-inset-bottom)); box-shadow: 0 -20px 60px -20px rgba(4, 18, 11, 0.5); animation: offer-sheet 0.5s cubic-bezier(0.22, 1, 0.36, 1) both; }
  .offer-handle { display: block; position: absolute; top: 9px; left: 50%; width: 36px; height: 5px; margin-left: -18px; border-radius: 3px; background: #d9dfdb; }
  .offer-heading { font-size: 28px !important; }
  .offer-actions { flex-direction: column; align-items: stretch !important; gap: 8px !important; margin-top: 24px !important; }
  .offer-actions button { height: 50px !important; font-size: 15.5px !important; }
  .offer-actions button + button { background: #f1f4f2 !important; color: #16201b !important; }
}
@keyframes offer-sheet { from { transform: translateY(100%); } to { transform: none; } }
@media (prefers-reduced-motion: reduce) { .offer-text { animation: none !important; } }
@media (prefers-reduced-motion: reduce) {
  .offer-float, .offer-card, .offer-chip, .offer-title, .offer-quote, .offer-quote::before, .offer-glow { animation: none; }
}
`;

/**
 * First-visit choice between the guided tour and exploring alone. Styled inline on purpose: it is
 * the first thing a visitor sees and must look right even if a stylesheet is late or stale.
 */
export function TourOffer({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) {
  const dialog = useRef<HTMLDivElement | null>(null);
  // Focus the dialog itself: Escape and Tab work, without a focus ring on a button nobody pressed.
  useEffect(() => { dialog.current?.focus({ preventScroll: true }); }, []);

  return (
    <div ref={dialog} tabIndex={-1} className="tour-veil offer-veil print:hidden outline-none" role="dialog" aria-modal="true" aria-labelledby="tour-offer-title"
      onKeyDown={(e) => { if (e.key === "Escape") onSkip(); }}
      style={{ position: "fixed", inset: 0, zIndex: 50, display: "grid", placeItems: "center", padding: 24, background: "rgba(6, 18, 12, 0.42)" }}>
      <style>{MOTION}</style>
      <div className="tour-pop offer-box" style={{
        width: "100%", maxWidth: 820,
        background: "#ffffff", borderRadius: 28, overflow: "hidden",
        boxShadow: "0 40px 100px -30px rgba(4, 18, 11, 0.55), 0 0 0 1px rgba(14, 42, 30, 0.06)",
      }}>
        <div className="offer-text" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <span className="offer-handle" aria-hidden />
          <h2 id="tour-offer-title" className="offer-heading" style={{ margin: 0, fontSize: 34, fontWeight: 300, lineHeight: 1.1, letterSpacing: "-0.03em", color: INK }}>
            See how a review works
          </h2>
          <p style={{ margin: "14px 0 0", fontSize: 15.5, lineHeight: 1.55, color: MUTED }}>
            A two-minute walk through one client review.
          </p>
          <div className="offer-actions" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 34 }}>
            <button onClick={onStart}
              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, height: 44, padding: "0 20px", borderRadius: 999, border: 0, cursor: "pointer", fontSize: 14.5, fontWeight: 500, color: "#fff", background: BRAND, whiteSpace: "nowrap" }}>
              Start the tour <ArrowRight size={16} />
            </button>
            <button onClick={onSkip}
              style={{ height: 44, padding: "0 16px", borderRadius: 999, border: 0, cursor: "pointer", fontSize: 14.5, fontWeight: 500, color: MUTED, background: "transparent", whiteSpace: "nowrap" }}>
              Explore on my own
            </button>
          </div>
        </div>

        {/* The app's own sky, with one finding from the tour floating on it. */}
        <div aria-hidden className="offer-art" style={{
          position: "relative", overflow: "hidden", placeItems: "center", padding: 32,
          background: "radial-gradient(120% 70% at 85% 110%, rgba(232,238,228,0.95) 0%, rgba(232,238,228,0) 60%), radial-gradient(80% 55% at 70% 0%, rgba(58,96,78,0.9) 0%, rgba(58,96,78,0) 70%), linear-gradient(180deg, #0d271c 0%, #1d3d30 35%, #4f6d5f 62%, #a8b9ad 86%, #dde4dc 100%)",
        }}>
          <div className="offer-glow" />
          <div className="offer-float" style={{ position: "relative", width: "100%", maxWidth: 250 }}>
          <div className="offer-card" style={{ position: "relative", width: "100%", background: "#ffffff", borderRadius: 16, padding: "14px 16px 15px", boxShadow: "0 24px 50px -20px rgba(4,18,11,0.6)" }}>
            <span className="offer-chip" style={{ display: "inline-block", fontSize: 11, fontWeight: 500, color: BRAND, background: "#e8f2ec", borderRadius: 999, padding: "3px 8px" }}>LLM only</span>
            <div className="offer-title" style={{ marginTop: 10, fontSize: 13, fontWeight: 500, lineHeight: 1.35, color: INK }}>A stake the client says she sold is still in the registry</div>
            <div className="offer-quote" style={{ position: "relative", marginTop: 9, paddingLeft: 11, fontFamily: "var(--font-geist-mono), monospace", fontSize: 10.5, lineHeight: 1.5, color: MUTED }}>
              Socio: ROSSI-BRANDT VALENTINA, 34,00%
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
