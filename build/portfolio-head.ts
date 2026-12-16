import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Plugin } from "vite";
import type { PortfolioData } from "../src/types";
import { applyPortfolioDocumentHead } from "../src/page-metadata";

/** Build/HTML-serve metadata shares the hosted response's pure rendering helper. */
export function portfolioHead(): Plugin {
  let root = "";
  let base = "./";
  return {
    name: "portfolio-document-head",
    configResolved(config) {
      root = config.root;
      base = config.base;
    },
    async transformIndexHtml(html) {
      const data = JSON.parse(
        await readFile(path.join(root, "src/content/portfolio.json"), "utf8"),
      ) as PortfolioData;
      return applyPortfolioDocumentHead(html, data, base);
    },
  };
}
