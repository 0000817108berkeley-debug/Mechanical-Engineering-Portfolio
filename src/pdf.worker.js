import workerSource from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// Keep the installed worker as a raw asset in development too. Importing its
// package code through Vite's worker optimizer can reload the page on first use.
import(/* @vite-ignore */ workerSource)
  .then(() => self.postMessage("portfolio-pdf-worker-ready"))
  .catch(() => self.postMessage("portfolio-pdf-worker-failed"));
