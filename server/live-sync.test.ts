import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { build, createServer, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import {
  chromium,
  expect,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { hostedFixture } from "./hosted-test-fixture";
import worker from "./hosted";
import { localEditorPlugin } from "./local-editor";
import type { PortfolioData } from "../src/types";
import type { HostedSnapshot } from "../src/editor/hosted-config";

test(
  "configured local and public viewers follow owner saves, recover polling, and leave editable drafts alone",
  { timeout: 180_000 },
  async () => {
    const repository = process.cwd();
    const parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const directory = await fs.mkdtemp(path.join(parent, "live-sync-"));
    const fixture = await hostedFixture();
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    const servers: ViteDevServer[] = [];
    const publicOrigin = "https://pages.test";
    const ownerOrigin = fixture.env.SITE_ORIGIN;
    fixture.env.PUBLIC_SITE_ORIGIN = publicOrigin;
    try {
      await fs.cp(path.join(repository, "src"), path.join(directory, "src"), {
        recursive: true,
      });
      await Promise.all(
        ["index.html", "package.json", "tsconfig.json"].map((file) =>
          fs.copyFile(path.join(repository, file), path.join(directory, file)),
        ),
      );
      const data = JSON.parse(
        await fs.readFile(
          path.join(directory, "src/content/portfolio.json"),
          "utf8",
        ),
      ) as PortfolioData;
      data.profile.name = "Initial shared snapshot";
      const unavailableText =
        "Fixture: keeping the last verified portfolio while updates reconnect.";
      data.copy = {
        portfolioRefreshUnavailable: unavailableText,
        refreshPortfolio: "Try saved updates again",
      };
      data.textStyles = [];
      data.textStyleVersion = 2;
      data.profile.resume.hidden = true;
      data.profile.photo.hidden = true;
      data.work = [];
      data.projects = [{
        id: "demo-project", title: "Original project", year: 2026,
        category: "Design", date: "Spring", cover: "", overview: "", blocks: [],
      }];
      data.semesters = [{
        id: "demo-term", label: "Spring 2026", level: "Junior",
        courses: [{
          id: "demo-course", code: "ME 100", title: "Original course",
          status: "completed", description: "", resources: [],
        }],
      }];
      data.certifications = [];
      data.afrotc.photos = [];
      data.nature.photos = [];
      data.veterans.hidden = true;
      data.piano.cover = "";
      data.piano.performances = [];
      data.customSections = [];
      const bundled = structuredClone(data);
      bundled.profile.name = "Separate local filesystem snapshot";
      await fs.writeFile(
        path.join(directory, "src/content/portfolio.json"),
        JSON.stringify(bundled),
      );
      const auth = await fixture.login();
      const save = async (next: PortfolioData, revision: number) => {
        const response = await fixture.send(
          "/api/portfolio",
          { data: next, revision },
          { Cookie: auth.cookie, "X-CSRF-Token": auth.data.csrfToken },
          "PUT",
        );
        assert.equal(response.status, 200);
        return ((await response.json()) as { revision: number }).revision;
      };
      let revision = await save(data, 0);
      const define = (hosted: boolean, remote: boolean, localUrl = "") => ({
        "import.meta.env.VITE_HOSTED_EDITOR": JSON.stringify(String(hosted)),
        "import.meta.env.VITE_PUBLIC_PORTFOLIO_ORIGIN": JSON.stringify(
          remote ? ownerOrigin : "",
        ),
        "import.meta.env.VITE_OWNER_EDITOR_URL": JSON.stringify(
          `${ownerOrigin}/?edit=1`,
        ),
        "import.meta.env.VITE_PUBLIC_SITE_URL": JSON.stringify(
          publicOrigin + "/",
        ),
        "import.meta.env.VITE_LOCAL_PREVIEW_URL": JSON.stringify(localUrl),
      });
      const local = await createServer({
        configFile: false,
        root: directory,
        publicDir: path.join(repository, "public"),
        cacheDir: path.join(directory, ".vite-live"),
        plugins: [react()],
        define: define(false, true),
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 0,
          fs: {
            allow: [
              directory,
              path.join(repository, "node_modules"),
              path.join(repository, "public"),
            ],
          },
        },
      });
      servers.push(local);
      await local.listen();
      const localUrl = local.resolvedUrls!.local[0];
      fixture.env.PUBLIC_PREVIEW_ORIGINS = new URL(localUrl).origin;
      for (const variant of [
        { name: "pages", hosted: false, remote: true },
        { name: "owner", hosted: true, remote: false },
      ]) {
        await build({
          configFile: false,
          root: directory,
          base: "/",
          publicDir: path.join(repository, "public"),
          plugins: [react()],
          logLevel: "silent",
          define: define(variant.hosted, variant.remote, localUrl),
          build: { outDir: variant.name, emptyOutDir: true },
        });
      }
      const mime: Record<string, string> = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".woff2": "font/woff2",
      };
      const fileResponse = async (root: string, pathname: string) => {
        const filename = path.resolve(
          root,
          pathname === "/" ? "index.html" : `.${decodeURIComponent(pathname)}`,
        );
        const relative = path.relative(root, filename);
        if (relative.startsWith("..") || path.isAbsolute(relative))
          return new Response("Not found", { status: 404 });
        try {
          return new Response(
            Uint8Array.from(await fs.readFile(filename)).buffer,
            {
              headers: {
                "Content-Type":
                  mime[path.extname(filename)] || "application/octet-stream",
              },
            },
          );
        } catch {
          return new Response("Not found", { status: 404 });
        }
      };
      fixture.env.ASSETS.fetch = (request) =>
        fileResponse(
          path.join(directory, "owner"),
          new URL(request.url).pathname,
        );
      const calls: {
        viewer: string;
        status: number;
        etag?: string;
        cookie?: string;
      }[] = [];
      const failures = new Set<string>();
      let delayed:
        | {
            release: () => void;
            started: Promise<void>;
            markStarted: () => void;
          }
        | undefined;
      let oldResponse: HostedSnapshot | undefined;
      let templateSnapshot = { data: structuredClone(data), revision: 0 };
      let templateEtag = '"template-first"';
      const contexts: BrowserContext[] = [];
      const prepare = async (viewer: string) => {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 1000 },
          reducedMotion: "reduce",
          serviceWorkers: "block",
        });
        contexts.push(context);
        await context.route("**/*", async (route) => {
          const request = route.request(),
            url = new URL(request.url());
          let response: Response;
          if (url.origin === ownerOrigin) {
            if (
              url.pathname === "/api/portfolio" &&
              request.method() === "GET" &&
              failures.has(viewer)
            )
              return route.abort("failed");
            const bytes = request.postDataBuffer();
            response = await worker.fetch(
              new Request(request.url(), {
                method: request.method(),
                headers: request.headers(),
                body: bytes ? Uint8Array.from(bytes).buffer : undefined,
              }),
              fixture.env,
            );
            if (
              url.pathname === "/api/portfolio" &&
              request.method() === "GET"
            ) {
              if (viewer === "template") {
                const unchanged =
                  request.headers()["if-none-match"] === templateEtag;
                const headers = new Headers(response.headers);
                headers.set("Content-Type", "application/json");
                headers.set("ETag", templateEtag);
                response = new Response(
                  unchanged ? null : JSON.stringify(templateSnapshot),
                  { status: unchanged ? 304 : 200, headers },
                );
              }
              calls.push({
                viewer,
                status: response.status,
                etag: request.headers()["if-none-match"],
                cookie: request.headers().cookie,
              });
              if (viewer === "public" && oldResponse) {
                const stale = oldResponse;
                oldResponse = undefined;
                const headers = new Headers(response.headers);
                headers.set("Content-Type", "application/json");
                headers.set("ETag", `"portfolio-${stale.revision}"`);
                response = new Response(JSON.stringify(stale), { headers });
              }
              if (viewer === "public" && delayed) {
                const pending = delayed;
                delayed = undefined;
                const wait = new Promise<void>((resolve) => {
                  pending.release = resolve;
                });
                pending.markStarted();
                await wait;
              }
            }
          } else if (url.origin === publicOrigin)
            response = await fileResponse(
              path.join(directory, "pages"),
              url.pathname,
            );
          else return route.continue();
          await route
            .fulfill({
              status: response.status,
              headers: Object.fromEntries(response.headers),
              body: Buffer.from(await response.arrayBuffer()),
            })
            .catch((error) => {
              if (!request.failure()) throw error;
            });
        });
        await context.addInitScript(() => {
          const originalFetch = window.fetch;
          const fetches: {
            url: string;
            credentials?: RequestCredentials;
            cache?: RequestCache;
            aborted: boolean;
          }[] = [];
          Object.assign(window, { fixtureFetches: fetches });
          window.fetch = (input, options) => {
            const call = {
              url: String(input),
              credentials: options?.credentials,
              cache: options?.cache,
              aborted: false,
            };
            fetches.push(call);
            options?.signal?.addEventListener(
              "abort",
              () => {
                call.aborted = true;
              },
              { once: true },
            );
            return originalFetch(input, options);
          };
        });
        return { context, page: await context.newPage() };
      };
      const published = await prepare("public"),
        preview = await prepare("local"),
        owner = await prepare("owner");
      const errors: string[] = [];
      for (const page of [published.page, preview.page, owner.page])
        page.on("pageerror", (error) => errors.push(error.message));
      const heading = (page: Page) => page.locator(".intro-title h1");
      const refresh = (page: Page, event = "focus") =>
        page.evaluate((name) => window.dispatchEvent(new Event(name)), event);
      await published.page.goto(publicOrigin);
      await preview.page.goto(localUrl);
      await expect(heading(published.page)).toHaveText(
        "Initial shared snapshot.",
      );
      await expect(heading(preview.page)).toHaveText(
        "Initial shared snapshot.",
      );
      await expect(
        published.page.getByRole("link", {
          name: "Local preview",
          exact: true,
        }),
      ).toHaveCount(0);
      await expect(
        preview.page.getByRole("link", {
          name: "View published site",
          exact: true,
        }),
      ).toHaveAttribute("href", publicOrigin + "/");
      await expect
        .poll(
          () =>
            calls.filter(
              (call) => call.viewer === "public" && call.status === 304,
            ).length,
          { timeout: 8000 },
        )
        .toBeGreaterThan(0);
      assert.ok(
        calls.some(
          (call) => call.viewer === "public" && call.etag === '"portfolio-1"',
        ),
      );
      await owner.context.addCookies([
        {
          name: auth.cookie.split("=")[0],
          value: auth.cookie.slice(auth.cookie.indexOf("=") + 1),
          url: ownerOrigin,
          secure: true,
          httpOnly: true,
          sameSite: "Strict",
        },
      ]);
      await owner.page.goto(`${ownerOrigin}/?edit=1`);
      const name = owner.page.locator("#editor-profile-name");
      await expect(name).toHaveValue(data.profile.name);
      await name.fill("Saved through owner Developer Mode");
      const openSection = async (label: string, depth = 0) => {
        await owner.page
          .getByRole("navigation", { name: "Editable sections" })
          .getByRole("button", { name: label, exact: true })
          .click();
        let form = owner.page.locator(".editor-form");
        for (let i = 0; i < depth; i++) {
          form = form.locator(".editor-entry").first();
          if ((await form.getAttribute("open")) === null)
            await form.locator(":scope > summary").click();
        }
      };
      const project = owner.page.locator("#editor-projects-0-title");
      const course = owner.page.locator("#editor-semesters-0-courses-0-title");
      await openSection("University Projects", 1);
      await project.fill("Fixture linkage design");
      await openSection("Coursework", 2);
      await course.fill("Fixture dynamics lab");
      await openSection("Summary");
      const saveResponse = owner.page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/portfolio") &&
          response.request().method() === "PUT",
      );
      await owner.page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      assert.equal((await saveResponse).status(), 200);
      revision = 2;
      await expect(heading(published.page)).toHaveText(
        "Saved through owner Developer Mode.",
        { timeout: 8000 },
      );
      await expect(heading(preview.page)).toHaveText(
        "Saved through owner Developer Mode.",
        { timeout: 8000 },
      );
      const second = (await (
        await fixture.request("/api/portfolio")
      ).json()) as HostedSnapshot;
      assert.equal(second.data.projects[0].title, "Fixture linkage design");
      assert.equal(second.data.semesters[0].courses[0].title, "Fixture dynamics lab");
      for (const page of [published.page, preview.page]) {
        await expect(page.locator("#university-projects")).toContainText("Fixture linkage design");
        await expect(page.locator("#coursework")).toContainText("Fixture dynamics lab");
      }
      await owner.page.reload();
      await expect(name).toHaveValue("Saved through owner Developer Mode");
      await openSection("University Projects", 1);
      await expect(project).toHaveValue("Fixture linkage design");
      await openSection("Coursework", 2);
      await expect(course).toHaveValue("Fixture dynamics lab");
      await openSection("Summary");

      // A subsequent failure keeps the last server-verified data and explains it.
      failures.add("public");
      await refresh(published.page);
      await expect(
        published.page.getByText(unavailableText, { exact: true }),
      ).toBeVisible();
      await expect(heading(published.page)).toHaveText(
        "Saved through owner Developer Mode.",
      );
      failures.delete("public");
      await published.page
        .getByRole("button", { name: "Try saved updates again", exact: true })
        .click();
      await expect(
        published.page.getByText(unavailableText, { exact: true }),
      ).toHaveCount(0);

      // Superseding a pending request must abort it and ignore its late older body.
      let markStarted!: () => void;
      const pending = {
        release: () => {},
        started: new Promise<void>((resolve) => {
          markStarted = resolve;
        }),
        markStarted: () => markStarted(),
      };
      delayed = pending;
      oldResponse = second;
      await refresh(published.page);
      await pending.started;
      const thirdData = structuredClone(second.data);
      thirdData.profile.name = "Newer saved revision";
      revision = await save(thirdData, revision);
      await refresh(published.page);
      await expect(heading(published.page)).toHaveText("Newer saved revision.");
      pending.release();
      await refresh(preview.page, "online");
      await expect(heading(preview.page)).toHaveText("Newer saved revision.");
      oldResponse = second;
      await refresh(published.page);
      await expect.poll(() => oldResponse === undefined).toBe(true);
      await expect(heading(published.page)).toHaveText("Newer saved revision.");
      await refresh(published.page);
      await expect
        .poll(() =>
          calls.some(
            (call) =>
              call.viewer === "public" &&
              call.etag === '"portfolio-3"' &&
              call.status === 304,
          ),
        )
        .toBe(true);

      // A hung response times out instead of permanently occupying the polling slot.
      let timeoutStarted!: () => void;
      const hung = {
        release: () => {},
        started: new Promise<void>((resolve) => {
          timeoutStarted = resolve;
        }),
        markStarted: () => timeoutStarted(),
      };
      delayed = hung;
      await refresh(published.page);
      await hung.started;
      failures.add("public");
      await expect(
        published.page.getByText(unavailableText, { exact: true }),
      ).toBeVisible({ timeout: 17_000 });
      await expect(heading(published.page)).toHaveText("Newer saved revision.");
      failures.delete("public");
      hung.release();
      await published.page
        .getByRole("button", { name: "Try saved updates again", exact: true })
        .click();
      await expect(
        published.page.getByText(unavailableText, { exact: true }),
      ).toHaveCount(0);

      // Hidden read-only pages stop polling, then refresh immediately on visibility.
      await published.page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          value: "hidden",
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      const hiddenReads = calls.filter(
        (call) => call.viewer === "public",
      ).length;
      await new Promise((resolve) => setTimeout(resolve, 5200));
      assert.equal(
        calls.filter((call) => call.viewer === "public").length,
        hiddenReads,
      );
      const fourthData = structuredClone(thirdData);
      fourthData.profile.name = "Visible again with current data";
      revision = await save(fourthData, revision);
      await published.page.evaluate(() => {
        delete (document as unknown as { visibilityState?: string })
          .visibilityState;
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await expect(heading(published.page)).toHaveText(
        "Visible again with current data.",
      );

      // Owner drafts do not subscribe to public polling or lose edits when a link opens.
      await name.fill("Unsaved owner draft stays here");
      const ownerReads = calls.filter((call) => call.viewer === "owner").length;
      await refresh(owner.page);
      const publicLink = owner.page
        .locator(".portfolio-editor a.editor-toolbar-link")
        .filter({ hasText: "Public website" });
      const localLink = owner.page
        .locator(".portfolio-editor a.editor-toolbar-link")
        .filter({ hasText: "Local preview" });
      await expect(publicLink).toHaveAttribute("href", publicOrigin + "/");
      await expect(localLink).toHaveAttribute("href", localUrl);
      for (const link of [publicLink, localLink]) {
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      }
      const popupEvent = owner.page.waitForEvent("popup");
      await publicLink.click();
      const popup = await popupEvent;
      await expect(heading(popup)).toHaveText(
        "Visible again with current data.",
      );
      await popup.close();
      await expect(name).toHaveValue("Unsaved owner draft stays here");
      await new Promise((resolve) => setTimeout(resolve, 5200));
      assert.equal(
        calls.filter((call) => call.viewer === "owner" && call.cookie).length,
        ownerReads,
        "Owner's authenticated snapshot is not polled while editing.",
      );
      await expect(name).toHaveValue("Unsaved owner draft stays here");

      // The same DEV build without bridge configuration retains the filesystem editor.
      const plain = await createServer({
        configFile: false,
        root: directory,
        publicDir: path.join(repository, "public"),
        cacheDir: path.join(directory, ".vite-plain"),
        plugins: [react(), localEditorPlugin()],
        define: define(false, false),
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 0,
          fs: {
            allow: [
              directory,
              path.join(repository, "node_modules"),
              path.join(repository, "public"),
            ],
          },
        },
      });
      servers.push(plain);
      await plain.listen();
      const defaultLocal = await prepare("plain");
      await defaultLocal.page.goto(plain.resolvedUrls!.local[0]);
      await expect(heading(defaultLocal.page)).toHaveText(
        "Separate local filesystem snapshot.",
      );
      await defaultLocal.page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      await defaultLocal.page
        .locator("#editor-profile-name")
        .fill("Unsaved local draft");
      await refresh(defaultLocal.page);
      await expect(
        defaultLocal.page.locator("#editor-profile-name"),
      ).toHaveValue("Unsaved local draft");
      assert.equal(
        calls.some((call) => call.viewer === "plain"),
        false,
      );
      await expect(
        defaultLocal.page.locator(".editor-toolbar-link"),
      ).toHaveCount(0);

      // Before the first owner save, deployments change a revision-zero ETag.
      const template = await prepare("template");
      await template.page.goto(publicOrigin);
      await expect(heading(template.page)).toHaveText(
        "Initial shared snapshot.",
      );
      templateSnapshot = {
        data: {
          ...structuredClone(data),
          profile: {
            ...data.profile,
            name: "Updated revision-zero deployment",
          },
        },
        revision: 0,
      };
      templateEtag = '"template-second"';
      await refresh(template.page);
      await expect(heading(template.page)).toHaveText(
        "Updated revision-zero deployment.",
      );
      await refresh(template.page);
      await expect
        .poll(() =>
          calls.some(
            (call) =>
              call.viewer === "template" &&
              call.status === 304 &&
              call.etag === templateEtag,
          ),
        )
        .toBe(true);

      const beforeRedirect = preview.page.url();
      await preview.page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      await expect(preview.page).toHaveURL(`${ownerOrigin}/?edit=1`);
      assert.notEqual(beforeRedirect, preview.page.url());
      await expect(
        preview.page.getByRole("dialog", {
          name: "Administrator access",
          exact: true,
        }),
      ).toBeVisible();
      for (const page of [published.page]) {
        const fetches = await page.evaluate(() =>
          (
            window as unknown as {
              fixtureFetches: {
                url: string;
                credentials?: string;
                cache?: string;
                aborted: boolean;
              }[];
            }
          ).fixtureFetches.filter((call) =>
            call.url.endsWith("/api/portfolio"),
          ),
        );
        assert.ok(fetches.length > 3);
        assert.ok(
          fetches.every(
            (call) => call.credentials === "omit" && call.cache === "no-store",
          ),
        );
        assert.ok(
          fetches.some((call) => call.aborted),
          "Superseded public refresh is aborted.",
        );
      }
      assert.ok(
        calls
          .filter((call) => call.viewer === "public" || call.viewer === "local")
          .every((call) => !call.cookie),
      );
      assert.deepEqual(errors, []);
      await Promise.all(contexts.map((context) => context.close()));
    } finally {
      await browser.close();
      await Promise.all(servers.map((server) => server.close()));
      fixture.close();
      assert.equal(path.dirname(directory), parent);
      assert.ok(path.basename(directory).startsWith("live-sync-"));
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
