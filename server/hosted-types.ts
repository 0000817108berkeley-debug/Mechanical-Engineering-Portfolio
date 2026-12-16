export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(column?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}
export interface HostedEnv {
  DB: {
    prepare(query: string): Statement;
    batch(statements: Statement[]): Promise<unknown[]>;
  };
  BUCKET: {
    put(
      key: string,
      body: ArrayBuffer,
      options: { httpMetadata: { contentType: string; cacheControl?: string } },
    ): Promise<unknown>;
    get(
      key: string,
      options?: { range?: { offset: number; length: number } },
    ): Promise<{
      body: ReadableStream<Uint8Array>;
      size: number;
      httpEtag: string;
      range?: { offset: number; length: number };
      httpMetadata?: { contentType?: string };
    } | null>;
    head(key: string): Promise<{ size: number; httpEtag?: string } | null>;
    delete(key: string): Promise<void>;
  };
  ASSETS: { fetch(request: Request): Promise<Response> };
  OWNER_USERNAME: string;
  OWNER_PASSWORD_HASH: string;
  SITE_ORIGIN: string;
  /** Optional anonymous read origin; never grants owner access or credentials. */
  PUBLIC_SITE_ORIGIN?: string;
  /** Comma-separated exact HTTP localhost/127.0.0.1 origins for anonymous reads. */
  PUBLIC_PREVIEW_ORIGINS?: string;
}

export interface OwnerSession {
  token_hash: string;
  csrf_token: string;
  expires: number;
  authenticated_at: number;
}
