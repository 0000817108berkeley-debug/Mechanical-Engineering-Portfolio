import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { asset } from "../lib";
import { shouldUseImagePlaceholder } from "../media";

/** Keep a missing/replaced image from becoming a broken icon in the public layout. */
export function MediaImage({
  src,
  alt,
  onError,
  placeholder = false,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & { placeholder?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  // A newly uploaded personal asset should never inherit an old sample cover.
  const empty = failed || shouldUseImagePlaceholder(src, placeholder);
  return (
    <img
      decoding="async"
      {...props}
      src={empty ? asset("assets/system/image-unavailable.svg") : src}
      data-empty-image={empty ? "true" : undefined}
      alt={empty ? `Image placeholder${alt ? `: ${alt}` : ""}` : alt}
      onError={(event) => {
        setFailed(true);
        onError?.(event);
      }}
    />
  );
}

export function EmptyImage({ className }: { className?: string }) {
  return <MediaImage className={className} alt="Empty image" src="" />;
}
