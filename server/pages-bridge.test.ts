import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, expect, type BrowserContext } from "@playwright/test";
import { hostedFixture } from "./hosted-test-fixture";
import worker from "./hosted";
import { pdfAssets } from "../build/pdf-assets";
import type { PortfolioData } from "../src/types";

function ownerPdf() {
  const text =
    "BT /F1 24 Tf 40 730 Td (Pages owner PDF) Tj /F2 18 Tf 0 -40 Td (ABC) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
  ];
  let result = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(result.length);
    result += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = result.length;
  result += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join(
      "",
    )}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(result, "ascii");
}

test(
  "Pages reads current saved content and remote media while owner editing remains on its authenticated origin",
  { timeout: 120_000 },
  async () => {
    const repository = process.cwd(),
      parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const directory = await fs.mkdtemp(path.join(parent, "pages-bridge-"));
    const fixture = await hostedFixture();
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    const publicOrigin = "https://pages.test",
      ownerOrigin = fixture.env.SITE_ORIGIN;
    const prefix = "/Mechanical-Engineering-Portfolio/";
    fixture.env.PUBLIC_SITE_ORIGIN = publicOrigin;
    try {
      await fs.cp(path.join(repository, "src"), path.join(directory, "src"), {
        recursive: true,
      });
      await fs.copyFile(
        path.join(repository, "index.html"),
        path.join(directory, "index.html"),
      );
      const bundled = JSON.parse(
        await fs.readFile(
          path.join(directory, "src/content/portfolio.json"),
          "utf8",
        ),
      ) as PortfolioData;
      bundled.profile.name = "Outdated bundled template";
      bundled.profile.resume.kind = "image";
      bundled.profile.resume.src = "assets/resume/sample-resume.png";
      bundled.profile.resumePreview = bundled.profile.resume.src;
      bundled.textStyles = [];
      bundled.copy = {};
      bundled.textStyleVersion = 2;
      await fs.writeFile(
        path.join(directory, "src/content/portfolio.json"),
        JSON.stringify(bundled),
      );
      const auth = await fixture.login();
      assert.equal(auth.data.authenticated, true);
      const upload = async (name: string, bytes: Uint8Array) => {
        const response = await fixture.request("/api/upload", {
          method: "POST",
          headers: {
            Cookie: auth.cookie,
            "X-CSRF-Token": auth.data.csrfToken,
            "X-File-Name": name,
            "Content-Type": "application/octet-stream",
          },
          body: Uint8Array.from(bytes).buffer,
        });
        assert.equal(response.status, 200);
        return ((await response.json()) as { src: string }).src;
      };
      const pdf = ownerPdf();
      const pdfSource = await upload("owner-resume.pdf", pdf);
      const photoSource = await upload(
        "owner-photo.jpg",
        await fs.readFile(
          path.join(repository, "public/assets/nature/forest.jpg"),
        ),
      );
      const captions = await upload(
        "recording.vtt",
        new TextEncoder().encode(
          "WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nA public caption from the owner backend.\n",
        ),
      );
      const saved = structuredClone(bundled);
      saved.profile.name = "Current saved Pages owner";
      saved.settings.showPlaceholders = true;
      saved.profile.photo = {
        ...saved.profile.photo,
        src: photoSource,
        sample: false,
        hidden: false,
      };
      saved.profile.resume = {
        ...saved.profile.resume,
        kind: "pdf",
        src: pdfSource,
        title: "Current owner PDF",
        sample: false,
        hidden: false,
      };
      saved.profile.resumePreview = pdfSource;
      saved.work = [
        {
          ...saved.work[0],
          id: "pages-work",
          organization: "Pages media laboratory",
          hidden: false,
          sample: false,
          doNotExpand: false,
          resources: [
            {
              id: "image",
              title: "Bundled backend photograph",
              kind: "image",
              category: "Image",
              src: "assets/nature/coast.jpg",
            },
            {
              id: "video",
              title: "Captioned backend recording",
              kind: "video",
              category: "Video",
              src: "assets/projects/2026/spherical-wrist/sample-motion.mp4",
              captions,
            },
          ],
        },
      ];
      const save = async (data: PortfolioData, revision: number) => {
        const response = await fixture.send(
          "/api/portfolio",
          { data, revision },
          { Cookie: auth.cookie, "X-CSRF-Token": auth.data.csrfToken },
          "PUT",
        );
        assert.equal(response.status, 200);
        return ((await response.json()) as { revision: number }).revision;
      };
      let revision = await save(saved, 0);
      const variants = [
        { name: "pages", hosted: false, remote: true, base: "./" },
        { name: "owner", hosted: true, remote: true, base: "/" },
        { name: "static", hosted: false, remote: false, base: "./" },
      ];
      for (const variant of variants) {
        await build({
          configFile: false,
          root: directory,
          base: variant.base,
          publicDir: path.join(repository, "public"),
          plugins: [react(), pdfAssets()],
          logLevel: "silent",
          define: {
            "import.meta.env.VITE_HOSTED_EDITOR": JSON.stringify(
              String(variant.hosted),
            ),
            "import.meta.env.VITE_PUBLIC_PORTFOLIO_ORIGIN": JSON.stringify(
              variant.remote ? ownerOrigin : "",
            ),
            "import.meta.env.VITE_OWNER_EDITOR_URL": JSON.stringify(
              variant.remote ? `${ownerOrigin}/?edit=1` : "",
            ),
          },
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
        ".pdf": "application/pdf",
        ".woff2": "font/woff2",
        ".wasm": "application/wasm",
        ".mp4": "video/mp4",
        ".vtt": "text/vtt",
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
      const requests: {
        url: string;
        method: string;
        cookie: string | undefined;
      }[] = [];
      let unavailable = false;
      const route = async (context: BrowserContext, variant = "pages") => {
        await context.route("**/*", async (item) => {
          const request = item.request(),
            url = new URL(request.url());
          requests.push({
            url: request.url(),
            method: request.method(),
            cookie: request.headers().cookie,
          });
          let response: Response;
          if (url.origin === ownerOrigin) {
            if (unavailable && url.pathname === "/api/portfolio")
              return item.abort("failed");
            const bytes = request.postDataBuffer();
            response = await worker.fetch(
              new Request(request.url(), {
                method: request.method(),
                headers: request.headers(),
                body: bytes ? Uint8Array.from(bytes).buffer : undefined,
              }),
              fixture.env,
            );
          } else if (
            url.origin === publicOrigin &&
            url.pathname.startsWith(prefix)
          ) {
            response = await fileResponse(
              path.join(directory, variant),
              `/${url.pathname.slice(prefix.length)}`,
            );
          } else throw new Error(`Unexpected request: ${url.href}`);
          await item.fulfill({
            status: response.status,
            headers: Object.fromEntries(response.headers),
            body: Buffer.from(await response.arrayBuffer()),
          });
        });
      };
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
        serviceWorkers: "block",
      });
      await route(context);
      const page = await context.newPage(),
        errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        const nativeFetch = window.fetch;
        const calls: { url: string; credentials?: RequestCredentials }[] = [];
        Object.assign(window, { publicFetchCalls: calls });
        window.fetch = (input, init) => {
          calls.push({ url: String(input), credentials: init?.credentials });
          return nativeFetch(input, init);
        };
      });
      await page.goto(publicOrigin + prefix);
      await expect(page.locator(".intro-title h1")).toHaveText(
        "Current saved Pages owner.",
      );
      await expect(
        page.getByText("Outdated bundled template", { exact: true }),
      ).toHaveCount(0);
      await expect(page.locator(".resume-pdf-preview")).toHaveAttribute(
        "data-status",
        "ready",
      );
      await expect(
        page
          .locator(`img[src='${ownerOrigin}/api/public-assets/${photoSource}']`)
          .first(),
      ).toBeVisible();
      const publicCredentials = await page.evaluate(() =>
        (
          window as unknown as {
            publicFetchCalls: { url: string; credentials?: string }[];
          }
        ).publicFetchCalls
          .filter((call) => call.url.endsWith("/api/portfolio"))
          .map((call) => call.credentials),
      );
      assert.ok(publicCredentials.length >= 1);
      assert.ok(
        publicCredentials.every((credentials) => credentials === "omit"),
      );
      assert.equal(
        requests.some((request) => request.url.includes("/api/auth/")),
        false,
      );
      assert.ok(
        requests
          .filter((request) => request.url === `${ownerOrigin}/api/portfolio`)
          .every((request) => !request.cookie),
      );
      await page
        .getByRole("button", { name: "Open resume", exact: true })
        .click();
      const dialog = page.locator("dialog.document-modal");
      await expect(dialog.locator(".pdf-text-layer").first()).toContainText(
        "Pages owner PDF",
      );
      const download = dialog.getByRole("link", {
        name: "Download",
        exact: true,
      });
      await expect(download).toHaveAttribute(
        "href",
        `${ownerOrigin}/api/public-assets/${pdfSource}?download=1`,
      );
      const pendingDownload = page.waitForEvent("download");
      await download.click();
      const file = await pendingDownload;
      assert.deepEqual(await fs.readFile((await file.path())!), pdf);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await page
        .getByRole("button", {
          name: "Expand Pages media laboratory work experience",
          exact: true,
        })
        .click();
      await page
        .locator("dialog .resource-row")
        .filter({ hasText: "Bundled backend photograph" })
        .click();
      await expect(dialog.locator(".document-image")).toHaveAttribute(
        "src",
        `${ownerOrigin}/api/public-assets/assets/nature/coast.jpg`,
      );
      await expect
        .poll(() =>
          dialog
            .locator(".document-image")
            .evaluate(
              (image: HTMLImageElement) =>
                image.complete && image.naturalWidth > 0,
            ),
        )
        .toBe(true);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await page
        .locator("dialog .resource-row")
        .filter({ hasText: "Captioned backend recording" })
        .click();
      const video = dialog.locator("video");
      await expect(video).toHaveAttribute("crossorigin", "anonymous");
      await expect(video.locator("track")).toHaveAttribute(
        "src",
        `${ownerOrigin}/api/public-assets/${captions}`,
      );
      await video.evaluate((element: HTMLVideoElement) => {
        element.muted = true;
        return element.play();
      });
      await expect
        .poll(() =>
          video.evaluate((element: HTMLVideoElement) => {
            const cue = element.textTracks[0]?.cues?.[0];
            return cue instanceof VTTCue ? cue.text : undefined;
          }),
        )
        .toBe("A public caption from the owner backend.");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog")).toHaveCount(0);
      assert.ok(
        requests.some((request) =>
          request.url.startsWith(publicOrigin + prefix + "assets/pdfjs/"),
        ),
        "PDF support files remain on Pages",
      );
      assert.ok(
        requests
          .filter((request) => /pdf\.worker/.test(request.url))
          .every((request) => request.url.startsWith(publicOrigin + prefix)),
        "PDF workers remain on Pages",
      );
      assert.ok(
        requests
          .filter((request) => /assets\/system\//.test(request.url))
          .every((request) => request.url.startsWith(publicOrigin + prefix)),
        "Image fallback remains on Pages",
      );
      saved.profile.name = "Owner saved after Pages deployment";
      revision = await save(saved, revision);
      assert.equal(revision, 2);
      await page.reload();
      await expect(page.locator(".intro-title h1")).toHaveText(
        "Owner saved after Pages deployment.",
      );
      unavailable = true;
      await page.reload();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page.locator(".intro-title h1")).toHaveCount(0);
      await expect(page.getByText(/Outdated bundled template/)).toHaveCount(0);
      unavailable = false;
      await page
        .getByRole("button", { name: "Retry loading", exact: true })
        .click();
      await expect(page.locator(".intro-title h1")).toHaveText(
        "Owner saved after Pages deployment.",
      );
      await page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      await expect(page).toHaveURL(`${ownerOrigin}/?edit=1`);
      await expect(
        page.getByRole("dialog", { name: "Administrator access", exact: true }),
      ).toBeVisible();
      await page
        .getByLabel("Username", { exact: true })
        .fill(fixture.env.OWNER_USERNAME);
      await page.getByLabel("Password", { exact: true }).fill(fixture.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.locator("#editor-profile-name")).toHaveValue(
        saved.profile.name,
      );
      await page
        .getByRole("button", { name: "Exit Developer Mode", exact: true })
        .click();
      await expect(page.locator("dialog")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Developer Mode", exact: true }),
      ).toBeVisible();
      await page.reload();
      await expect(page.locator("#editor-profile-name")).toHaveValue(
        saved.profile.name,
      );
      await page
        .getByRole("button", { name: "Exit Developer Mode", exact: true })
        .click();
      await expect(page.locator("dialog")).toHaveCount(0);
      assert.deepEqual(errors, []);
      await context.close();

      // Ordinary static builds retain their existing self-contained behavior.
      const staticContext = await browser.newContext();
      await route(staticContext, "static");
      const staticPage = await staticContext.newPage();
      const beforeStatic = requests.length;
      await staticPage.goto(publicOrigin + prefix);
      await expect(staticPage.locator(".intro-title h1")).toHaveText(
        "Outdated bundled template.",
      );
      await staticPage
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      await expect(
        staticPage.getByText("Online editing is not configured.", {
          exact: true,
        }),
      ).toBeVisible();
      assert.ok(
        requests
          .slice(beforeStatic)
          .every((request) => !request.url.startsWith(ownerOrigin)),
      );
      await staticContext.close();
      const publicScripts = (
        await fs.readdir(path.join(directory, "pages/assets"))
      ).filter((name) => name.endsWith(".js"));
      const publicCode = (
        await Promise.all(
          publicScripts.map((name) =>
            fs.readFile(path.join(directory, "pages/assets", name), "utf8"),
          ),
        )
      ).join("\n");
      assert.equal(publicCode.includes("/api/auth/"), false);
      assert.equal(publicCode.includes("Export portfolio data"), false);
      assert.equal(publicCode.includes("/__portfolio/"), false);
      assert.equal(publicCode.includes("Outdated bundled template"), false);
    } finally {
      await browser.close();
      fixture.close();
      assert.equal(path.dirname(directory), parent);
      assert.ok(path.basename(directory).startsWith("pages-bridge-"));
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
