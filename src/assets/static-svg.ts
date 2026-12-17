import { SaxesParser } from "saxes";

const elements = new Set(
  (
    "svg g defs title desc path rect circle ellipse line polyline polygon text tspan textPath " +
    "linearGradient radialGradient stop clipPath mask pattern symbol use marker style"
  ).split(" "),
);
const namespace = "http://www.w3.org/2000/svg";

function reject(): never {
  throw new Error(
    "Unsupported file. Export a static UTF-8 SVG with outlined artwork, no scripts, embedded images, or external links (2 MB maximum).",
  );
}

// Check decoded XML values. Only local paint servers, masks and symbol references
// are allowed. Reject CSS escapes and comments rather than interpreting CSS.
function checkStyle(value: string) {
  if (
    /[\\@]|\/\*|(?:https?|data|javascript):|url\s*\(/i.test(
      value.replace(/url\(\s*(['"]?)#[\w:.-]+\1\s*\)/gi, ""),
    )
  )
    reject();
}

export function validateStaticSvg(bytes: Uint8Array) {
  if (bytes.length > 2 * 1024 * 1024) reject();
  try {
    const parser = new SaxesParser({ xmlns: true });
    let depth = 0;
    let style: string | undefined;
    parser.on("doctype", reject);
    parser.on("processinginstruction", reject);
    parser.on("xmldecl", ({ encoding, version }) => {
      if (version !== "1.0" || (encoding && !/^utf-8$/i.test(encoding)))
        reject();
    });
    parser.on("opentag", (tag) => {
      if (
        style !== undefined ||
        ++depth > 100 ||
        tag.uri !== namespace ||
        !elements.has(tag.name) ||
        (depth === 1 && tag.name !== "svg")
      )
        reject();
      if (tag.name === "style") style = "";
      for (const attr of Object.values(tag.attributes)) {
        if (attr.prefix === "xmlns" || attr.name === "xmlns") continue;
        if (
          /^on/i.test(attr.local) ||
          attr.name === "xml:base" ||
          attr.local === "src"
        )
          reject();
        if (
          attr.local.toLowerCase() === "href" &&
          !/^#[\w:.-]+$/.test(attr.value)
        )
          reject();
        checkStyle(attr.value);
      }
    });
    const collect = (text: string) => {
      if (style !== undefined) style += text;
    };
    parser.on("text", collect);
    parser.on("cdata", collect);
    parser.on("closetag", () => {
      depth--;
      if (style !== undefined) checkStyle(style);
      style = undefined;
    });
    parser
      .write(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
      .close();
  } catch {
    reject();
  }
}
