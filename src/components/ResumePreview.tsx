import { useEffect, useRef, useState } from "react";
import { FileText, LoaderCircle } from "lucide-react";
import type { PDFPageProxy, RenderTask } from "pdfjs-dist";
import { asset } from "../lib";
import { destroyPdfTask, createPdfTask, isPdfReference } from "../pdf";
import { EmptyImage, MediaImage } from "./MediaImage";
import { RenderBoundary } from "./RenderBoundary";
import { UiText, useCopy } from "../text/Typography";
import "../styles/resume-preview.css";

interface ResumePreviewProps {
  src: string;
  title: string;
  sample?: boolean;
}

/** A cover only: the enclosing summary button opens the complete document. */
export function ResumePreview({ src, title, sample }: ResumePreviewProps) {
  const copy = useCopy();
  const label = copy(sample ? "sampleResumePreviewAlt" : "resumePreviewAlt", {
    title,
  });
  if (sample && src === "assets/resume/sample-resume.pdf")
    return <EmptyImage />;
  return (
    <RenderBoundary key={src} fallback={<EmptyImage />}>
      {isPdfReference(src) ? (
        <PdfResumePreview key={src} src={src} label={label} />
      ) : (
        <MediaImage
          src={asset(src)}
          alt={label}
          fetchPriority="high"
          placeholder={!!sample}
        />
      )}
    </RenderBoundary>
  );
}

function PdfResumePreview({ src, label }: { src: string; label: string }) {
  const copy = useCopy();
  const container = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [loaded, setLoaded] = useState<{
    page: PDFPageProxy;
    ratio: number;
  } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const page = loaded?.page;
  const ratio = loaded?.ratio ?? 8.5 / 11;
  const displayWidth = Math.max(0, Math.min(size.width, size.height * ratio));
  const displayHeight = displayWidth / ratio;

  useEffect(() => {
    const element = container.current!;
    const resize = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      setSize((previous) =>
        previous.width === width && previous.height === height
          ? previous
          : { width, height },
      );
    });
    const intersection = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNearViewport(true);
          intersection.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    resize.observe(element);
    intersection.observe(element);
    return () => {
      resize.disconnect();
      intersection.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!nearViewport) return;
    setLoaded(null);
    setStatus("loading");
    let active = true;
    const task = createPdfTask(src, () => {
      if (active) setStatus("error");
    });
    (async () => {
      const document = await task.promise;
      if (!active) return;
      const firstPage = await document.getPage(1);
      if (!active) return;
      const viewport = firstPage.getViewport({ scale: 1 });
      if (
        !(viewport.width > 0 && viewport.height > 0) ||
        !Number.isFinite(viewport.width / viewport.height)
      )
        throw new Error("Invalid PDF page dimensions");
      setLoaded({ page: firstPage, ratio: viewport.width / viewport.height });
    })().catch(() => {
      if (active) setStatus("error");
    });
    return () => {
      active = false;
      destroyPdfTask(task);
    };
  }, [src, nearViewport]);

  useEffect(() => {
    if (!page || !canvas.current || !displayWidth || !displayHeight) return;
    let active = true;
    let rendering: RenderTask | undefined;
    setStatus("loading");
    (async () => {
      const originalPage = page.getViewport({ scale: 1 });
      const density = Math.min(
        window.devicePixelRatio || 1,
        2,
        2048 / displayWidth,
        2048 / displayHeight,
      );
      const viewport = page.getViewport({
        scale: (displayWidth / originalPage.width) * density,
      });
      const element = canvas.current!;
      element.width = Math.ceil(viewport.width);
      element.height = Math.ceil(viewport.height);
      rendering = page.render({ canvas: element, viewport });
      await rendering.promise;
      if (active) setStatus("ready");
    })().catch((error) => {
      if (active && error?.name !== "RenderingCancelledException")
        setStatus("error");
    });
    return () => {
      active = false;
      rendering?.cancel();
    };
  }, [page, displayWidth, displayHeight]);

  return (
    <span
      ref={container}
      className="resume-pdf-preview"
      role="img"
      aria-label={
        status === "error"
          ? copy("resumePreviewUnavailableAlt", { label })
          : label
      }
      data-status={status}
    >
      <span
        className="resume-pdf-sheet"
        style={{
          width: displayWidth || undefined,
          height: displayHeight || undefined,
          aspectRatio: ratio,
        }}
      >
        <canvas ref={canvas} aria-hidden="true" />
        {status !== "ready" && (
          <span className="resume-pdf-status" aria-hidden="true">
            {status === "error" ? (
              <FileText size={24} />
            ) : (
              <LoaderCircle className="spin" size={22} />
            )}
            <span>
              <UiText
                name={
                  status === "error"
                    ? "resumePreviewUnavailable"
                    : "loadingResumePreview"
                }
              />
            </span>
            {status === "error" && (
              <small>
                <UiText name="openResumePreview" />
              </small>
            )}
          </span>
        )}
      </span>
    </span>
  );
}
