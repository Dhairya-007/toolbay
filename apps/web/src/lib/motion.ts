import { useEffect, useRef, useState } from "react";

/**
 * Motion primitives.
 *
 * No animation library. GSAP, Framer Motion and Lenis each cost more gzipped
 * than this entire module, and everything here is either CSS or ~20 lines of
 * IntersectionObserver. On a site whose pitch is speed, the motion layer has to
 * be the cheapest part of the page, not the most expensive.
 *
 * Every hook honours prefers-reduced-motion by doing nothing: elements start
 * visible and stay put rather than animating faster.
 */

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Reveal on scroll.
 *
 * Returns a ref to attach. The element starts at `.will-reveal` and gains
 * `.is-revealed` once it enters the viewport, which is what the CSS animates.
 * One observer per element is fine at this page size and avoids the
 * bookkeeping a shared observer needs for unmounting React nodes.
 */
export function useReveal<T extends HTMLElement = HTMLDivElement>(options?: {
  threshold?: number;
  /** Stagger in ms, applied as a CSS custom property. */
  delay?: number;
  /** Re-hide when it leaves. Off by default: re-animating on scroll-up is noise. */
  repeat?: boolean;
}) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (prefersReducedMotion()) {
      el.classList.add("is-revealed");
      return;
    }

    if (options?.delay) el.style.setProperty("--reveal-delay", `${options.delay}ms`);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            if (!options?.repeat) observer.unobserve(entry.target);
          } else if (options?.repeat) {
            entry.target.classList.remove("is-revealed");
          }
        }
      },
      { threshold: options?.threshold ?? 0.15, rootMargin: "0px 0px -8% 0px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [options?.delay, options?.repeat, options?.threshold]);

  return ref;
}

/**
 * Magnetic hover: the element leans toward the cursor and springs back.
 *
 * Subtle on purpose - 0.22 of the offset, capped. The version of this effect
 * that follows the cursor one-to-one feels broken rather than responsive,
 * because the button stops being where you aimed.
 */
export function useMagnetic<T extends HTMLElement = HTMLAnchorElement>(strength = 0.22) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    // Pointer-follow effects are meaningless on touch and cost battery.
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let frame = 0;

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width / 2);
      const dy = e.clientY - (rect.top + rect.height / 2);
      const cap = 10;
      const x = Math.max(-cap, Math.min(cap, dx * strength));
      const y = Math.max(-cap, Math.min(cap, dy * strength));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      });
    };

    const onLeave = () => {
      cancelAnimationFrame(frame);
      el.style.transform = "";
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [strength]);

  return ref;
}

/**
 * 3D tilt toward the cursor, using real perspective rather than a skew.
 *
 * The parent needs `perspective`; this sets rotateX/rotateY on the child, so
 * the far edge genuinely recedes. Kept to a few degrees - past about 8 the
 * text on the face starts to look smeared.
 */
export function useTilt<T extends HTMLElement = HTMLDivElement>(maxDeg = 6) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let frame = 0;

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.transform = `rotateX(${-py * maxDeg}deg) rotateY(${px * maxDeg}deg) translateZ(0)`;
      });
    };

    const onLeave = () => {
      cancelAnimationFrame(frame);
      el.style.transform = "rotateX(0deg) rotateY(0deg)";
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [maxDeg]);

  return ref;
}

/**
 * Normalised scroll progress through an element, 0 to 1.
 *
 * Driven by rAF rather than a scroll listener so it cannot fire more often
 * than the compositor can use it.
 */
export function useScrollProgress<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let frame = 0;
    let running = true;

    const tick = () => {
      if (!running) return;
      const rect = el.getBoundingClientRect();
      const total = rect.height + window.innerHeight;
      const seen = window.innerHeight - rect.top;
      setProgress(Math.max(0, Math.min(1, seen / total)));
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => {
      running = false;
      cancelAnimationFrame(frame);
    };
  }, []);

  return { ref, progress };
}

/** True once the browser is idle, for deferring anything non-essential. */
export function useIdle(delay = 200): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    if (ric) {
      const id = ric(() => setIdle(true));
      return () => {
        const cic = (window as Window & { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback;
        cic?.(id);
      };
    }
    const t = setTimeout(() => setIdle(true), delay);
    return () => clearTimeout(t);
  }, [delay]);
  return idle;
}
