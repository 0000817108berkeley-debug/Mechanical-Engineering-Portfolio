import { compare } from "bcryptjs";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  type AuthenticatorTransport,
} from "@simplewebauthn/server";
import type { HostedEnv, OwnerSession } from "./hosted-types";

const SESSION_COOKIE = "__Host-portfolio-owner";
const CHALLENGE_COOKIE = "__Host-portfolio-challenge";
const SESSION_LIFETIME = 8 * 60 * 60;
const encoder = new TextEncoder();
export const now = () => Math.floor(Date.now() / 1000);
export const randomToken = () =>
  toBase64(crypto.getRandomValues(new Uint8Array(32)));
export function toBase64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function fromBase64(value: string) {
  return Uint8Array.from(
    atob(value.replaceAll("-", "+").replaceAll("_", "/")),
    (char) => char.charCodeAt(0),
  );
}
export async function digest(value: string) {
  return toBase64(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(value)),
    ),
  );
}
export function json(value: unknown, status = 200, extra: HeadersInit = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  new Headers(extra).forEach((value, name) => headers.set(name, value));
  return new Response(JSON.stringify(value), {
    status,
    headers,
  });
}
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function cookie(request: Request, name: string) {
  const matches = (request.headers.get("Cookie") ?? "")
    .split(";")
    .map((item) => item.trim())
    .filter((item) => item.startsWith(`${name}=`));
  return matches.length === 1 ? matches[0].slice(name.length + 1) : "";
}
function setCookie(name: string, value: string, age: number) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
}
export function checkOrigin(request: Request, env: HostedEnv) {
  if (
    !env.SITE_ORIGIN ||
    new URL(request.url).origin !== env.SITE_ORIGIN ||
    request.headers.get("Origin") !== env.SITE_ORIGIN ||
    request.headers.get("Sec-Fetch-Site") === "cross-site"
  )
    throw new HttpError(
      403,
      "This action must come from your portfolio website.",
    );
}
export async function readBody(
  request: Request,
  limit = 32 * 1024,
): Promise<Record<string, unknown>> {
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    throw new HttpError(415, "Use a JSON request.");
  const bytes = await readBytes(request, limit);
  try {
    const body = JSON.parse(new TextDecoder().decode(bytes));
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new Error();
    return body;
  } catch {
    throw new HttpError(400, "The request contains invalid JSON.");
  }
}
export async function readBytes(request: Request, limit: number) {
  if (Number(request.headers.get("Content-Length") ?? 0) > limit)
    throw new HttpError(413, "This file or request is too large.");
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw new HttpError(413, "This file or request is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
export async function session(request: Request, env: HostedEnv) {
  const token = cookie(request, SESSION_COOKIE);
  if (!/^[\w-]{43}$/.test(token)) return null;
  return env.DB.prepare(
    "SELECT token_hash, csrf_token, expires, authenticated_at FROM owner_sessions WHERE token_hash = ? AND expires > ?",
  )
    .bind(await digest(token), now())
    .first<OwnerSession>();
}
export async function requireOwner(
  request: Request,
  env: HostedEnv,
  mutate = true,
) {
  const owner = await session(request, env);
  if (!owner) throw new HttpError(401, "Sign in to edit your portfolio.");
  if (mutate) {
    checkOrigin(request, env);
    if (request.headers.get("X-CSRF-Token") !== owner.csrf_token)
      throw new HttpError(403, "Your editing session needs to be refreshed.");
  }
  return owner;
}
async function hasPasskeys(env: HostedEnv) {
  return !!(await env.DB.prepare(
    "SELECT id FROM owner_passkeys LIMIT 1",
  ).first());
}
async function sessionResponse(
  env: HostedEnv,
  owner: OwnerSession | null,
  headers: HeadersInit = {},
) {
  return json(
    {
      authenticated: !!owner,
      csrfToken: owner?.csrf_token,
      hasPasskeys: await hasPasskeys(env),
    },
    200,
    headers,
  );
}
async function startSession(env: HostedEnv) {
  const token = randomToken();
  const owner: OwnerSession = {
    token_hash: await digest(token),
    csrf_token: randomToken(),
    expires: now() + SESSION_LIFETIME,
    authenticated_at: now(),
  };
  await env.DB.batch([
    env.DB.prepare("DELETE FROM owner_sessions WHERE expires <= ?").bind(now()),
    env.DB.prepare(
      "INSERT INTO owner_sessions(token_hash,csrf_token,expires,authenticated_at) VALUES(?,?,?,?)",
    ).bind(
      owner.token_hash,
      owner.csrf_token,
      owner.expires,
      owner.authenticated_at,
    ),
  ]);
  return sessionResponse(env, owner, {
    "Set-Cookie": setCookie(SESSION_COOKIE, token, SESSION_LIFETIME),
  });
}
async function limitAttempts(
  request: Request,
  env: HostedEnv,
  operation: string,
  maximum: number,
) {
  const key = `${operation}:${await digest(request.headers.get("CF-Connecting-IP") ?? "local")}`;
  const timestamp = now();
  // Bound maintenance work per request. The expiry index avoids scanning live
  // counters, and the predicate never removes a current throttling window.
  await env.DB.prepare(
    "DELETE FROM auth_rate WHERE key IN (SELECT key FROM auth_rate WHERE expires<=? ORDER BY expires LIMIT 100)",
  )
    .bind(timestamp)
    .run();
  const row = await env.DB.prepare(
    "INSERT INTO auth_rate(key,attempts,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END, expires=CASE WHEN expires<=? THEN ? ELSE expires END RETURNING attempts",
  )
    .bind(key, timestamp + 900, timestamp, timestamp, timestamp + 900)
    .first<{ attempts: number }>();
  if (!row || row.attempts > maximum)
    throw new HttpError(
      429,
      "Too many sign-in attempts. Try again in 15 minutes.",
    );
}
async function createChallenge(
  env: HostedEnv,
  challenge: string,
  kind: string,
  binding: string,
) {
  const id = randomToken();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_challenges WHERE expires <= ?").bind(
      now(),
    ),
    env.DB.prepare(
      "INSERT INTO auth_challenges(id,challenge,kind,binding_hash,expires) VALUES(?,?,?,?,?)",
    ).bind(id, challenge, kind, await digest(binding), now() + 300),
  ]);
  return id;
}
async function consumeChallenge(
  env: HostedEnv,
  id: unknown,
  kind: string,
  binding: string,
) {
  if (typeof id !== "string" || !binding)
    throw new HttpError(400, "Start the passkey request again.");
  const row = await env.DB.prepare(
    "DELETE FROM auth_challenges WHERE id=? AND kind=? AND binding_hash=? AND expires>? RETURNING challenge",
  )
    .bind(id, kind, await digest(binding), now())
    .first<{ challenge: string }>();
  if (!row)
    throw new HttpError(400, "The passkey request expired. Please try again.");
  return row.challenge;
}
type PasskeyRow = {
  id: string;
  public_key: string;
  counter: number;
  transports: string;
};

