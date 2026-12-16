import { useLayoutEffect, useRef, useState } from "react";
import "../styles/navigation.css";

/** Preserve the desktop row when it fits; use the existing menu for longer labels. */
export function useNavigationFit(content: unknown) {
  const headerRef = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(false);

  useLayoutEffect(() => {
    const header = headerRef.current;
    const inner = header?.querySelector<HTMLElement>(".header-inner");
    const navigation = header?.querySelector<HTMLElement>(".navigation");
    const wordmark = header?.querySelector<HTMLElement>(".wordmark");
    if (!header || !inner || !navigation || !wordmark) return;
    let active = true;
    const measure = () => {
      if (!active) return;
      const height = header.getBoundingClientRect().height;
      // Very large custom names remain readable in document flow instead of
      // occupying the entire viewport as a sticky header.
      const tall = height > window.innerHeight * 0.4;
      header.toggleAttribute("data-tall-header", tall);
      document.documentElement.style.setProperty(
        "--sticky-header-height",
        `${tall ? 0 : height}px`,
      );
      if (window.matchMedia("(max-width: 850px)").matches) {
        setCompact(false);
        return;
      }
      // An inert, offscreen copy measures the horizontal layout even while the
      // real navigation is closed or displayed as a vertical menu.
      const probe = navigation.cloneNode(true) as HTMLElement;
      probe.removeAttribute("id");
      probe.className = "navigation navigation-measure";
      probe.setAttribute("aria-hidden", "true");
      probe.inert = true;
      inner.append(probe);
      const navigationWidth = probe.getBoundingClientRect().width;
      probe.remove();
      const nameProbe = wordmark.cloneNode(true) as HTMLElement;
      nameProbe.classList.add("wordmark-measure");
      nameProbe.removeAttribute("id");
      nameProbe.setAttribute("aria-hidden", "true");
      nameProbe.inert = true;
      inner.append(nameProbe);
      const nameWidth = nameProbe.getBoundingClientRect().width;
      nameProbe.remove();
      const style = getComputedStyle(inner);
      const available =
        inner.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      const required =
        navigationWidth + nameWidth + parseFloat(style.columnGap);
      setCompact(required > available + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(inner);
    window.addEventListener("resize", measure);
    document.fonts.addEventListener("loadingdone", measure);
    void document.fonts.ready.then(measure);
    return () => {
      active = false;
      observer.disconnect();
      header.removeAttribute("data-tall-header");
      document.documentElement.style.removeProperty("--sticky-header-height");
      window.removeEventListener("resize", measure);
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [content]);

  return { headerRef, compact };
}
