/**
 * Eased scrolling.
 *
 * Lenis is the usual choice and is excellent, but it is ~12 KB gzipped for
 * behaviour that is about sixty lines. More importantly, this implementation
 * keeps the *real* scroll position: it eases where the page is actually
 * scrolled to, rather than transforming a wrapper. That matters because
 * transform-based smooth scroll silently breaks `position: sticky`, `position:
 * fixed`, anchor links and the browser's own scroll restoration - and this site
 * has a sticky header and sticky tool sidebars on nearly every page.
 *
 * Switched off entirely for reduced-motion, for touch (where the OS already
 * does this better than any script), and while the pointer is over a scrollable
 * panel such as a long code block.
 */

interface Options {
  /** How much of the remaining distance to close each frame. */
  ease?: number;
  /** Wheel delta multiplier. */
  strength?: number;
}

export function initSmoothScroll({ ease = 0.095, strength = 1 }: Options = {}): () => void {
  if (typeof window === "undefined") return () => {};
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  // Touch scrolling is already smooth and momentum-based; intercepting it
  // makes the page feel worse, not better.
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return () => {};

  let target = window.scrollY;
  let current = target;
  let raf = 0;
  let wheeling = false;
  let settleTimer = 0;

  const maxScroll = () =>
    Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

  /** Is the pointer over something that scrolls on its own? */
  const overScrollable = (node: EventTarget | null): boolean => {
    let el = node as HTMLElement | null;
    while (el && el !== document.body) {
      const style = getComputedStyle(el);
      const scrolls = /(auto|scroll)/.test(style.overflowY);
      if (scrolls && el.scrollHeight > el.clientHeight + 1) return true;
      el = el.parentElement;
    }
    return false;
  };

  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey) return; // pinch-zoom
    if (overScrollable(e.target)) return;

    e.preventDefault();
    wheeling = true;
    // Line and page deltas have to be normalised or a Firefox mouse wheel
    // moves the page a few pixels per notch.
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    target = Math.max(0, Math.min(maxScroll(), target + e.deltaY * unit * strength));

    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      wheeling = false;
    }, 140);
  };

  /**
   * Anything that is not the wheel - keyboard, scrollbar drag, find-in-page,
   * focus, anchor jumps - moves the page natively. Re-sync so the next wheel
   * event does not yank it back to a stale target.
   */
  const onScroll = () => {
    if (wheeling) return;
    target = window.scrollY;
    current = window.scrollY;
  };

  const frame = () => {
    raf = requestAnimationFrame(frame);
    const delta = target - current;
    if (Math.abs(delta) < 0.4) {
      current = target;
      return;
    }
    current += delta * ease;
    window.scrollTo(0, current);
  };

  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    clearTimeout(settleTimer);
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onScroll);
  };
}
