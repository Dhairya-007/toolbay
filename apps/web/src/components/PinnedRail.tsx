import type { ReactNode } from "react";
import { useScrollProgress } from "../lib/motion.ts";

/**
 * A section that pins to the viewport while its contents travel sideways.
 *
 * Built on `position: sticky` and scroll progress rather than by intercepting
 * the wheel. Scroll hijacking is what makes sites like this hostile: the
 * scrollbar stops telling the truth, the keyboard stops working, and the back
 * button lands somewhere unexpected. Here the page scrolls normally - the rail
 * simply reads how far through the track it is.
 *
 * `height` is what sets the pace: a taller track means more vertical scroll
 * per horizontal pixel.
 */
export function PinnedRail({
  children,
  heightVh = 260,
  className = "",
}: {
  children: ReactNode;
  heightVh?: number;
  className?: string;
}) {
  const { ref, progress } = useScrollProgress<HTMLDivElement>();

  // Progress runs 0..1 across the whole track including the lead-in and
  // lead-out, so the middle band is remapped to the full travel.
  const eased = Math.max(0, Math.min(1, (progress - 0.18) / 0.64));

  return (
    <div ref={ref} className={`pin-track ${className}`} style={{ height: `${heightVh}vh` }}>
      <div className="pin-stage">
        <div
          className="pin-rail"
          style={{ transform: `translate3d(calc(${-eased * 100}% + ${eased * 92}vw), 0, 0)` }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
