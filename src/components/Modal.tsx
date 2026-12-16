import { UiText, useCopy } from "../text/Typography";
import {
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";

let openDialogs = 0;
let originalOverflow = "";
let originalPadding = "";
// This hint must not keep an unmounted editor or closed dialog subtree alive.
let pointerOrigin: { element: WeakRef<HTMLElement>; at: number } | null = null;

/** Safari does not focus buttons on a pointer click. Track the semantic trigger
 * so nested dialogs still return focus to the control that opened them. */
export function ModalFocusProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const pointer = (event: PointerEvent) => {
      const target =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(
              'button, a[href], [role="button"]',
            )
          : null;
      pointerOrigin = target
        ? { element: new WeakRef(target), at: performance.now() }
        : null;
    };
    const keyboard = () => {
      pointerOrigin = null;
    };
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", keyboard, true);
      pointerOrigin = null;
    };
  }, []);
  return <>{children}</>;
}

/** Native dialogs provide a focus trap, inert background, and nested focus restoration. */
export function Modal({
  title,
  children,
  onClose,
  size = "large",
  className = "",
  tools,
  accessibleLabel,
}: {
  title: ReactNode;
  children: ReactNode;
  onClose: () => void;
  size?: "small" | "medium" | "large" | "full";
  className?: string;
  tools?: ReactNode;
  accessibleLabel?: string;
}) {
  const copy = useCopy();
  const ref = useRef<HTMLDialogElement>(null);
  const titleRegion = useRef<HTMLDivElement>(null);
  const titleElement = useRef<HTMLHeadingElement>(null);
  const [hasTitle, setHasTitle] = useState(false);
  const [titleScrolls, setTitleScrolls] = useState(false);
  const titleId = useId();
  const [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startedOnBackdrop = useRef(false);
  const close = () => {
    if (closing) return;
    setClosing(true);
    timer.current = setTimeout(
      onClose,
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160,
    );
  };
  useEffect(() => {
    const dialog = ref.current!;
    const pointerElement = pointerOrigin?.element.deref();
    const origin =
      pointerOrigin &&
      pointerElement?.isConnected &&
      performance.now() - pointerOrigin.at < 1200
        ? pointerElement
        : (document.activeElement as HTMLElement | null);
    if (openDialogs++ === 0) {
      originalOverflow = document.body.style.overflow;
      originalPadding = document.body.style.paddingRight;
      document.body.style.paddingRight = `${window.innerWidth - document.documentElement.clientWidth}px`;
      document.body.style.overflow = "hidden";
    }
    dialog.showModal();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      dialog.close();
      if (--openDialogs === 0) {
        document.body.style.overflow = originalOverflow;
        document.body.style.paddingRight = originalPadding;
      }
      if (origin?.isConnected) origin.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const region = titleRegion.current!;
    const measure = () =>
      setTitleScrolls(region.scrollHeight > region.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(region);
    if (region.firstElementChild) observer.observe(region.firstElementChild);
    if (region.lastElementChild) observer.observe(region.lastElementChild);
    measure();
    return () => observer.disconnect();
  }, [title]);
  useLayoutEffect(() => {
    const heading = titleElement.current!;
    const update = () => setHasTitle(!!heading.textContent?.trim());
    const observer = new MutationObserver(update);
    observer.observe(heading, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    update();
    return () => observer.disconnect();
  }, []);
  const fallbackLabel = accessibleLabel?.trim() || "Portfolio details";
  return (
    <dialog
      ref={ref}
      aria-labelledby={hasTitle ? titleId : undefined}
      aria-label={hasTitle ? undefined : fallbackLabel}
      className={`modal modal--${size} ${className} ${closing ? "is-closing" : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onPointerDown={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        startedOnBackdrop.current =
          event.target === event.currentTarget &&
          (event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom);
      }}
      onClick={(event) => {
        if (startedOnBackdrop.current && event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            close();
        }
        startedOnBackdrop.current = false;
      }}
    >
      <header className="modal__header">
        <div
          ref={titleRegion}
          className="modal__title-region"
          tabIndex={titleScrolls ? 0 : undefined}
          role={titleScrolls ? "region" : undefined}
          aria-labelledby={titleScrolls && hasTitle ? titleId : undefined}
          aria-label={titleScrolls && !hasTitle ? fallbackLabel : undefined}
        >
          <span className="eyebrow">
            <UiText name="modalEyebrow" />
          </span>
          <h2 ref={titleElement} id={titleId}>
            {title}
          </h2>
        </div>
        <div className="modal__tools">
          {tools}
          <button
            className="icon-button"
            onClick={close}
            aria-label={copy("closeDialog") || "Close dialog"}
          >
            <X size={20} />
          </button>
        </div>
      </header>
      <div className="modal__body">{children}</div>
    </dialog>
  );
}
