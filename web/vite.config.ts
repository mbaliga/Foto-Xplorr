import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// Only in the built site: the dev server needs inline scripts. Nothing may be fetched from, or sent to, anywhere else.
const CSP =
  "default-src 'self'; connect-src 'self' blob:; img-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self' blob:; " +
  "script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
const csp = (): Plugin => ({
  name: "fotoz-csp",
  apply: "build",
  transformIndexHtml: (html) => html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

export default defineConfig({
  base: "./",
  plugins: [csp()],
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
  build: { target: "es2022", outDir: "dist", chunkSizeWarningLimit: 2200, modulePreload: { polyfill: false } },
  worker: { format: "es" },
  test: { environment: "node", include: ["test/**/*.test.ts"] },
});
