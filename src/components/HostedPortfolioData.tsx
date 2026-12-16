import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Download, LoaderCircle, RotateCcw } from "lucide-react";
import type { PortfolioData } from "../types";
import { hostedBootstrap, isHostedSnapshot } from "../editor/hosted-config";
import { UiText } from "../text/Typography";
import { RenderBoundary } from "./RenderBoundary";
import { PAGES_PUBLIC, PUBLIC_PORTFOLIO_ORIGIN } from "../public-config";

/** Hosted pages use saved data only. The repository template is not a fallback. */
export function HostedPortfolioData({
  children,
}: {
  children: (
    data: PortfolioData,
    preserveDraft: (draft: PortfolioData) => void,
  ) => ReactNode;
}) {
  const [snapshot, setSnapshot] = useState(() =>
    PAGES_PUBLIC ? null : hostedBootstrap(),
  );
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const latestDraft = useRef<PortfolioData | null>(null);
  const preserveDraft = useCallback((draft: PortfolioData) => {
    latestDraft.current = draft;
  }, []);

  useEffect(() => {
    if (snapshot) return;
    const controller = new AbortController();
    setFailed(false);
    (async () => {
      const response = await fetch(`${PUBLIC_PORTFOLIO_ORIGIN}/api/portfolio`, {
        credentials: PAGES_PUBLIC ? "omit" : "same-origin",
        cache: "no-store",
        signal: controller.signal,
      });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.includes("application/json")
      )
        throw new Error("The portfolio response is unavailable.");
      const value: unknown = await response.json();
      if (!isHostedSnapshot(value))
        throw new Error("The portfolio response is invalid.");
      if (!controller.signal.aborted) setSnapshot(value);
    })().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [snapshot, attempt]);

  const retry = () => {
    setSnapshot(null);
    setFailed(false);
    setAttempt((value) => value + 1);
  };
  const fallback = <RecoveryState draft={latestDraft} onRetry={retry} />;
  if (failed) return fallback;
  if (!snapshot)
    return (
      <main className="container" style={{ paddingTop: "15vh" }}>
        <div className="empty-state" role="status">
          <LoaderCircle className="spin" />
          <UiText name="loadingPortfolio" />
        </div>
      </main>
    );
  return (
    <RenderBoundary key={attempt} fallback={fallback}>
      {children(snapshot.data, preserveDraft)}
    </RenderBoundary>
  );
}

/** Read the ref when the boundary displays its fallback, after any failing edit. */
function RecoveryState({
  draft,
  onRetry,
}: {
  draft: RefObject<PortfolioData | null>;
  onRetry: () => void;
}) {
  const exportDraft = () => {
    if (!draft.current) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(draft.current, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "portfolio-recovery-draft.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <main className="container" style={{ paddingTop: "15vh" }}>
      <div className="empty-state" role="alert">
        <p>
          <UiText name="portfolioUnavailable" />
        </p>
        {draft.current && (
          <>
            <p>
              <UiText name="portfolioDraftRecovery" />
            </p>
            <button className="button button--quiet" onClick={exportDraft}>
              <Download size={16} />
              <UiText name="exportRecoveryDraft" keepAccessible />
            </button>
          </>
        )}
        <button className="button button--quiet" onClick={onRetry}>
          <RotateCcw size={16} />
          <UiText
            name={draft.current ? "reloadSavedPortfolio" : "retryPortfolio"}
            keepAccessible
          />
        </button>
      </div>
    </main>
  );
}
