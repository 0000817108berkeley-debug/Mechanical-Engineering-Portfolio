export const isPdfReference = (src: string) => /\.pdf(?:[?#]|$)/i.test(src);

/** Uploaded personal media stays visible even if an old sample checkbox remains set. */
export function shouldUseImagePlaceholder(
  src: string | undefined,
  sample = false,
) {
  return !src || (sample && !/(?:^|\/)assets\/uploads\//.test(src));
}
