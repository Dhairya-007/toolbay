import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App.tsx";
import "./styles/app.css";

// Reveal animations start elements at opacity 0. If this script runs, the
// class comes off and CSS takes over; if it never runs, `.no-js` keeps every
// element visible rather than leaving a blank page.
document.documentElement.classList.remove("no-js");

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from the document");

const tree = (
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);

// The build prerenders each route to static HTML. Hydrate it when it is there
// so the first paint is not thrown away; mount fresh in dev, where it is not.
if (root.hasChildNodes()) {
  hydrateRoot(root, tree);
} else {
  createRoot(root).render(tree);
}
