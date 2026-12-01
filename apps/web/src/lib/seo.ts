import { useEffect } from "react";
import { renderMeta, type MetaInput } from "@toolbay/toolkit";

/**
 * Applies head metadata on client-side navigation.
 *
 * The build prerenders correct tags into every HTML file, so crawlers and the
 * first paint are already right - this only keeps the head honest as the user
 * navigates within the SPA, which matters for link previews when someone
 * copies the URL from the address bar after clicking around.
 */
export function useSeo(meta: MetaInput): void {
  useEffect(() => {
    const html = renderMeta(meta);
    const doc = new DOMParser().parseFromString(`<head>${html}</head>`, "text/html");

    // Remove the tags we manage, leaving anything the build put there alone.
    const managed = 'title, meta[name="description"], meta[name="keywords"], link[rel="canonical"], meta[property^="og:"], meta[name^="twitter:"], script[type="application/ld+json"]';
    document.head.querySelectorAll(managed).forEach((el) => el.remove());
    doc.head.childNodes.forEach((node) => {
      document.head.appendChild(document.importNode(node, true));
    });
  }, [meta]);
}
