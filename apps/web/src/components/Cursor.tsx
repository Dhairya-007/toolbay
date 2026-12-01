import { useEffect, useRef } from "react";

/**
 * A trailing cursor ring.
 *
 * The native cursor is kept, not hidden. Replacing it is the usual move on
 * sites like this and it is a genuine accessibility regression: people lose
 * the system cursor they have configured, and the replacement lags behind
 * every click. This adds a ring that follows, and gets out of the way.
 *
 * Never mounted on touch or under reduced motion.
 */
export function Cursor() {
  const ringRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const ring = ringRef.current;
    if (!ring) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    let tx = x;
    let ty = y;
    let raf = 0;
    let shown = false;

    const onMove = (e: PointerEvent) => {
      tx = e.clientX;
      ty = e.clientY;
      if (!shown) {
        shown = true;
        ring.style.opacity = "1";
      }
      // Grow over anything interactive, so the ring reports affordance.
      const el = e.target as HTMLElement | null;
      const interactive = !!el?.closest("a, button, input, select, textarea, [role='button'], summary");
      ring.dataset["state"] = interactive ? "active" : "idle";
    };

    const onLeave = () => {
      ring.style.opacity = "0";
      shown = false;
    };

    const onDown = () => {
      ring.dataset["pressed"] = "true";
    };
    const onUp = () => {
      delete ring.dataset["pressed"];
    };

    const frame = () => {
      raf = requestAnimationFrame(frame);
      x += (tx - x) * 0.16;
      y += (ty - y) * 0.16;
      ring.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  return <div ref={ringRef} className="cursor-ring" aria-hidden />;
}
