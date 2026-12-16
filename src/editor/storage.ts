import type { PortfolioData } from "../types";
import { validatePortfolio } from "./schema";
import { blobAsBase64 } from "./base64";
import { FILE_LIMIT } from "../assets/validation";

export interface PortfolioArchive {
  format: "kevin-yi-portfolio";
  version: 1;
  data: PortfolioData;
  assets: Record<string, string>;
}

/** Shared persistence boundary for local files and the authenticated hosted editor. */
export interface PortfolioStorage {
  readonly kind?: "local" | "hosted";
  open(): Promise<PortfolioData>;
  save(data: PortfolioData): Promise<void>;
  upload(file: File): Promise<string>;
  exportData(data: PortfolioData): Promise<PortfolioArchive>;
  importData(value: unknown): Promise<PortfolioData>;
}

/** Development-only implementation. Session tokens never enter exported portfolio data. */
export class LocalPortfolioStorage implements PortfolioStorage {
  readonly kind = "local" as const;
  private token = "";

  private async request(
    route: string,
    payload?: unknown,
    method = "POST",
  ): Promise<Record<string, unknown>> {
    const response = await fetch(`/__portfolio/${route}`, {
      method,
      cache: "no-store",
      headers:
        payload === undefined
          ? undefined
          : {
              "Content-Type": "application/json",
              "X-Portfolio-Token": this.token,
            },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    if (!response.headers.get("content-type")?.includes("application/json"))
      throw new Error(
        "Local editing requires the Vite development server. Start it with npm run dev.",
      );
    const result = (await response.json()) as Record<string, unknown>;
    if (!response.ok)
      throw new Error(
        typeof result.error === "string"
          ? result.error
          : "The content request could not be completed.",
      );
    return result;
  }

  async open() {
    const result = await this.request("session", undefined, "GET");
    if (typeof result.token !== "string")
      throw new Error("The local editing session could not be opened.");
    validatePortfolio(result.data);
    this.token = result.token;
    return result.data;
  }

  async save(data: PortfolioData) {
    validatePortfolio(data);
    await this.request("save", { data }, "PUT");
  }

  async upload(file: File) {
    if (!file.size || file.size > FILE_LIMIT)
      throw new Error("Choose a nonempty file no larger than 20 MB.");
    const result = await this.request("upload", {
      name: file.name,
      data: await blobAsBase64(file),
    });
    if (typeof result.src !== "string")
      throw new Error("The server did not return an uploaded file reference.");
    return result.src;
  }

  async exportData(data: PortfolioData) {
    validatePortfolio(data);
    const result = await this.request("export", { data });
    if (
      result.format !== "kevin-yi-portfolio" ||
      result.version !== 1 ||
      !result.assets ||
      typeof result.assets !== "object"
    )
      throw new Error("The server returned an invalid portfolio archive.");
    validatePortfolio(result.data);
    return result as unknown as PortfolioArchive;
  }

  async importData(value: unknown) {
    if (value && typeof value === "object" && "schemaVersion" in value) {
      validatePortfolio(value);
      return structuredClone(value);
    }
    const result = await this.request("import", value);
    validatePortfolio(result.data);
    return result.data;
  }
}
