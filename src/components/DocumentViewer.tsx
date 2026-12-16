import { FieldText, UiText, useCopy, useTextStyle } from "../text/Typography";
import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileWarning,
  LoaderCircle,
  Maximize,
  Minus,
  Plus,
} from "lucide-react";
import type { PDFDocumentProxy, TextLayer } from "pdfjs-dist";
import type { Resource } from "../types";
import { asset, downloadAsset } from "../lib";
import { createPdfTask, destroyPdfTask } from "../pdf";
import { MediaPlayer } from "./MediaPlayer";
import { MediaImage } from "./MediaImage";
import { MetadataSeparator } from "./MetadataSeparator";
import { interpolate } from "../text/copy";
import "../styles/pdf-text.css";

/** PDF.js is split from the homepage and loaded only when a document is opened. */
export default function DocumentViewer({ resource }: { resource: Resource }) {
  return (
    <DocumentViewerContent
      key={`${resource.kind}:${resource.src}`}
      resource={resource}
    />
  );
}

function DocumentViewerContent({ resource }: { resource: Resource }) {
  const copy = useCopy();
  const pageTextStyle = useTextStyle("copy--documentPage");
  const pageLabel = (number: number) =>
    pageTextStyle.text === undefined
      ? copy("documentPage", { page: number })
      : interpolate(pageTextStyle.text, { page: number });
  const [zoom, setZoom] = useState(1);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<"pdfFailure" | "imageFailure" | "">("");
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const scroll = useRef<HTMLDivElement>(null);
  const selectedPageTarget = useRef<number | null>(null);
  useEffect(() => {
    if (resource.kind !== "pdf") return;
    let active = true;
    const task = createPdfTask(resource.src, () => {
      if (active) setError("pdfFailure");
    });
    setError("");
    setPdf(null);
    setPageCount(0);
    setCurrentPage(1);
    setZoom(1);
    (async () => {
      const document = await task.promise;
      if (active) {
        setPdf(document);
        setPageCount(document.numPages);
      }
    })().catch(() => {
      if (active) setError("pdfFailure");
    });
    return () => {
      active = false;
      destroyPdfTask(task);
    };
  }, [resource.src, resource.kind]);
  const goToPage = (number: number) => {
    const target = Math.max(1, Math.min(pageCount, number));
    selectedPageTarget.current = target;
    const region = scroll.current;
    const page = region?.querySelector<HTMLElement>(
      `[data-page-number="${target}"]`,
    );
    if (region && page)
      region.scrollTo({
        top:
          page.getBoundingClientRect().top -
          region.getBoundingClientRect().top +
          region.scrollTop -
          20,
        behavior: "instant",
      });
    setCurrentPage(target);
  };
  return (
    <div className="document-viewer">
      <div className="document-toolbar">
        <span className="mono">
          {resource.sample ? (
            <UiText name="sampleDocument" />
          ) : (
            <FieldText object={resource} field="category" />
          )}
          {pageCount > 0 && (
            <>
              <MetadataSeparator />
              <UiText
                name={
                  pageCount === 1 ? "documentPagesOne" : "documentPagesMany"
                }
                values={{ count: pageCount }}
              />
            </>
          )}
        </span>
        <div className="document-actions">
          {pageCount > 1 && (
            <div className="page-controls">
              <button
                className="icon-button"
                aria-label={
                  copy("previousDocumentPage") || "Previous document page"
                }
                disabled={currentPage === 1}
                onClick={() => goToPage(currentPage - 1)}
              >
                <ChevronLeft size={17} />
              </button>
              <label className="sr-only" htmlFor="document-page-select">
                <UiText name="documentPage2" keepAccessible />
              </label>
              <select
                id="document-page-select"
                data-inline-text-target="copy--documentPage"
                hidden={pageTextStyle.hidden || pageLabel(currentPage) === ""}
                style={pageTextStyle.style}
                value={currentPage}
                onChange={(event) => goToPage(Number(event.target.value))}
              >
                {Array.from({ length: pageCount }, (_, index) => (
                  <option key={index} value={index + 1}>
                    {pageLabel(index + 1) || String(index + 1)}
                  </option>
                ))}
              </select>
              <button
                className="icon-button"
                aria-label={copy("nextDocumentPage") || "Next document page"}
                disabled={currentPage === pageCount}
                onClick={() => goToPage(currentPage + 1)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          )}
          {["pdf", "image"].includes(resource.kind) && (
            <>
              <button
                className="icon-button"
                aria-label={copy("zoomOut") || "Zoom out"}
                disabled={zoom <= 0.5}
                onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
              >
                <Minus size={17} />
              </button>
              <span className="mono zoom-value">
                <UiText
                  name="documentZoom"
                  values={{ zoom: Math.round(zoom * 100) }}
                />
              </span>
              <button
                className="icon-button"
                aria-label={copy("zoomIn") || "Zoom in"}
                disabled={zoom >= 3}
                onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
              >
                <Plus size={17} />
              </button>
              <button
                className="icon-button"
                aria-label={
                  copy("fitDocumentToWidth") || "Fit document to width"
                }
                title={copy("fitToWidth")}
                onClick={() => setZoom(1)}
              >
                <Maximize size={16} />
              </button>
            </>
          )}
          <a
            className="button button--quiet"
            href={downloadAsset(resource.src)}
            download
            target="_blank"
            rel="noopener noreferrer"
          >
            <Download size={16} /> <UiText name="download" keepAccessible />
          </a>
          {resource.original && (
            <a
              className="button button--quiet"
              href={downloadAsset(resource.original)}
              download
              target="_blank"
              rel="noopener noreferrer"
            >
              <UiText name="originalFile" keepAccessible />
            </a>
          )}
        </div>
      </div>
      <div
        className="document-scroll"
        ref={scroll}
        tabIndex={0}
        role="region"
        aria-label={
          copy("scrollableDocument", { title: resource.title }) ||
          resource.title
        }
        onWheel={() => {
          selectedPageTarget.current = null;
        }}
        onPointerDown={() => {
          selectedPageTarget.current = null;
        }}
        onKeyDown={() => {
          selectedPageTarget.current = null;
        }}
        onScroll={() => {
          // Short landscape pages can share a viewport. Preserve an explicit page
          // choice until the reader scrolls manually, even if scrollTop is clamped.
          if (selectedPageTarget.current !== null) return;
          if (!scroll.current || pageCount <= 1) return;
          const line = scroll.current.getBoundingClientRect().top + 80;
          let active = 1;
          scroll.current
            .querySelectorAll<HTMLElement>("[data-page-number]")
            .forEach((page) => {
              if (page.getBoundingClientRect().top <= line)
                active = Number(page.dataset.pageNumber);
            });
          setCurrentPage(active);
        }}
      >
        {error ? (
          <div className="empty-state">
            <FileWarning />
            <p>
              <UiText name={error} />
            </p>
          </div>
        ) : resource.kind === "pdf" ? (
          pdf ? (
            <div className="pdf-pages" style={{ width: `${zoom * 100}%` }}>
              {Array.from({ length: pageCount }, (_, i) => (
                <PdfPage
                  key={`${resource.id}-${i}`}
                  pdf={pdf}
                  number={i + 1}
                  total={pageCount}
                  zoom={zoom}
                  current={currentPage === i + 1 && pageCount > 1}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state" role="status">
              <LoaderCircle className="spin" />{" "}
              <UiText name="loadingDocument" />
            </div>
          )
        ) : resource.kind === "image" ? (
          <MediaImage
            className="document-image"
            placeholder={!!resource.sample}
            style={{ width: `${zoom * 100}%` }}
            src={resource.src ? asset(resource.src) : undefined}
            alt={resource.title}
            onError={() => setError("imageFailure")}
          />
        ) : resource.kind === "video" ? (
          <MediaPlayer
            kind="video"
            src={resource.src}
            title={resource.title}
            captions={resource.captions}
            transcript={resource.transcript}
            textSource={resource}
          />
        ) : (
          <MediaPlayer
            kind="audio"
            src={resource.src}
            title={resource.title}
            transcript={resource.transcript}
            textSource={resource}
          />
        )}
      </div>
    </div>
  );
}

function PdfPage({
  pdf,
  number,
  total,
  zoom,
  current,
}: {
  pdf: PDFDocumentProxy;
  number: number;
  total: number;
  zoom: number;
  current: boolean;
}) {
  const copy = useCopy();
  const canvas = useRef<HTMLCanvasElement>(null);
  const textContainer = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  const [inView, setInView] = useState(false);
  const [ratio, setRatio] = useState(8.5 / 11);
  const [renderError, setRenderError] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
      },
      { rootMargin: "400px" },
    );
    observer.observe(container.current!);
    const resize = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    resize.observe(container.current!);
    return () => {
      observer.disconnect();
      resize.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!inView) {
      // Keep the page's dimensions, but release off-screen canvases and text.
      // A long course reader should not hold every high-resolution page in RAM.
      if (canvas.current) {
        canvas.current.width = 0;
        canvas.current.height = 0;
      }
      textContainer.current?.replaceChildren();
      return;
    }
    setRenderError(false);
    let canceled = false;
    let rendering:
      | ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>
      | undefined;
    let textLayer: TextLayer | undefined;
    (async () => {
      const page = await pdf.getPage(number);
      if (canceled || !canvas.current) return;
      const original = page.getViewport({ scale: 1 });
      setRatio(original.width / original.height);
      const displayViewport = page.getViewport({
        scale: width / original.width,
      });
      // Bound canvas memory at high zoom while retaining device-pixel sharpness.
      const density = Math.min(
        devicePixelRatio,
        2,
        4096 / displayViewport.height,
        4096 / displayViewport.width,
      );
      const viewport = page.getViewport({
        scale: (width / original.width) * density,
      });
      const element = canvas.current;
      element.width = viewport.width;
      element.height = viewport.height;
      rendering = page.render({ canvas: element, viewport });
      await rendering.promise;
      if (canceled || !textContainer.current) return;
      const { TextLayer } = await import("pdfjs-dist");
      if (canceled || !textContainer.current) return;
      const layer = textContainer.current;
      layer.replaceChildren();
      layer.style.setProperty(
        "--total-scale-factor",
        String(displayViewport.scale * displayViewport.userUnit),
      );
      textLayer = new TextLayer({
        container: layer,
        viewport: displayViewport,
        textContentSource: page.streamTextContent(),
      });
      await textLayer.render();
    })().catch((error) => {
      if (error?.name !== "RenderingCancelledException" && !canceled)
        setRenderError(true);
    });
    return () => {
      canceled = true;
      rendering?.cancel();
      textLayer?.cancel();
    };
  }, [pdf, number, width, zoom, inView]);
  return (
    <div
      ref={container}
      className={`pdf-page ${current ? "is-current" : ""}`}
      style={{ aspectRatio: ratio }}
      data-page-number={number}
      role="group"
      aria-current={current ? "page" : undefined}
      aria-label={
        copy("documentPageCount", { page: number, count: total }) ||
        `Page ${number}`
      }
    >
      <canvas ref={canvas} aria-hidden="true" />
      <div ref={textContainer} className="pdf-text-layer" />
      {renderError && (
        <p className="pdf-page-error">
          <UiText name="pdfPageFailure" values={{ page: number }} />
        </p>
      )}
    </div>
  );
}
