import { defineConfig, type PreviewServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Makes `vite preview` behave like a real static host.
 *
 * Vite previews in SPA mode by default, rewriting every unknown path to
 * index.html. That silently served the home page for /tools/video-trim and hid
 * the fact that prerendering had worked - exactly the regression the build is
 * meant to make visible. Netlify, Vercel, Cloudflare Pages and GitHub Pages all
 * resolve /foo to /foo/index.html, so do that here before the SPA fallback.
 *
 * Only `preview` is patched. The dev server keeps its SPA fallback, because in
 * dev there are no prerendered files and client-side routing needs it.
 */
function previewLikeStaticHost(outDir = "dist") {
  return {
    name: "preview-like-static-host",
    configurePreviewServer(server: PreviewServer) {
      server.middlewares.use((req, _res, next) => {
        const url = (req.url ?? "/").split("?")[0] ?? "/";
        // Only bare paths - anything with a dot is a real asset request.
        if (url !== "/" && !url.includes(".")) {
          const clean = url.replace(/\/$/, "");
          if (existsSync(join(outDir, clean, "index.html"))) {
            req.url = `${clean}/index.html`;
          }
        }
        next();
      });
    },
  };
}

const pkg = (p: string) => fileURLToPath(new URL(`../../packages/${p}`, import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss(), previewLikeStaticHost()],
  resolve: {
    alias: {
      "@toolbay/toolkit": pkg("toolkit/src/index.ts"),
      "@toolbay/engines": pkg("engines/src/index.ts"),
      "@toolbay/agent": pkg("agent/src/index.ts"),
    },
  },
  build: {
    target: "es2022",
    // ffmpeg.wasm and the Anthropic SDK are both large and neither is needed
    // for first paint, so keep them out of the entry chunk.
    rollupOptions: {
      // Dependencies are not ours to fix. Zod ships /** @__PURE__ */ annotations
      // in positions Rollup will not read, which prints two paragraphs of
      // warning on every single build. Silence that one class from node_modules
      // only - anything originating in our own source still surfaces.
      onwarn(warning, defaultHandler) {
        if (
          warning.code === "INVALID_ANNOTATION" &&
          (warning.id ?? "").includes("node_modules")
        ) {
          return;
        }
        defaultHandler(warning);
      },
      output: {
        manualChunks(id) {
          if (id.includes("@ffmpeg")) return "ffmpeg";
          if (id.includes("@anthropic-ai") || id.includes("/zod/")) return "agent-model";
          if (id.includes("node_modules/react") || id.includes("react-router")) return "react";
          if (id.includes("lucide-react")) return "icons";
          return undefined;
        },
      },
    },
  },
  server: { port: 5173, open: false },
});
