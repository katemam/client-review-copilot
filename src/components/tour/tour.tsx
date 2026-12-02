"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Compass, ShieldCheck, X } from "lucide-react";
import { TourOffer } from "./offer";
import { TOUR_STEPS, type TourAction } from "./steps";

const SEEN_KEY = "crc-tour-seen";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = (name: string) => document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
const noopSubscribe = () => () => {};
// Offered once per visit (browser tab session), so everyone who opens the link gets the choice.
const readSeen = () => { try { return sessionStorage.getItem(SEEN_KEY) === "1"; } catch { return true; } };
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

async function waitFor(check: () => boolean, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (check()) return true;
    await sleep(100);
  }
  return false;
}

type Cursor = { x: number; y: number; visible: boolean; click: number };
type Rect = { top: number; left: number; width: number; height: number };

/**
 * A guided walk through the real app. A pointer glides to each control and clicks it, a spotlight
 * glides from element to element, and a solid caption explains what the screen does and how that
 * part is built. It never starts by itself: it is offered once and can be opened from the top bar.
 */
export function Tour({ repoUrl }: { repoUrl: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState<number | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [cursor, setCursor] = useState<Cursor>({ x: 0, y: 0, visible: false, click: 0 });
  const seen = useSyncExternalStore(noopSubscribe, readSeen, () => true);
  const [dismissed, setDismissed] = useState(false);
  const offer = !seen && !dismissed && (pathname === "/reviews" || pathname === "/");
  const target = useRef<HTMLElement | null>(null);
  const caption = useRef<HTMLDivElement | null>(null);
  const [captionH, setCaptionH] = useState(360);
  const [viewport, setViewport] = useState({ w: 1440, h: 900 });
  const runId = useRef(0);

  const step = index == null ? null : TOUR_STEPS[index] ?? null;

  const close = useCallback(() => {
    runId.current++;
    setIndex(null);
    setRect(null);
    setCursor((c) => ({ ...c, visible: false }));
    target.current = null;
    try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* storage unavailable */ }
  }, []);

  useEffect(() => {
    const start = () => { setDismissed(true); setIndex(0); };
    window.addEventListener("crc:tour", start);
    return () => window.removeEventListener("crc:tour", start);
  }, []);

  /** Glide the pointer to an element, then click it with a ripple. */
  const pointAndClick = useCallback(async (el: HTMLElement, id: number) => {
    // Frame the control first, so the caption moves out of the way, then bring the pointer in.
    el.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    target.current = el;
    await sleep(reducedMotion() ? 50 : 450);
    if (id !== runId.current) return;
    const r = el.getBoundingClientRect();
    setCursor((c) => ({ ...c, x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2, visible: true }));
    await sleep(reducedMotion() ? 50 : 600);
    if (id !== runId.current) return;
    setCursor((c) => ({ ...c, click: c.click + 1 }));
    await sleep(150);
    el.click();
  }, []);

  const runAction = useCallback(async (action: TourAction, id: number) => {
    if (action === "run-analysis") {
      const button = q("run");
      if (q("analysis") || !button) return;
      await pointAndClick(button, id);
      await waitFor(() => Boolean(q("analysis")));
    }
    if (action === "show-source") {
      const quote = q("quote");
      if (quote) await pointAndClick(quote, id);
      await sleep(600);
    }
    if (action === "accept-all-and-sign-off") {
      if (q("signed-off")) return;
      for (let i = 0; i < 12 && id === runId.current; i++) {
        const next = document.querySelector<HTMLButtonElement>("[data-tour-accept]:not(:disabled)");
        if (!next) break;
        const before = document.querySelectorAll("[data-tour-accept]").length;
        await pointAndClick(next, id);
        await waitFor(() => document.querySelectorAll("[data-tour-accept]").length < before, 15_000);
      }
      await waitFor(() => Boolean(document.querySelector('[data-tour="signoff"]:not(:disabled)')), 8_000);
      const signoff = document.querySelector<HTMLButtonElement>('[data-tour="signoff"]:not(:disabled)');
      if (signoff && id === runId.current) await pointAndClick(signoff, id);
      await waitFor(() => Boolean(q("signed-off")), 15_000);
    }
  }, [pointAndClick]);

  // Enter a step: navigate, act, then frame the target. The previous spotlight stays until the
  // new target is found, so it glides from one element to the next instead of blinking.
  useEffect(() => {
    if (!step) return;
    const id = ++runId.current;
    (async () => {
      setBusy(true);
      setMissing(false);
      if (window.location.pathname !== step.route) {
        setCursor((c) => ({ ...c, visible: false }));
        router.push(step.route);
        await waitFor(() => window.location.pathname === step.route, 15_000);
        await sleep(250);
      }
      if (id !== runId.current) return;
      if (step.action) await runAction(step.action, id);
      if (id !== runId.current) return;
      setCursor((c) => ({ ...c, visible: false }));
      if (step.target) {
        const found = await waitFor(() => Boolean(q(step.target!)), 8_000);
        if (id !== runId.current) return;
        const el = q(step.target);
        if (found && el) {
          el.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
          target.current = el;
        } else {
          target.current = null;
          setRect(null);
          setMissing(true);
        }
      } else {
        target.current = null;
        setRect(null);
      }
      setBusy(false);
    })();
  }, [step, router, runAction]);

  // Preload the next step's page while this one is being read, so moving on feels instant.
  useEffect(() => {
    if (index == null) return;
    const next = TOUR_STEPS[index + 1];
    if (next && next.route !== TOUR_STEPS[index]?.route) router.prefetch(next.route);
  }, [index, router]);

  // Follow the target while the page scrolls or resizes; measure the caption for placement.
  useEffect(() => {
    if (index == null) return;
    let frame = 0;
    const tick = () => {
      const h = caption.current?.offsetHeight;
      if (h) setCaptionH((prev) => (prev === h ? prev : h));
      setViewport((prev) => (prev.w === window.innerWidth && prev.h === window.innerHeight ? prev : { w: window.innerWidth, h: window.innerHeight }));
      const el = target.current;
      if (el && el.isConnected) {
        const r = el.getBoundingClientRect();
        setRect((prev) => prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height
          ? prev : { top: r.top, left: r.left, width: r.width, height: r.height });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [index]);

  const go = useCallback((delta: number) => {
    setIndex((i) => {
      if (i == null) return i;
      const next = i + delta;
      if (next < 0) return 0;
      if (next >= TOUR_STEPS.length) { close(); return null; }
      return next;
    });
  }, [close]);

  useEffect(() => {
    if (index == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (busy) return;
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, busy, go, close]);

  if (index == null || !step) {
    if (!offer) return null;
    return (
      <TourOffer
        onStart={() => { setDismissed(true); setIndex(0); }}
        onSkip={() => { setDismissed(true); try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* ignore */ } }}
      />
    );
  }

  const last = index === TOUR_STEPS.length - 1;
  const pad = 10;
  const margin = 24;
  const motion = reducedMotion() ? "none" : `top 0.6s ${EASE}, left 0.6s ${EASE}, width 0.6s ${EASE}, height 0.6s ${EASE}, transform 0.6s ${EASE}`;

  // The caption sits beside the spotlight when there is room, otherwise above or below it.
  const width = Math.min(460, viewport.w - 32);
  let place: CSSProperties = { left: (viewport.w - Math.min(620, viewport.w - 32)) / 2, top: viewport.h - captionH - margin, width: Math.min(620, viewport.w - 32) };
  if (step.side && viewport.w >= width + margin * 2) {
    // Pinned: the caption does not follow the pointer while it clicks through several controls.
    place = { top: Math.max(margin, (viewport.h - captionH) / 2), left: step.side === "left" ? margin : viewport.w - width - margin, width };
  } else if (rect) {
    const spaceL = rect.left - pad, spaceR = viewport.w - (rect.left + rect.width) - pad;
    const top = Math.min(Math.max(rect.top, margin), viewport.h - captionH - margin);
    if (spaceR >= width + margin * 2) place = { top, left: rect.left + rect.width + pad + margin, width };
    else if (spaceL >= width + margin * 2) place = { top, left: rect.left - pad - margin - width, width };
    else if (rect.top + rect.height / 2 > viewport.h / 2) place = { ...place, top: margin };
  }

  return (
    <div className="print:hidden" role="dialog" aria-modal="false" aria-label="Guided tour">
      {/* Dim everything; the spotlight cuts a soft hole around the current element. */}
      <div aria-hidden className="pointer-events-none fixed z-40"
        style={rect ? {
          top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2,
          borderRadius: 26, transition: motion,
          boxShadow: "0 0 0 2px rgba(159,227,187,0.95), 0 0 40px 6px rgba(159,227,187,0.25), 0 0 0 9999px rgba(3,12,8,0.62)",
        } : {
          top: viewport.h / 2, left: viewport.w / 2, width: 0, height: 0, borderRadius: 26, transition: motion,
          boxShadow: "0 0 0 9999px rgba(3,12,8,0.62)",
        }} />

      {/* The pointer that performs the clicks. */}
      <div aria-hidden className="pointer-events-none fixed z-[60]"
        style={{
          left: cursor.x, top: cursor.y, opacity: cursor.visible ? 1 : 0,
          transition: reducedMotion() ? "none" : `left 0.6s ${EASE}, top 0.6s ${EASE}, opacity 0.3s ease`,
        }}>
        {cursor.click > 0 && <span key={cursor.click} className="tour-ripple" />}
        <svg width="26" height="30" viewBox="0 0 26 30" style={{ filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.35))", position: "relative" }}>
          <path d="M3 2 L3 24 L9 18.5 L13 28 L17 26.3 L13 17 L21 17 Z" fill="#ffffff" stroke="#0f231a" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      </div>

      {/* Caption: solid background, so the page never shows through the text. */}
      <div ref={caption} aria-live="polite" className="fixed z-50 rounded-[24px] text-white"
        style={{
          ...place,
          background: "#0f231a",
          border: "1px solid rgba(255,255,255,0.09)",
          boxShadow: "0 30px 80px -24px rgba(0,0,0,0.8), 0 0 0 1px rgba(0,0,0,0.2)",
          transition: reducedMotion() ? "none" : `top 0.6s ${EASE}, left 0.6s ${EASE}`,
        }}>
        <div key={index} className="tour-fade px-6 pb-5 pt-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="rounded-full px-2.5 py-1 text-[12px] font-medium" style={{ background: "rgba(159,227,187,0.14)", color: "#9fe3bb" }}>
              {index + 1} of {TOUR_STEPS.length}
            </span>
            <button onClick={close} aria-label="Close the tour" className="grid size-8 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white">
              <X className="size-4" />
            </button>
          </div>

          <h2 className="text-[24px] font-normal leading-tight tracking-[-0.02em]" style={{ color: "#ffffff" }}>{step.title}</h2>
          <p className="mt-2 text-[15px] leading-[1.6]" style={{ color: "rgba(255,255,255,0.9)" }}>
            {missing && step.fallback ? step.fallback : step.what}
          </p>

          <div className="mt-4 border-t pt-4" style={{ borderColor: "rgba(255,255,255,0.1)" }}>
            <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-medium" style={{ color: "#9fe3bb" }}>
              <ShieldCheck className="size-4" /> How it is built
            </div>
            <ul className="space-y-1.5">
              {step.built.map((b) => (
                <li key={b} className="flex gap-2.5 text-[13.5px] leading-[1.55]" style={{ color: "rgba(255,255,255,0.75)" }}>
                  <span className="mt-[8px] size-1.5 shrink-0 rounded-full" style={{ background: "#9fe3bb" }} />
                  {b}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 px-6 pb-5">
          <div className="h-1 w-24 overflow-hidden rounded-full" style={{ background: "rgba(255,255,255,0.12)" }} aria-hidden>
            <div className="h-full rounded-full" style={{ width: `${((index + 1) / TOUR_STEPS.length) * 100}%`, background: "#9fe3bb", transition: `width 0.6s ${EASE}` }} />
          </div>
          <div className="flex items-center gap-1.5">
            {last && repoUrl && (
              <a href={repoUrl} target="_blank" rel="noopener" className="rounded-full px-3.5 py-2 text-[13px] font-medium text-white/80 hover:bg-white/10 hover:text-white">View the code</a>
            )}
            <button onClick={() => go(-1)} disabled={index === 0 || busy}
              className="flex items-center gap-1 rounded-full px-3 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30">
              <ArrowLeft className="size-3.5" /> Back
            </button>
            <button onClick={() => go(1)} disabled={busy}
              className="flex min-w-[104px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium transition-opacity disabled:opacity-70"
              style={{ background: "#ffffff", color: "#0e2a1e" }}>
              {busy ? <span className="inline-block size-3.5 animate-spin rounded-full border-2 border-r-transparent" style={{ borderColor: "#0e2a1e", borderRightColor: "transparent" }} />
                : last ? "Finish" : <>Next <ArrowRight className="size-3.5" /></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
