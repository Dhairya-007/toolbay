import type { ElementType, ReactNode } from "react";
import { useMagnetic, useReveal, useTilt } from "../lib/motion.ts";

/**
 * Wrappers around the motion hooks, so pages read as markup rather than as a
 * pile of refs. Each one degrades to a plain element when motion is off.
 */

export function Reveal({
  children,
  delay,
  as: Tag = "div",
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  as?: ElementType;
  className?: string;
}) {
  const ref = useReveal<HTMLDivElement>(delay !== undefined ? { delay } : undefined);
  return (
    <Tag ref={ref} className={`will-reveal ${className}`}>
      {children}
    </Tag>
  );
}

/**
 * A heading whose lines rise out from behind a mask.
 *
 * Lines are passed explicitly rather than measured at runtime: splitting text
 * by measuring wraps costs a layout pass per resize and breaks the moment the
 * font loads late. Choosing the breaks also means the headline reads the way
 * it was written.
 */
export function RevealHeading({
  lines,
  className = "",
  as: Tag = "h1",
}: {
  lines: string[];
  className?: string;
  as?: ElementType;
}) {
  const ref = useReveal<HTMLHeadingElement>();
  return (
    <Tag ref={ref} className={`will-reveal ${className}`}>
      {lines.map((line, i) => (
        <span key={i} className="reveal-line" style={{ ["--reveal-delay" as string]: `${i * 90}ms` }}>
          <span>{line}</span>
        </span>
      ))}
    </Tag>
  );
}

/** A tilting surface. Needs a `.scene` ancestor to supply the perspective. */
export function Tilt({ children, className = "", deg }: { children: ReactNode; className?: string; deg?: number }) {
  const ref = useTilt<HTMLDivElement>(deg);
  return (
    <div ref={ref} className={`tilt ${className}`}>
      {children}
    </div>
  );
}

/** A button or link that leans toward the cursor. */
export function Magnetic({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useMagnetic<HTMLDivElement>();
  return (
    <div ref={ref} className={`inline-block ${className}`}>
      {children}
    </div>
  );
}
