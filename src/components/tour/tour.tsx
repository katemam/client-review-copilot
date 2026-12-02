"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ChevronDown, Compass, ShieldCheck, X } from "lucide-react";
import { TourOffer } from "./offer";
import { setTourActive } from "./state";
import { TOUR_STEPS, type TourAction } from "./steps";

const SEEN_KEY = "crc-tour-seen";
const PAD = 10;          // spotlight padding around the element
const MARGIN = 24;       // distance from the screen edge
const MIN_SIDE = 340;    // narrowest caption that still reads well beside an element
const MAX_SIDE = 460;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// The first visible element with this marker (the phone and the laptop top bars each have one).
const q = (name: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)].find((el) => el.getClientRects().length > 0) ?? null;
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

/** The caption width that fits beside the element, or 0 when it has to go above or below it. */
function sideWidth(r: { left: number; width: number }, vw: number) {
  const space = Math.max(r.left - PAD, vw - (r.left + r.width) - PAD) - MARGIN * 2;
  return space >= MIN_SIDE ? Math.min(MAX_SIDE, space) : 0;
}

/** Bring the element into view: centred when the caption sits beside it, near the top otherwise. */
function frame(el: HTMLElement, pinned: boolean) {
  const beside = pinned || sideWidth(el.getBoundingClientRect(), window.innerWidth) > 0;
  el.style.scrollMarginTop = beside ? "" : `${MARGIN + PAD + 8}px`;
  el.scrollIntoView({ block: beside ? "center" : "start", behavior: reducedMotion() ? "auto" : "smooth" });
}

