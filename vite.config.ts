import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { portfolioHead } from "./build/portfolio-head";
import { pdfAssets } from "./build/pdf-assets";

export default defineConfig(async ({ command, mode }) => ({
  base: "./",
  // Keep the running preview's optimized modules separate from other Vite
  // processes. Replacing its cache mid-session can break lazy PDF imports.
  cacheDir: command === "serve" && mode === "development"
    ? "node_modules/.vite-portfolio-preview"
    : undefined,
  plugins: [
    react(),
    portfolioHead(),
    pdfAssets(),
    ...(command === "serve" && mode !== "production"
      ? [(await import("./server/local-editor")).localEditorPlugin()]
      : []),
  ],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    allowedHosts: ["localhost"],
    watch: {
      ignored: [
        "**/.local/**",
        "**/test-results/**",
        "**/playwright-report/**",
      ],
    },
  },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
  build: { sourcemap: false },
}));
