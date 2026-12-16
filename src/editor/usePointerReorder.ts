import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

type Options = {
  keys: string[];
  labels: string[];
  onMove: (from: number, to: number) => void;
  announce: (message: string) => void;
};
type DragView = {
  from: number;
  insertion: number | null;
  x: number;
  y: number;
  label: string;
};
type Session = {
  pointerId: number;
  from: number;
  keys: string[];
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  insertion: number | null;
  handle: HTMLButtonElement;
};

/** Pointer capture supports mouse, pen and touch without native HTML drag-and-drop. */
export function usePointerReorder(options: Options) {
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const current = useRef(options);
  current.current = options;
  const session = useRef<Session | null>(null);
  const frame = useRef<number | null>(null);
  const [drag, setDrag] = useState<DragView | null>(null);

  const rows = () =>
    Array.from(listRef.current?.children ?? []).filter(
      (element): element is HTMLElement =>
        element instanceof HTMLElement &&
        element.dataset.sortableOwner === listId,
    );

  function geometry(active: Session) {
    const root = listRef.current;
    if (!root) return;
    const bounds = root.getBoundingClientRect();
    const valid =
      active.x >= bounds.left - 24 &&
      active.x <= bounds.right + 24 &&
      active.y >= bounds.top - 24 &&
      active.y <= bounds.bottom + 24;
    const entries = rows();
    let insertion = entries.findIndex((element) => {
      const rect = element.getBoundingClientRect();
      return active.y < rect.top + rect.height / 2;
    });
    if (insertion < 0) insertion = entries.length;
    active.insertion = valid ? insertion : null;
    setDrag({
      from: active.from,
      insertion: active.insertion,
      x: active.x,
      y: active.y,
      label: current.current.labels[active.from],
    });
  }

  function autoScroll(active: Session) {
    const root = listRef.current;
    if (!root) return false;
    const bounds = root.getBoundingClientRect();
    if (active.x < bounds.left - 24 || active.x > bounds.right + 24)
      return false;
    let scroller = root.parentElement;
    while (
      scroller &&
      !(
        scroller.scrollHeight > scroller.clientHeight &&
        /auto|scroll/.test(getComputedStyle(scroller).overflowY)
      )
    )
      scroller = scroller.parentElement;
    scroller ??= document.scrollingElement as HTMLElement;
    const documentScroll = scroller === document.scrollingElement;
    const rect = scroller.getBoundingClientRect();
    const toolbar = root
      .closest(".portfolio-editor")
      ?.querySelector(".editor-toolbar")
      ?.getBoundingClientRect();
    const top = Math.max(documentScroll ? 0 : rect.top, toolbar?.bottom ?? 0);
    const bottom = documentScroll ? innerHeight : rect.bottom;
    const edge = 56;
    const delta =
      active.y < top + edge
        ? -Math.min(20, Math.ceil(((top + edge - active.y) / edge) * 16))
        : active.y > bottom - edge
          ? Math.min(20, Math.ceil(((active.y - bottom + edge) / edge) * 16))
          : 0;
    const previous = scroller.scrollTop;
    if (delta) scroller.scrollTop += delta;
    return scroller.scrollTop !== previous;
  }

  function queueFrame() {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const active = session.current;
      if (!active?.active) return;
      const scrolled = autoScroll(active);
      geometry(active);
      if (scrolled) queueFrame();
    });
  }

  function finish(commit: boolean) {
    const active = session.current;
    if (!active) return;
    session.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    if (active.handle.hasPointerCapture(active.pointerId))
      active.handle.releasePointerCapture(active.pointerId);
    setDrag(null);
    if (!active.active) return;
    const unchanged =
      active.keys.length === current.current.keys.length &&
      active.keys.every((key, index) => key === current.current.keys[index]);
    if (!commit || active.insertion === null || !unchanged) {
      current.current.announce(
        unchanged
          ? "Reordering cancelled."
          : "The list changed. Reordering cancelled.",
      );
      active.handle.focus({ preventScroll: true });
      return;
    }
    const destination = Math.max(
      0,
      Math.min(
        active.keys.length - 1,
        active.insertion > active.from
          ? active.insertion - 1
          : active.insertion,
      ),
    );
    if (destination !== active.from)
      current.current.onMove(active.from, destination);
    else current.current.announce("The item stayed in its original position.");
    requestAnimationFrame(() =>
      rows()
        [destination]?.querySelector<HTMLButtonElement>(".editor-drag-handle")
        ?.focus({ preventScroll: true }),
    );
  }

  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !session.current) return;
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    };
    document.addEventListener("keydown", cancel, true);
    return () => {
      document.removeEventListener("keydown", cancel, true);
      const active = session.current;
      session.current = null;
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      if (active?.handle.hasPointerCapture(active.pointerId))
        active.handle.releasePointerCapture(active.pointerId);
    };
  }, []);

  function down(event: ReactPointerEvent<HTMLButtonElement>, index: number) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      current.current.keys.length < 2 ||
      session.current
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    session.current = {
      pointerId: event.pointerId,
      from: index,
      keys: [...current.current.keys],
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
      insertion: index,
      handle: event.currentTarget,
    };
  }

  function move(event: ReactPointerEvent<HTMLButtonElement>) {
    const active = session.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    active.x = event.clientX;
    active.y = event.clientY;
    if (
      !active.active &&
      Math.hypot(active.x - active.startX, active.y - active.startY) >= 4
    ) {
      active.active = true;
      current.current.announce(
        "Dragging " +
          current.current.labels[active.from] +
          ". Release to move, or press Escape to cancel.",
      );
    }
    queueFrame();
  }

  function up(event: ReactPointerEvent<HTMLButtonElement>) {
    const active = session.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    active.x = event.clientX;
    active.y = event.clientY;
    if (active.active) geometry(active);
    finish(true);
  }

  return {
    listId,
    listRef,
    drag,
    handleProps: (index: number) => ({
      onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) =>
        down(event, index),
      onPointerMove: move,
      onPointerUp: up,
      onPointerCancel: () => finish(false),
      onLostPointerCapture: () => {
        if (session.current) finish(false);
      },
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        event.stopPropagation();
      },
    }),
  };
}
