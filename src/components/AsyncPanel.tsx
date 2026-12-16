import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { FileWarning, LoaderCircle, RotateCcw } from "lucide-react";
import { UiText } from "../text/Typography";
import { RenderBoundary } from "./RenderBoundary";

interface AsyncPanelProps<Props extends object> {
  load: () => Promise<{ default: ComponentType<Props> }>;
  componentProps: Props;
  loading?: ReactNode;
  resetKey?: string | number;
}

/** Parent-owned content/drafts stay mounted if a lazy panel cannot load or render. */
export function AsyncPanel<Props extends object>({
  load,
  componentProps,
  loading,
  resetKey = "panel",
}: AsyncPanelProps<Props>) {
  const loader = useRef(load);
  loader.current = load;
  const [Panel, setPanel] = useState<ComponentType<Props> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setPanel(null);
    Promise.resolve()
      .then(() => loader.current())
      .then((module) => {
        if (active) setPanel(() => module.default);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, resetKey]);
  const fallback = (
    <div className="empty-state" role="alert">
      <FileWarning />
      <p>
        <UiText name="panelFailure" />
      </p>
      <button
        className="button button--quiet"
        onClick={() => setAttempt((value) => value + 1)}
      >
        <RotateCcw size={16} /> <UiText name="retryPanel" keepAccessible />
      </button>
    </div>
  );
  return failed ? (
    fallback
  ) : Panel ? (
    <RenderBoundary key={`${resetKey}:${attempt}`} fallback={fallback}>
      <Panel {...componentProps} />
    </RenderBoundary>
  ) : loading !== undefined ? (
    loading
  ) : (
    <div className="empty-state" role="status">
      <LoaderCircle className="spin" />
      <UiText name="loadingViewer" />
    </div>
  );
}
