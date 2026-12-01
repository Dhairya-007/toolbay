import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

/**
 * Route transitions.
 *
 * A panel wipes up over the outgoing page and away from the incoming one. The
 * incoming content is committed while the panel covers the viewport, so the
 * swap is never visible.
 *
 * Deliberately short - 420ms each way. A transition long enough to admire is
 * long enough to resent on the fourth navigation, and people navigate this
 * site to get work done.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const [shown, setShown] = useState(children);
  const [covering, setCovering] = useState(false);
  const pathRef = useRef(location.pathname);

  useEffect(() => {
    if (location.pathname === pathRef.current) {
      // Same route, new props: swap straight through with no animation.
      setShown(children);
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      pathRef.current = location.pathname;
      setShown(children);
      return;
    }

    pathRef.current = location.pathname;
    setCovering(true);

    const swap = window.setTimeout(() => {
      setShown(children);
      window.scrollTo(0, 0);
    }, 380);
    const reveal = window.setTimeout(() => setCovering(false), 430);

    return () => {
      clearTimeout(swap);
      clearTimeout(reveal);
    };
    // `children` changes identity every render; the route is the real trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  return (
    <>
      <div className={`page-wipe ${covering ? "is-covering" : ""}`} aria-hidden />
      {shown}
    </>
  );
}
