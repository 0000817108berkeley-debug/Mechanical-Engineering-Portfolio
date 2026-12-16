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
import {
  hostedBootstrap,
  isHostedSnapshot,
  type HostedSnapshot,
} from "../editor/hosted-config";
import { UiText, TypographyProvider } from "../text/Typography";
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
  const snapshotRef = useRef<HostedSnapshot | null>(snapshot);
  const etag = useRef<string | null>(null);
  const refreshRef = useRef<(() => void) | null>(null);
  const latestDraft = useRef<PortfolioData | null>(null);
  const preserveDraft = useCallback((draft: PortfolioData) => {
    latestDraft.current = draft;
  }, []);

  useEffect(() => {
    // Owner editing has its own revision-checked save/draft lifecycle. Only the
    // separate, read-only viewers subscribe to changes made on that origin.
    if (!PAGES_PUBLIC && snapshotRef.current) return;
    let current: AbortController | null = null;
    let sequence = 0;
    let disposed = false;
    const refresh = async (supersede = false) => {
      if (disposed || (PAGES_PUBLIC && document.visibilityState === "hidden"))
        return;
      if (current && !supersede) return;
      current?.abort();
      const controller = new AbortController();
      current = controller;
      const request = ++sequence;
      let timedOut = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
        if (current === controller) current = null;
        if (!disposed && request === sequence) setFailed(true);
      }, 15_000);
      controller.signal.addEventListener("abort", () => clearTimeout(timeout), {
        once: true,
      });
      try {
        const response = await fetch(
          `${PUBLIC_PORTFOLIO_ORIGIN}/api/portfolio`,
          {
            credentials: PAGES_PUBLIC ? "omit" : "same-origin",
            cache: "no-store",
            headers: etag.current
              ? { "If-None-Match": etag.current }
              : undefined,
            signal: controller.signal,
          },
        );
        if (response.status === 304) {
          if (!snapshotRef.current)
            throw new Error("No saved portfolio is available.");
          if (!disposed && !controller.signal.aborted && request === sequence)
            setFailed(false);
          return;
        }
        if (
          !response.ok ||
          !response.headers.get("content-type")?.includes("application/json")
        )
          throw new Error("The portfolio response is unavailable.");
        const value: unknown = await response.json();
        if (!isHostedSnapshot(value))
          throw new Error("The portfolio response is invalid.");
        if (disposed || controller.signal.aborted || request !== sequence)
          return;
        const previous = snapshotRef.current;
        // A late response or intermediary serving an older revision cannot undo
        // a newer verified snapshot, including after a focus-triggered refresh.
        if (previous && value.revision < previous.revision) return;
        const nextEtag = response.headers.get("etag");
        const changedTemplate =
          previous?.revision === 0 &&
          value.revision === 0 &&
          nextEtag !== null &&
          nextEtag !== etag.current;
        etag.current = nextEtag;
        if (
          !previous ||
          value.revision > previous.revision ||
          changedTemplate
        ) {
          snapshotRef.current = value;
          setSnapshot(value);
        }
        setFailed(false);
      } catch {
        if (
          !disposed &&
          (!controller.signal.aborted || timedOut) &&
          request === sequence
        )
          setFailed(true);
      } finally {
        clearTimeout(timeout);
        if (current === controller) current = null;
      }
    };
    refreshRef.current = () => void refresh(true);
    void refresh();
    const onFocus = () => void refresh(true);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") current?.abort();
      else void refresh(true);
    };
    let interval: ReturnType<typeof setInterval> | undefined;
    if (PAGES_PUBLIC) {
      interval = setInterval(() => void refresh(), 5000);
      window.addEventListener("focus", onFocus);
      window.addEventListener("online", onFocus);
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      disposed = true;
      current?.abort();
      refreshRef.current = null;
      if (interval) clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [attempt]);

  const retry = () => {
    snapshotRef.current = null;
    etag.current = null;
    setSnapshot(null);
    setFailed(false);
    setAttempt((value) => value + 1);
  };
  const fallback = <RecoveryState draft={latestDraft} onRetry={retry} />;
  if (failed && !snapshot) return fallback;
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
      {PAGES_PUBLIC && failed && (
        <TypographyProvider data={snapshot.data}>
          <div className="container content-sync-notice" role="status">
            <p>
              <UiText name="portfolioRefreshUnavailable" />
            </p>
            <button
              className="text-link"
              onClick={() => refreshRef.current?.()}
            >
              <UiText name="refreshPortfolio" keepAccessible />
            </button>
          </div>
        </TypographyProvider>
      )}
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
