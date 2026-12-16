/** A runtime-only link from a derived preview to its original editable fields. */
export interface TextOrigin {
  path: string;
  fields?: Readonly<Record<string, string>>;
}

// Symbol.for keeps a held lightbox photo's origin readable across module HMR.
const originKey = Symbol.for("portfolio.derivedTextOrigin");

export function withTextOrigin<T extends object>(
  value: T,
  origin?: TextOrigin,
): T {
  if (origin) Object.defineProperty(value, originKey, { value: origin });
  return value;
}

export function textOrigin(value: object): TextOrigin | undefined {
  return (value as Record<symbol, TextOrigin | undefined>)[originKey];
}
