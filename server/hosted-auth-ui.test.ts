import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { within } from "./local-editor";
import { hostedFixture } from "./hosted-test-fixture";
import { authRequest } from "../src/editor/hosted-auth";

test(
  "hosted sign-in handles errors, virtual passkey enrollment/sign-in, CSRF and sign-out",
  { timeout: 90_000 },
  async () => {
    const repository = process.cwd(),
      parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const fixture = await fs.mkdtemp(path.join(parent, "hosted-auth-ui-"));
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ViteDevServer | undefined;
    try {
      await fs.cp(path.join(repository, "src"), path.join(fixture, "src"), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(fixture, "index.html"),
        '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><div id="root"></div><script type="module" src="/src/auth-ui.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(fixture, "src/auth-ui.tsx"),
        `import{useState}from'react';import{createRoot}from'react-dom/client';import HostedLogin from './editor/HostedLogin';import OwnerSecurity from './editor/OwnerSecurity';import type{HostedSession}from'./editor/hosted-auth';import{Modal}from'./components/Modal';import'./styles/theme.css';import'./styles/main.css';function App(){const[session,setSession]=useState<HostedSession>();return <Modal title="Owner access" onClose={()=>{}}>{session?.authenticated?<OwnerSecurity session={session} onSessionChange={setSession} onSignedOut={()=>setSession(undefined)}/>:<HostedLogin onAuthenticated={setSession}/>}</Modal>};createRoot(document.getElementById('root')!).render(<App/>);`,
      );
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules/.vite"),
        plugins: [react()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5192,
          strictPort: true,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
      const context = await browser.newContext({
        viewport: { width: 1100, height: 900 },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      const client = await context.newCDPSession(page);
      await client.send("WebAuthn.enable");
      await client.send("WebAuthn.addVirtualAuthenticator", {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      });
      let signedIn = false,
        hasPasskeys = false,
        credentialId = "";
      const calls: {
        route: string;
        body: Record<string, unknown>;
        token?: string;
      }[] = [];
      const session = () => ({
        authenticated: signedIn,
        hasPasskeys,
        ...(signedIn ? { csrfToken: "fixture-token" } : {}),
      });
      await page.route("**/api/auth/**", async (route) => {
        const request = route.request(),
          endpoint = new URL(request.url()).pathname.replace("/api/auth/", "");
        const body =
          request.method() === "POST"
            ? (request.postDataJSON() as Record<string, unknown>)
            : {};
        calls.push({
          route: endpoint,
          body,
          token: request.headers()["x-csrf-token"],
        });
        let result: unknown = session(),
          status = 200;
        if (endpoint === "login") {
          if (body.password === "fixture-wrong") {
            status = 401;
            result = { error: "Username or password was not accepted." };
          } else if (body.password === "fixture-null") {
            result = null;
          } else if (body.password === "fixture-incomplete") {
            result = { authenticated: true, hasPasskeys: false };
          } else {
            signedIn = true;
            result = session();
          }
        } else if (endpoint === "passkey/register/options")
          result = {
            id: "registration-challenge",
            options: {
              challenge: "dGVzdC1jaGFsbGVuZ2U",
              rp: { id: "localhost", name: "Portfolio fixture" },
              user: {
                id: "b3duZXI",
                name: "fixture-owner",
                displayName: "Fixture owner",
              },
              pubKeyCredParams: [{ type: "public-key", alg: -7 }],
              authenticatorSelection: {
                residentKey: "required",
                userVerification: "preferred",
              },
              attestation: "none",
            },
          };
        else if (endpoint === "passkey/register/verify") {
          credentialId = (body.response as { id: string }).id;
          hasPasskeys = true;
          result = session();
        } else if (endpoint === "passkey/auth/options")
          result = {
            id: "authentication-challenge",
            options: {
              challenge: "dGVzdC1hdXRoLWNoYWxsZW5nZQ",
              rpId: "localhost",
              allowCredentials: [{ id: credentialId, type: "public-key" }],
              userVerification: "preferred",
            },
          };
        else if (endpoint === "passkey/auth/verify") {
          signedIn = true;
          result = session();
        } else if (endpoint === "logout") {
          signedIn = false;
          result = session();
        }
        await route.fulfill({
          status,
          contentType: "application/json",
          body: JSON.stringify(result),
        });
      });
      await page.goto("http://localhost:5192/");
      await expect(
        page.getByRole("button", { name: "Sign in with passkey", exact: true }),
      ).toBeDisabled();
      await page.getByLabel("Username", { exact: true }).fill("fixture-owner");
      await page.getByLabel("Password", { exact: true }).fill("fixture-wrong");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.getByRole("alert")).toContainText("was not accepted");
      await expect(page.getByLabel("Password", { exact: true })).toHaveValue(
        "",
      );
      for (const [password, message] of [
        ["fixture-null", "invalid response"],
        ["fixture-incomplete", "could not be confirmed"],
      ]) {
        await page.getByLabel("Password", { exact: true }).fill(password);
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        await expect(page.getByRole("alert")).toContainText(message);
        await expect(page.getByLabel("Password", { exact: true })).toHaveValue(
          "",
        );
        await expect(
          page.getByRole("button", { name: "Sign out", exact: true }),
        ).toHaveCount(0);
      }
      await page.getByLabel("Password", { exact: true }).fill("fixture-valid");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page
        .getByRole("button", { name: "Add passkey", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText("Passkey added");
      assert.ok(credentialId);
      for (const endpoint of [
        "passkey/register/options",
        "passkey/register/verify",
      ])
        assert.equal(
          calls.find((call) => call.route === endpoint)?.token,
          "fixture-token",
        );
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
      assert.equal(
        calls.find((call) => call.route === "logout")?.token,
        "fixture-token",
      );
      await page
        .getByRole("button", { name: "Sign in with passkey", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "Add passkey", exact: true }),
      ).toBeVisible();
      assert.equal(
        calls.find((call) => call.route === "passkey/auth/verify")?.body.id,
        "authentication-challenge",
      );
      assert.equal(
        calls.find((call) => call.route === "passkey/auth/verify")?.token,
        undefined,
      );
      assert.equal(
        await page.evaluate(() => localStorage.length),
        0,
        "Credentials must not be persisted in browser storage.",
      );
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(parent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("hosted-auth-ui-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);

test(
  "closed auth panels acknowledge logout and recover password/passkey sessions without cookie races",
  { timeout: 90_000 },
  async () => {
    const repository = process.cwd(),
      parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(parent, "hosted-auth-lifecycle-"),
    );
    const backend = await hostedFixture();
    backend.env.SITE_ORIGIN = "http://localhost:5192";
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ViteDevServer | undefined;
    const pending: Array<() => void> = [];
    try {
      await fs.cp(path.join(repository, "src"), path.join(fixture, "src"), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(fixture, "index.html"),
        '<!doctype html><html lang="en"><body><div id="root"></div><script type="module" src="/src/auth-lifecycle.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(fixture, "src/auth-lifecycle.tsx"),
        `
import{useRef,useState}from'react';import{createRoot}from'react-dom/client';
import HostedLogin from'./editor/HostedLogin';import OwnerSecurity from'./editor/OwnerSecurity';
import type{HostedSession}from'./editor/hosted-auth';import{Modal}from'./components/Modal';
import'./styles/theme.css';import'./styles/main.css';
function App(){const[session,setSession]=useState<HostedSession>({authenticated:false,hasPasskeys:false});const[panel,setPanel]=useState<'login'|'security'|null>('login');const[acks,setAcks]=useState(0);const[signins,setSignins]=useState(0);const current=useRef(session);current.current=session;const prior=useRef<HostedSession>();
function signedOut(expected:HostedSession){setAcks(value=>value+1);prior.current=expected;if(current.current.csrfToken!==expected.csrfToken)return;setSession({authenticated:false,hasPasskeys:true});setPanel(null)}
return <><p data-testid="session">{session.authenticated?session.csrfToken:'signed out'}</p><p data-testid="logout-acks">{acks}</p><p data-testid="signin-acks">{signins}</p><button onClick={()=>setPanel('login')}>Open sign-in</button><button onClick={()=>setPanel('security')}>Open security</button><button onClick={()=>prior.current&&signedOut(prior.current)}>Replay old acknowledgment</button>{panel&&<Modal title="Owner access" onClose={()=>setPanel(null)}>{panel==='login'?<HostedLogin onAuthenticated={next=>{setSession(next);setSignins(value=>value+1);setPanel(null)}}/>:<OwnerSecurity session={session} onSessionChange={setSession} onSignedOut={signedOut}/>}</Modal>}</>};createRoot(document.getElementById('root')!).render(<App/>);`,
      );
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules/.vite"),
        plugins: [react()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5192,
          strictPort: true,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
      const context = await browser.newContext({ reducedMotion: "reduce" });
      const page = await context.newPage();
      const client = await context.newCDPSession(page);
      await client.send("WebAuthn.enable");
      await client.send("WebAuthn.addVirtualAuthenticator", {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      });
      let delayRoute = "",
        release: (() => void) | undefined;
      const calls: string[] = [];
      await context.route("**/api/auth/**", async (route) => {
        const request = route.request(),
          endpoint = new URL(request.url()).pathname;
        calls.push(endpoint);
        const payload = request.postDataBuffer();
        const response = await backend.request(endpoint, {
          method: request.method(),
          headers: await request.allHeaders(),
          body: payload ? new Uint8Array(payload) : undefined,
        });
        if (endpoint === delayRoute) {
          delayRoute = "";
          await new Promise<void>((resolve) => {
            release = resolve;
            pending.push(resolve);
          });
        }
        await route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: Buffer.from(await response.arrayBuffer()),
        });
      });
      const signIn = async () => {
        await page
          .getByLabel("Username", { exact: true })
          .fill("fixture-owner");
        await page
          .getByLabel("Password", { exact: true })
          .fill(backend.password);
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
      };
      const closePending = async (endpoint: string) => {
        await expect.poll(() => !!release).toBe(true);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        const complete = page.waitForResponse(
          (response) => new URL(response.url()).pathname === endpoint,
        );
        release!();
        release = undefined;
        await complete;
      };
      await page.goto("http://localhost:5192/");
      await signIn();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page
        .getByRole("button", { name: "Open security", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Add passkey", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText("Passkey added");

      // A successful logout still informs the parent after Escape unmounts the panel.
      delayRoute = "/api/auth/logout";
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await closePending("/api/auth/logout");
      await expect(page.getByTestId("session")).toHaveText("signed out");
      await expect(page.getByTestId("logout-acks")).toHaveText("1");

      // A closed password panel stays closed, but reopening adopts the real cookie session.
      await page
        .getByRole("button", { name: "Open sign-in", exact: true })
        .click();
      delayRoute = "/api/auth/login";
      await signIn();
      await closePending("/api/auth/login");
      await expect(page.getByTestId("session")).toHaveText("signed out");
      await expect(page.getByTestId("signin-acks")).toHaveText("1");
      await page
        .getByRole("button", { name: "Open sign-in", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByTestId("signin-acks")).toHaveText("2");

      // Delay actual Set-Cookie from logout, then request a new login. Session reads
      // and the new login must wait, preserving the newer cookie in the real backend.
      await page
        .getByRole("button", { name: "Open security", exact: true })
        .click();
      delayRoute = "/api/auth/logout";
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect.poll(() => !!release).toBe(true);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const beforeQueued = calls.length;
      await page
        .getByRole("button", { name: "Open sign-in", exact: true })
        .click();
      await signIn();
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      assert.equal(
        calls.length,
        beforeQueued,
        "Session reads and cookie mutations must wait for the preceding logout response.",
      );
      // The old sign-out acknowledgment closes the new panel. Reopening below
      // recovers the queued login from its real server session.
      release!();
      release = undefined;
      await expect(page.getByTestId("logout-acks")).toHaveText("2");
      await expect
        .poll(() => calls.filter((value) => value === "/api/auth/login").length)
        .toBe(3);
      await page
        .getByRole("button", { name: "Open sign-in", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const token = await page.getByTestId("session").textContent();
      assert.notEqual(token, "signed out");
      const actual = await page.evaluate(async () =>
        (await fetch("/api/auth/session")).json(),
      );
      assert.equal(actual.authenticated, true);
      assert.equal(actual.csrfToken, token);
      await page
        .getByRole("button", { name: "Replay old acknowledgment", exact: true })
        .click();
      await expect(page.getByTestId("session")).toHaveText(token!);

      // Closed passkey verification also remains recoverable from the server session.
      await page
        .getByRole("button", { name: "Open security", exact: true })
        .click();
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(page.getByTestId("session")).toHaveText("signed out");
      await page
        .getByRole("button", { name: "Open sign-in", exact: true })
        .click();
      delayRoute = "/api/auth/passkey/auth/verify";
      await page
        .getByRole("button", { name: "Sign in with passkey", exact: true })
        .click();
      await closePending("/api/auth/passkey/auth/verify");
      await expect(page.getByTestId("session")).toHaveText("signed out");
      await page
        .getByRole("button", { name: "Open sign-in", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByTestId("session")).not.toHaveText("signed out");

      // The same cookie ordering holds across tabs when Web Locks are available.
      assert.equal(await page.evaluate(() => !!navigator.locks), true);
      await page
        .getByRole("button", { name: "Open security", exact: true })
        .click();
      delayRoute = "/api/auth/logout";
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect.poll(() => !!release).toBe(true);
      const beforeSecondTab = calls.length;
      const secondPage = await context.newPage();
      await secondPage.goto("http://localhost:5192/");
      await secondPage
        .getByLabel("Username", { exact: true })
        .fill("fixture-owner");
      await secondPage
        .getByLabel("Password", { exact: true })
        .fill(backend.password);
      await secondPage
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
      await secondPage.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      assert.equal(
        calls.length,
        beforeSecondTab,
        "A second tab must wait for the older Set-Cookie response too.",
      );
      release!();
      release = undefined;
      await expect(secondPage.getByRole("dialog")).toHaveCount(0);
      await expect(secondPage.getByTestId("session")).not.toHaveText(
        "signed out",
      );
      const secondToken = await secondPage.getByTestId("session").textContent();
      const sharedSession = await secondPage.evaluate(async () =>
        (await fetch("/api/auth/session")).json(),
      );
      assert.equal(sharedSession.csrfToken, secondToken);
    } finally {
      for (const resolve of pending) resolve();
      await browser.close();
      await server?.close();
      backend.close();
      assert.ok(
        within(path.resolve(parent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("hosted-auth-lifecycle-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);

test("auth request fallback preserves ordering and recovers after a failed mutation", async (t) => {
  const calls: string[] = [];
  let release: (() => void) | undefined,
    fail = false;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    calls.push(input);
    if (input.endsWith("/logout"))
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    return new Response(
      JSON.stringify(
        fail && input.endsWith("/logout")
          ? { error: "Sign-out failed." }
          : {
              authenticated: !input.endsWith("/logout"),
              hasPasskeys: false,
              ...(!input.endsWith("/logout")
                ? { csrfToken: "fixture-token" }
                : {}),
            },
      ),
      {
        status: fail && input.endsWith("/logout") ? 500 : 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  });
  const first = authRequest("logout", {}, "fixture-token");
  const read = authRequest("session");
  const login = authRequest("login", {
    username: "fixture",
    password: "fixture",
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(calls, ["/api/auth/logout"]);
  release!();
  await Promise.all([first, read, login]);
  assert.deepEqual(calls, [
    "/api/auth/logout",
    "/api/auth/session",
    "/api/auth/login",
  ]);
  fail = true;
  const rejected = assert.rejects(
    authRequest("logout", {}, "fixture-token"),
    /Sign-out failed/,
  );
  const next = authRequest("login", {
    username: "fixture",
    password: "fixture",
  });
  await Promise.resolve();
  await Promise.resolve();
  release!();
  await rejected;
  assert.deepEqual(await next, {
    authenticated: true,
    hasPasskeys: false,
    csrfToken: "fixture-token",
  });
});
