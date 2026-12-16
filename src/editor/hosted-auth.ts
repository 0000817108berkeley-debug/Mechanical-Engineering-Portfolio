export interface HostedSession {
  authenticated: boolean;
  csrfToken?: string;
  hasPasskeys: boolean;
}

let pendingSessionRequest: Promise<void> = Promise.resolve();
const cookieRoutes = new Set([
  "login",
  "logout",
  "passkey/auth/options",
  "passkey/auth/verify",
]);

export function authRequest<T>(
  route: string,
  body?: unknown,
  csrfToken?: string,
): Promise<T> {
  const request = () => sendAuthRequest<T>(route, body, csrfToken);
  if (route !== "session" && !cookieRoutes.has(route)) return request();
  // Set-Cookie is applied before fetch resolves. Keep reads and mutations in
  // order across panel remounts so an old logout cannot erase a new sign-in.
  // Web Locks extend that ordering to other tabs on this origin when supported.
  const result = pendingSessionRequest.then(async () => {
    if (typeof navigator !== "undefined" && navigator.locks)
      return await navigator.locks.request(
        "portfolio-owner-session",
        { mode: route === "session" ? "shared" : "exclusive" },
        request,
      );
    return await request();
  });
  pendingSessionRequest = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function sendAuthRequest<T>(
  route: string,
  body?: unknown,
  csrfToken?: string,
): Promise<T> {
  const response = await fetch(`/api/auth/${route}`, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new Error("Unable to connect. Please try again.");
  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || Array.isArray(result))
    throw new Error(
      "The sign-in service returned an invalid response. Please try again.",
    );
  const value = result as Record<string, unknown>;
  if (!response.ok)
    throw new Error(
      typeof value.error === "string"
        ? value.error
        : "The request could not be completed. Please try again.",
    );
  if (
    [
      "session",
      "login",
      "passkey/auth/verify",
      "passkey/register/verify",
    ].includes(route) &&
    (typeof value.authenticated !== "boolean" ||
      typeof value.hasPasskeys !== "boolean" ||
      (value.authenticated &&
        (typeof value.csrfToken !== "string" || !value.csrfToken)))
  )
    throw new Error(
      "The sign-in session could not be confirmed. Please try again.",
    );
  return result as T;
}

export function authError(reason: unknown) {
  if (
    reason instanceof Error &&
    ["NotAllowedError", "AbortError"].includes(reason.name)
  )
    return "The passkey request was cancelled or could not be completed. You can try again.";
  return reason instanceof Error
    ? reason.message
    : "The request could not be completed. Please try again.";
}