export async function handleAuth(
  request: Request,
  env: HostedEnv,
  route: string,
): Promise<Response> {
  if (route === "session" && request.method === "GET")
    return sessionResponse(env, await session(request, env));
  if (request.method !== "POST")
    throw new HttpError(405, "Method not allowed.");
  checkOrigin(request, env);
  const rpID = new URL(env.SITE_ORIGIN).hostname;
  if (route === "login") {
    if (!env.OWNER_USERNAME || !env.OWNER_PASSWORD_HASH)
      throw new HttpError(503, "Owner sign-in is not configured.");
    await limitAttempts(request, env, "password", 8);
    const body = await readBody(request);
    if (
      typeof body.username !== "string" ||
      typeof body.password !== "string" ||
      body.username.length > 100 ||
      encoder.encode(body.password).length > 72
    )
      throw new HttpError(401, "The username or password is incorrect.");
    const valid = await compare(body.password, env.OWNER_PASSWORD_HASH);
    if (!valid || body.username !== env.OWNER_USERNAME)
      throw new HttpError(401, "The username or password is incorrect.");
    return startSession(env);
  }
  if (route === "logout") {
    const owner = await requireOwner(request, env);
    await env.DB.prepare("DELETE FROM owner_sessions WHERE token_hash=?")
      .bind(owner.token_hash)
      .run();
    return json({ authenticated: false }, 200, {
      "Set-Cookie": setCookie(SESSION_COOKIE, "", 0),
    });
  }
  if (route === "passkey/register/options") {
    const owner = await requireOwner(request, env);
    if (owner.authenticated_at < now() - 900)
      throw new HttpError(401, "Sign in again before adding a passkey.");
    const existing = await env.DB.prepare(
      "SELECT id,transports FROM owner_passkeys",
    ).all<PasskeyRow>();
    const options = await generateRegistrationOptions({
      rpName: "Kevin Yi Portfolio",
      rpID,
      userName: env.OWNER_USERNAME,
      userID: encoder.encode("portfolio-owner"),
      attestationType: "none",
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "required",
      },
      excludeCredentials: existing.results.map((key) => ({
        id: key.id,
        transports: JSON.parse(key.transports),
      })),
    });
    return json({
      id: await createChallenge(
        env,
        options.challenge,
        "register",
        owner.token_hash,
      ),
      options,
    });
  }
  if (route === "passkey/register/verify") {
    const owner = await requireOwner(request, env);
    if (owner.authenticated_at < now() - 900)
      throw new HttpError(401, "Sign in again before adding a passkey.");
    const body = await readBody(request);
    const challenge = await consumeChallenge(
      env,
      body.id,
      "register",
      owner.token_hash,
    );
    try {
      const result = await verifyRegistrationResponse({
        response: body.response as RegistrationResponseJSON,
        expectedChallenge: challenge,
        expectedOrigin: env.SITE_ORIGIN,
        expectedRPID: rpID,
        requireUserVerification: true,
      });
      if (!result.verified || !result.registrationInfo) throw new Error();
      const key = result.registrationInfo.credential;
      await env.DB.prepare(
        "INSERT INTO owner_passkeys(id,public_key,counter,transports,created_at) VALUES(?,?,?,?,?)",
      )
        .bind(
          key.id,
          toBase64(key.publicKey),
          key.counter,
          JSON.stringify(key.transports ?? []),
          now(),
        )
        .run();
      return json({
        verified: true,
        authenticated: true,
        csrfToken: owner.csrf_token,
        hasPasskeys: true,
      });
    } catch {
      throw new HttpError(
        400,
        "The passkey could not be verified. Try adding it again.",
      );
    }
  }
  if (route === "passkey/auth/options") {
    await limitAttempts(request, env, "passkey", 40);
    const keys = await env.DB.prepare(
      "SELECT id,transports FROM owner_passkeys",
    ).all<PasskeyRow>();
    if (!keys.results.length)
      throw new HttpError(
        400,
        "Sign in with your password first, then add a passkey.",
      );
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: "required",
      allowCredentials: keys.results.map((key) => ({
        id: key.id,
        transports: JSON.parse(key.transports),
      })),
    });
    const binding = randomToken();
    return json(
      {
        id: await createChallenge(
          env,
          options.challenge,
          "authenticate",
          binding,
        ),
        options,
      },
      200,
      { "Set-Cookie": setCookie(CHALLENGE_COOKIE, binding, 300) },
    );
  }
  if (route === "passkey/auth/verify") {
    const body = await readBody(request);
    const challenge = await consumeChallenge(
      env,
      body.id,
      "authenticate",
      cookie(request, CHALLENGE_COOKIE),
    );
    const response = body.response as AuthenticationResponseJSON;
    const key =
      typeof response?.id === "string"
        ? await env.DB.prepare(
            "SELECT id,public_key,counter,transports FROM owner_passkeys WHERE id=?",
          )
            .bind(response.id)
            .first<PasskeyRow>()
        : null;
    if (!key)
      throw new HttpError(
        401,
        "This passkey is not authorized to edit the portfolio.",
      );
    try {
      const result = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: env.SITE_ORIGIN,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: key.id,
          publicKey: fromBase64(key.public_key),
          counter: key.counter,
          transports: JSON.parse(key.transports) as AuthenticatorTransport[],
        },
      });
      if (!result.verified) throw new Error();
      const updated = await env.DB.prepare(
        "UPDATE owner_passkeys SET counter=? WHERE id=? AND counter=?",
      )
        .bind(result.authenticationInfo.newCounter, key.id, key.counter)
        .run();
      if (!updated.meta.changes)
        throw new Error("The passkey changed during verification.");
      return startSession(env);
    } catch {
      throw new HttpError(
        401,
        "The passkey could not be verified. Please try again.",
      );
    }
  }
  throw new HttpError(404, "Unknown sign-in action.");
}