/** Resolves once the element has stopped moving, so the caption is placed once, not mid-scroll. */
async function settle(el: HTMLElement, timeout = 1_500) {
  const end = Date.now() + timeout;
  let last = el.getBoundingClientRect().top, still = 0;
  while (Date.now() < end && still < 3) {
    await sleep(50);
    const top = el.getBoundingClientRect().top;
    still = Math.abs(top - last) < 0.5 ? still + 1 : 0;
    last = top;
  }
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
  // Where the element ended up once scrolling stopped. The caption is placed from this, so it
  // moves once per step instead of chasing the element while the page scrolls.
  const [anchor, setAnchor] = useState<Rect | null>(null);
  // The step whose layout is on screen. It changes only once the step's clicks are done, so the
  // caption does not jump over the control the pointer is about to click.
  const [layoutIndex, setLayoutIndex] = useState<number | null>(null);
  // On a phone the "How it is built" notes fold away, so the card stays small.
  const [openBuilt, setOpenBuilt] = useState<number | null>(null);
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
    setAnchor(null);
    setLayoutIndex(null);
    setCursor((c) => ({ ...c, visible: false }));
    target.current = null;
    try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* storage unavailable */ }
  }, []);

  // Tell the page the tour is running, so the analysis uses the scripted answer.
  const active = index != null;
  useEffect(() => {
    setTourActive(active);
    return () => setTourActive(false);
  }, [active]);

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
      const existing = q("analysis");
      // Always show the same, clean review: if this browser already has an analysis that is not the
      // tour's own, or one with decisions or a sign-off, the tour runs a fresh scripted analysis.
      const clean = existing && existing.dataset.runModel === "tour-script" && existing.dataset.decided === "0" && !q("signed-off");
      if (clean) return;
      const button = existing ? q("rerun") : q("run");
      if (!button) return;
      const before = existing?.dataset.runId;
      await pointAndClick(button, id);
      await waitFor(() => {
        const a = q("analysis");
        return Boolean(a && a.dataset.runId !== before);
      });
    }
    if (action === "show-source") {
      const quote = q("quote");
      if (!quote) return;
      await pointAndClick(quote, id);
      await waitFor(() => Boolean(q("evidence")), 3_000);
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
        // The tour scrolls by itself, so the router's own scroll-to-top cannot cancel it halfway.
        router.push(step.route, { scroll: false });
        await waitFor(() => window.location.pathname === step.route, 15_000);
        document.querySelector(".app-scroll")?.scrollTo({ top: 0, behavior: "instant" });
        await sleep(250);
      }
      if (id !== runId.current) return;
      if (step.action) await runAction(step.action, id);
      if (id !== runId.current) return;
      setCursor((c) => ({ ...c, visible: false }));
      if (step.target) {
        const found = await waitFor(() => Boolean(q(step.target!)), 4_000);
        if (id !== runId.current) return;
        const el = q(step.target);
        if (found && el) {
          frame(el, Boolean(step.side) && window.innerWidth >= 640);
          target.current = el;
          await settle(el);
          if (id !== runId.current) return;
          const r = el.getBoundingClientRect();
          setAnchor({ top: r.top, left: r.left, width: r.width, height: r.height });
        } else {
          target.current = null;
          setRect(null);
          setAnchor(null);
          setMissing(true);
        }
      } else {
        target.current = null;
        setRect(null);
        setAnchor(null);
      }
      setLayoutIndex(TOUR_STEPS.indexOf(step));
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
  const phone = viewport.w < 640;
  const compact = phone || viewport.h < 820;
  const pad = PAD;
  const margin = MARGIN;
  const motion = reducedMotion() ? "none" : `top 0.6s ${EASE}, left 0.6s ${EASE}, width 0.6s ${EASE}, height 0.6s ${EASE}, transform 0.6s ${EASE}`;

  // Where the caption goes: pinned to one side, beside the element, or below it (above when the
  // element sits low). It never covers the element: when an element is taller than the space left,
  // the spotlight shows its top part, which is what the caption talks about.
  const wide = Math.min(620, viewport.w - 32);
  let place: CSSProperties = { left: (viewport.w - wide) / 2, top: viewport.h - captionH - margin, width: wide };
  let spot = rect;
  const pinnedWidth = Math.min(MAX_SIDE, viewport.w - 32);
  const side = TOUR_STEPS[layoutIndex ?? index]?.side;
  if (phone) {
    // A phone has no room beside anything: the caption is a sheet at the bottom, the element above it.
    place = { left: 10, width: viewport.w - 20, top: viewport.h - captionH - 12 };
  } else if (side && viewport.w >= pinnedWidth + margin * 2) {
    // Pinned: the caption does not follow the pointer while it clicks through several controls.
    place = { top: Math.max(margin, (viewport.h - captionH) / 2), left: side === "left" ? margin : viewport.w - pinnedWidth - margin, width: pinnedWidth };
  } else if (anchor) {
    const beside = sideWidth(anchor, viewport.w);
    const top = Math.min(Math.max(anchor.top, margin), viewport.h - captionH - margin);
    if (beside) {
      const right = viewport.w - (anchor.left + anchor.width) - pad >= anchor.left - pad;
      place = right
        ? { top, left: anchor.left + anchor.width + pad + margin, width: beside }
        : { top, left: anchor.left - pad - margin - beside, width: beside };
    } else {
      const below = viewport.h - captionH - margin;
      const room = below - margin - pad - Math.max(anchor.top, margin);
      if (anchor.top + anchor.height + pad + margin > below && room < 120) place = { ...place, top: margin };
    }
  }
  // Never cover the element: when the caption sits below and the element runs into it, the
  // spotlight shows the element's top part, which is what the caption talks about.
  const capTop = Number(place.top ?? 0), capLeft = Number(place.left ?? 0), capW = Number(place.width ?? 0);
  const sharesColumn = rect && capLeft < rect.left + rect.width + pad && capLeft + capW > rect.left - pad;
  if (rect && sharesColumn && (phone || !side)) {
    const top = Math.max(rect.top, margin + pad);
    const bottom = rect.top + rect.height;
    if (capTop > top + 100 && bottom + pad + margin > capTop) {
      spot = { ...rect, top, height: Math.max(0, capTop - margin - pad - top) };
    } else if (capTop <= margin && rect.top < capTop + captionH + margin) {
      const from = capTop + captionH + margin + pad;
      spot = { ...rect, top: from, height: Math.max(0, bottom - from) };
    }
  }

  return (
    <div className="print:hidden" role="dialog" aria-modal="false" aria-label="Guided tour">
      {/* Dim everything; the spotlight cuts a soft hole around the current element. */}
      <div aria-hidden className="pointer-events-none fixed z-40"
        style={spot ? {
          top: spot.top - pad, left: spot.left - pad, width: spot.width + pad * 2, height: spot.height + pad * 2,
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
        <div key={index} className={compact ? "tour-fade px-5 pb-3.5 pt-4" : "tour-fade px-6 pb-5 pt-5"}
          style={phone ? { maxHeight: viewport.h * 0.5, overflowY: "auto" } : undefined}>
          <div className={compact ? "mb-2 flex items-center justify-between" : "mb-3 flex items-center justify-between"}>
            <span className="rounded-full px-2.5 py-1 text-[12px] font-medium" style={{ background: "rgba(159,227,187,0.14)", color: "#9fe3bb" }}>
              {index + 1} of {TOUR_STEPS.length}
            </span>
            <button onClick={close} aria-label="Close the tour" className="grid size-8 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white">
              <X className="size-4" />
            </button>
          </div>

          <h2 className={compact ? "text-[20px] font-normal leading-tight tracking-[-0.02em]" : "text-[24px] font-normal leading-tight tracking-[-0.02em]"} style={{ color: "#ffffff" }}>{step.title}</h2>
          <p className={compact ? "mt-1.5 text-[14px] leading-[1.5]" : "mt-2 text-[15px] leading-[1.6]"} style={{ color: "rgba(255,255,255,0.9)" }}>
            {missing && step.fallback ? step.fallback : step.what}
          </p>

          <div className={compact ? "mt-3 border-t pt-3" : "mt-4 border-t pt-4"} style={{ borderColor: "rgba(255,255,255,0.1)" }}>
            {phone ? (
              <button onClick={() => setOpenBuilt((o) => (o === index ? null : index))} aria-expanded={openBuilt === index}
                className="flex w-full items-center gap-1.5 text-left text-[12.5px] font-medium" style={{ color: "#9fe3bb" }}>
                <ShieldCheck className="size-4" /> How it is built
                <ChevronDown className="ml-auto size-4 transition-transform" style={{ transform: openBuilt === index ? "rotate(180deg)" : "none" }} />
              </button>
            ) : (
            <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-medium" style={{ color: "#9fe3bb" }}>
              <ShieldCheck className="size-4" /> How it is built
            </div>
            )}
            {(!phone || openBuilt === index) && (
            <ul className={phone ? "mt-2 space-y-1.5" : "space-y-1.5"}>
              {step.built.map((b) => (
                <li key={b} className={compact ? "flex gap-2.5 text-[12.5px] leading-[1.45]" : "flex gap-2.5 text-[13.5px] leading-[1.55]"} style={{ color: "rgba(255,255,255,0.75)" }}>
                  <span className="mt-[8px] size-1.5 shrink-0 rounded-full" style={{ background: "#9fe3bb" }} />
                  {b}
                </li>
              ))}
            </ul>
            )}
          </div>
        </div>

        <div className={compact ? "flex items-center justify-between gap-3 px-5 pb-4" : "flex items-center justify-between gap-3 px-6 pb-5"}>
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
