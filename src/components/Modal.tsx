import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

let openDialogs = 0;
let originalOverflow = '';
let originalPadding = '';

/** Native dialogs provide a focus trap, inert background, and nested focus restoration. */
export function Modal({ title, children, onClose, size = 'large', className = '', tools }: {
  title: string; children: ReactNode; onClose: () => void; size?: 'small' | 'medium' | 'large' | 'full'; className?: string; tools?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const close = () => {
    if (closing) return;
    setClosing(true);
    timer.current = setTimeout(onClose, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160);
  };
  useEffect(() => {
    const dialog = ref.current!;
    const origin = document.activeElement as HTMLElement | null;
    if (openDialogs++ === 0) {
      originalOverflow = document.body.style.overflow;
      originalPadding = document.body.style.paddingRight;
      document.body.style.paddingRight = `${window.innerWidth - document.documentElement.clientWidth}px`;
      document.body.style.overflow = 'hidden';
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
  return <dialog ref={ref} aria-labelledby={titleId} className={`modal modal--${size} ${className} ${closing ? 'is-closing' : ''}`}
    onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === event.currentTarget) { const r = event.currentTarget.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close(); } }}>
    <header className="modal__header"><div><span className="eyebrow">KEVIN YI / PORTFOLIO</span><h2 id={titleId}>{title}</h2></div><div className="modal__tools">{tools}<button className="icon-button" onClick={close} aria-label="Close dialog"><X size={20}/></button></div></header>
    <div className="modal__body">{children}</div>
  </dialog>;
}
