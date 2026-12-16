import { useEffect, useState, type ComponentType } from "react";
import { Download, FileWarning, LoaderCircle, RotateCcw } from "lucide-react";
import type { Resource } from "../types";
import { downloadAsset } from "../lib";
import { UiText } from "../text/Typography";
import { RenderBoundary } from "./RenderBoundary";

/** Catch lazy module failures before React receives a rejected component promise. */
export function DocumentViewerFrame({ resource }: { resource: Resource }) {
  const [Viewer, setViewer] = useState<ComponentType<{
    resource: Resource;
  }> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setViewer(null);
    import("./DocumentViewer")
      .then((module) => {
        if (active) setViewer(() => module.default);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const resourceKey = `${resource.kind}:${resource.src}`;
  const fallback = (
    <div className="document-viewer">
      <div className="document-toolbar">
        <a
          className="button button--quiet"
          href={downloadAsset(resource.src)}
          download
          target="_blank"
          rel="noopener noreferrer"
        >
          <Download size={16} /> <UiText name="download" keepAccessible />
        </a>
        <button
          className="button button--quiet"
          onClick={() => setAttempt((value) => value + 1)}
        >
          <RotateCcw size={16} /> <UiText name="retryDocument" keepAccessible />
        </button>
      </div>
      <div className="empty-state" role="alert">
        <FileWarning />
        <p>
          <UiText
            name={resource.kind === "image" ? "imageFailure" : "pdfFailure"}
          />
        </p>
      </div>
    </div>
  );
  return failed ? (
    fallback
  ) : Viewer ? (
    <RenderBoundary key={`${resourceKey}:${attempt}`} fallback={fallback}>
      <Viewer key={resourceKey} resource={resource} />
    </RenderBoundary>
  ) : (
    <div className="empty-state" role="status">
      <LoaderCircle className="spin" />
      <UiText name="loadingViewer" />
    </div>
  );
}
