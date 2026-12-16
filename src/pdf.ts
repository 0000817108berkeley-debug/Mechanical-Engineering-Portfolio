import { asset } from "./lib";
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  PDFWorker,
} from "pdfjs-dist";

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | undefined;

/** Share only the lazy runtime; each document owns its worker and lifetime. */
export function loadPdfJs() {
  pdfjsPromise ??= import("pdfjs-dist").catch((error) => {
    pdfjsPromise = undefined;
    throw error;
  });
  return pdfjsPromise;
}

export interface PdfTask {
  promise: Promise<PDFDocumentProxy>;
  destroy: () => Promise<void>;
}

/** An explicit port avoids PDF.js's permanent fake-worker fallback after a
 * transient worker download failure. The supported per-document worker option
 * also prevents closing a viewer from terminating a simultaneous thumbnail. */
export function createPdfTask(src: string, onFailure?: () => void): PdfTask {
  const controller = new AbortController();
  let nativeWorker: Worker | undefined;
  let worker: PDFWorker | undefined;
  let task: PDFDocumentLoadingTask | undefined;
  let cleanupWorker: (() => void) | undefined;
  let destroying: Promise<void> | undefined;
  let failed = false;
  let rejectFailure!: (reason: unknown) => void;
  const failure = new Promise<never>((_, reject) => {
    rejectFailure = reject;
  });
  const stopWorker = () => {
    cleanupWorker?.();
    worker?.destroy();
    nativeWorker?.terminate();
    worker = undefined;
    nativeWorker = undefined;
  };
  const destroy = () => {
    if (destroying) return destroying;
    controller.abort();
    rejectFailure(controller.signal.reason);
    const currentTask = task;
    task = undefined;
    if (!currentTask || failed) {
      void currentTask?.destroy().catch(() => undefined);
      stopWorker();
      destroying = Promise.resolve();
    } else {
      // Let healthy transports finish gracefully. An unresponsive owned worker
      // cannot hold a dismissed view indefinitely or affect another document.
      destroying = new Promise<void>((resolve) => {
        const finish = () => {
          stopWorker();
          resolve();
        };
        const timeout = window.setTimeout(finish, 1000);
        void currentTask
          .destroy()
          .catch(() => undefined)
          .finally(() => {
            window.clearTimeout(timeout);
            finish();
          });
      });
    }
    return destroying;
  };
  const fail = (error: Error) => {
    if (controller.signal.aborted || failed) return;
    failed = true;
    rejectFailure(error);
    void destroy();
    onFailure?.();
  };
  const operation = (async () => {
    const [pdfjs, module] = await Promise.all([
      loadPdfJs(),
      import("./pdf.worker.js?worker&url"),
    ]);
    controller.signal.throwIfAborted();
    nativeWorker = new Worker(module.default, { type: "module" });
    const ready = new Promise<void>((resolve) => {
      const timeout = window.setTimeout(
        () => fail(new Error("PDF worker did not become ready.")),
        30_000,
      );
      const message = (event: MessageEvent) => {
        if (event.data === "portfolio-pdf-worker-ready") {
          window.clearTimeout(timeout);
          resolve();
        } else if (event.data === "portfolio-pdf-worker-failed") {
          fail(new Error("PDF worker could not be loaded."));
        }
      };
      const errored = (event: Event) => {
        event.preventDefault();
        fail(new Error("PDF worker stopped responding."));
      };
      nativeWorker!.addEventListener("message", message);
      nativeWorker!.addEventListener("error", errored);
      nativeWorker!.addEventListener("messageerror", errored);
      cleanupWorker = () => {
        window.clearTimeout(timeout);
        nativeWorker?.removeEventListener("message", message);
        nativeWorker?.removeEventListener("error", errored);
        nativeWorker?.removeEventListener("messageerror", errored);
      };
    });
    await Promise.race([ready, failure]);
    controller.signal.throwIfAborted();
    worker = pdfjs.PDFWorker.create({ port: nativeWorker });
    task = pdfjs.getDocument({ ...pdfSourceOptions(src), worker });
    return await task.promise;
  })();
  const promise = Promise.race([operation, failure]).catch((error) => {
    void destroy().catch(() => undefined);
    throw error;
  });
  return { promise, destroy };
}

/** Auxiliary rendering files resolve correctly beneath a repository URL prefix. */
export function pdfSourceOptions(src: string) {
  const supportBase = new URL(asset("assets/pdfjs/"), window.location.href)
    .href;
  return {
    url: asset(src),
    cMapUrl: `${supportBase}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${supportBase}standard_fonts/`,
    wasmUrl: `${supportBase}wasm/`,
    iccUrl: `${supportBase}iccs/`,
  };
}

export { isPdfReference } from "./media";

/** A canceled view has no consumer for teardown errors from its in-flight worker. */
export function destroyPdfTask(task: PdfTask | undefined) {
  void task?.destroy().catch(() => undefined);
}
