import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
// StaticRouter moved into the `react-router` package in v7; `react-router-dom/server`
// no longer exists and resolving it fails the SSR build.
import { StaticRouter } from "react-router";
import { App } from "./App.tsx";

/**
 * Server entry, used only at build time by scripts/prerender.mjs.
 *
 * Every route is rendered to static HTML and written to its own file, so a
 * crawler (and the first paint) gets the real page instead of an empty div.
 * This is the difference between a tool site that ranks and one that does not:
 * Googlebot does render JavaScript, but it queues it, deprioritises it, and
 * many other crawlers and every social preview fetcher do not render at all.
 */
export function render(path: string): string {
  return renderToString(
    <StrictMode>
      <StaticRouter location={path}>
        <App />
      </StaticRouter>
    </StrictMode>,
  );
}
