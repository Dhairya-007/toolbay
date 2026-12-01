export type Theme = "light" | "dark" | "system";

const KEY = "toolbay.theme";

/**
 * Theme state.
 *
 * Dark is the default for a first visit - the design is built around it and
 * reads as intended there. Light is a first-class theme one click away, and
 * any explicit choice, "follow the system" included, is persisted and wins
 * from then on.
 *
 * The attribute is written to <html>, which is also what the inline script in
 * index.html sets before first paint. Both must agree or the page flashes.
 */
export function readTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
    return "dark";
  } catch {
    return "dark";
  }
}

export function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);

  try {
    // "system" is stored, because the default is no longer "system": choosing
    // it has to be distinguishable from never having chosen.
    localStorage.setItem(KEY, theme);
  } catch {
    /* private browsing - the choice still applies for this page view */
  }

  // Anything drawing its own colours (the WebGL scene) needs to re-read the
  // tokens; a CSS variable change fires no event of its own.
  window.dispatchEvent(new CustomEvent("themechange"));
}

/** The theme actually in effect, after resolving `system`. */
export function resolvedTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "light" || attr === "dark") return attr;
  // No attribute means "follow the system", explicitly chosen.
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
