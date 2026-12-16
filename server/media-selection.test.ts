import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { sourceIndex } from "../src/content/sourceIndex";
import {
  selectDocument,
  resolveDocument,
  selectGallery,
  resolveGallery,
} from "../src/content/mediaSelection";
import { withTextOrigin } from "../src/text/textOrigin";
import { resolveResume } from "../src/resume";
import type { Photo, PortfolioData } from "../src/types";

const sourcePath = path.join(process.cwd(), "src/content/portfolio.json");
async function fixtureData() {
  const data = JSON.parse(
    await fs.readFile(sourcePath, "utf8"),
  ) as PortfolioData;
  data.textStyleVersion = 2;
  data.textStyles = [];
  data.copy = {};
  data.settings.showPlaceholders = true;
  data.profile.resume = {
    id: "shared",
    title: "Actual resume",
    category: "Resume",
    kind: "image",
    src: "assets/resume/sample-resume.png",
    sample: false,
  };
  data.profile.resumePreview = data.profile.resume.src;
  data.nature = {
    title: "Nature gallery",
    description: "",
    photos: [
      {
        id: "shared",
        src: "assets/nature/forest.jpg",
        alt: "First nature photo",
        caption: "First caption",
      },
      {
        id: "second",
        src: "assets/nature/lake.jpg",
        alt: "Second nature photo",
        caption: "Second caption",
      },
    ],
  };
  data.afrotc = {
    title: "Other gallery",
    description: "",
    photos: [
      {
        id: "shared",
        src: "assets/nature/mountain.jpg",
        alt: "Other photo",
        caption: "Other caption",
      },
    ],
  };
  data.projects = [
    {
      ...data.projects[0],
      id: "project",
      title: "Projection project",
      hidden: false,
      sample: false,
      doNotExpand: false,
      blocks: [
        {
          id: "shared",
          type: "image",
          title: "Block caption",
          src: "assets/nature/forest.jpg",
          sample: false,
        },
      ],
    },
  ];
  data.customSections = [
    {
      id: "custom",
      title: "Custom gallery",
      description: "",
      entries: [
        {
          id: "shared",
          title: "",
          thumbnail: "assets/nature/forest.jpg",
          thumbnailSample: false,
          description: "",
          acquiredHow: "",
          blocks: [],
          images: [
            {
              id: "shared",
              src: "assets/nature/forest.jpg",
              alt: "",
              caption: "",
            },
          ],
          resources: [
            {
              id: "shared",
              title: "Non-resume resource",
              category: "Resource",
              kind: "image",
              src: "assets/nature/forest.jpg",
            },
          ],
        },
      ],
    },
  ];
  return data;
}

test("media selections retain exact paths through reused IDs, current order and inherited visibility", async () => {
  const data = await fixtureData(),
    index = sourceIndex(data);
  assert.equal(index, sourceIndex(data));
  const chosen = selectGallery(index, data.nature.photos, 0)!;
  assert.equal(chosen.selected, "nature--photos--shared");
  const resource = data.customSections![0].entries[0].resources[0];
  const document = selectDocument(index, resource)!;
  assert.notEqual(document, "profile--resume");
  assert.equal(resolveDocument(data, index, document, true), resource);
  const next = structuredClone(data);
  next.nature.photos.reverse();
  next.nature.photos[1].src = "assets/nature/coast.jpg";
  const gallery = resolveGallery(sourceIndex(next), chosen, true)!;
  assert.equal(gallery.index, 1);
  assert.equal(gallery.photos[gallery.index].src, "assets/nature/coast.jpg");
  const enlarged = structuredClone(next);
  enlarged.nature.photos.push({
    id: "third",
    src: "assets/nature/mountain.jpg",
    alt: "New photo",
  });
  assert.equal(
    resolveGallery(sourceIndex(enlarged), gallery.selection, true)?.photos
      .length,
    3,
  );
  // The production reducer uses immutable snapshots; build a fresh identity after each edit.
  const changed = structuredClone(next);
  changed.nature.photos[1].hidden = true;
  const remaining = resolveGallery(sourceIndex(changed), chosen, true)!;
  assert.equal(remaining.photos.length, 1);
  assert.equal(remaining.photos[0].id, "second");
  for (const flag of ["hidden", "sample", "doNotExpand"] as const) {
    const snapshot = structuredClone(data);
    snapshot.customSections![0].entries[0][flag] = true;
    assert.equal(
      resolveDocument(snapshot, sourceIndex(snapshot), document, false),
      null,
      flag,
    );
  }
  const legacy = structuredClone(data);
  legacy.profile.resume.kind = "pdf";
  legacy.profile.resume.src = "assets/resume/sample-resume.pdf";
  legacy.profile.resume.sample = true;
  legacy.profile.resumePreview = "assets/uploads/actual-owner-resume.pdf";
  const resumePath = selectDocument(
    sourceIndex(legacy),
    resolveResume(legacy.profile).resource,
  );
  assert.equal(resumePath, "profile--resume");
  assert.equal(
    resolveDocument(legacy, sourceIndex(legacy), resumePath, false)?.src,
    legacy.profile.resumePreview,
  );
  const block = data.projects[0].blocks[0];
  const derived = withTextOrigin(
    {
      id: block.id,
      src: block.src!,
      alt: block.title,
      caption: block.title,
    } as Photo,
    {
      path: "projects--project--blocks--shared",
      fields: { caption: "title", alt: "title" },
    },
  );
  const blockSelection = selectGallery(index, [derived], 0);
  const hiddenProject = structuredClone(data);
  hiddenProject.projects[0].doNotExpand = true;
  assert.equal(
    resolveGallery(sourceIndex(hiddenProject), blockSelection, true),
    null,
  );
  const changedBlock = structuredClone(data);
  changedBlock.projects[0].blocks[0].type = "text";
  assert.equal(
    resolveGallery(sourceIndex(changedBlock), blockSelection, true),
    null,
  );
  const documentData = structuredClone(data);
  const documentBlock = documentData.projects[0].blocks[0];
  documentBlock.type = "document";
  documentBlock.resource = { ...resource, id: "block-resource" };
  const documentIndex = sourceIndex(documentData);
  const blockDocument = selectDocument(documentIndex, documentBlock.resource);
  assert.equal(
    resolveDocument(documentData, documentIndex, blockDocument, true),
    documentBlock.resource,
  );
  for (const type of ["text", "image"] as const) {
    const snapshot = structuredClone(documentData);
    snapshot.projects[0].blocks[0].type = type;
    assert.ok(
      snapshot.projects[0].blocks[0].resource,
      "irrelevant optional resource remains stored",
    );
    assert.equal(
      resolveDocument(snapshot, sourceIndex(snapshot), blockDocument, true),
      null,
      type,
    );
  }
  const hiddenBlock = structuredClone(documentData);
  hiddenBlock.projects[0].blocks[0].hidden = true;
  assert.equal(
    resolveDocument(hiddenBlock, sourceIndex(hiddenBlock), blockDocument, true),
    null,
  );
});

test(
  "full app refreshes open galleries and documents, closes removed ancestors, and names empty-title controls",
  { timeout: 120_000 },
  async () => {
    const repo = process.cwd(),
      parent = path.join(repo, ".local");
    await fs.mkdir(parent, { recursive: true });
    const directory = await fs.mkdtemp(path.join(parent, "media-lifecycle-"));
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ViteDevServer | undefined;
    try {
      await fs.cp(path.join(repo, "src"), path.join(directory, "src"), {
        recursive: true,
      });
      await fs.copyFile(
        path.join(repo, "index.html"),
        path.join(directory, "index.html"),
      );
      const content = path.join(directory, "src/content/portfolio.json"),
        data = await fixtureData();
      await fs.writeFile(content, JSON.stringify(data));
      server = await createServer({
        configFile: false,
        root: directory,
        cacheDir: path.join(directory, ".vite"),
        publicDir: path.join(repo, "public"),
        plugins: [react()],
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0, fs: { allow: [repo] } },
      });
      await server.listen();
      const address = server.httpServer!.address();
      assert(address && typeof address !== "string");
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${address.port}`);
      let revision = 0;
      const refresh = async () => {
        data.profile.name = `Media revision ${++revision}`;
        await fs.writeFile(content, JSON.stringify(data));
        await expect(page.locator(".intro-title h1")).toContainText(
          data.profile.name,
        );
      };
      const lightbox = page.locator("dialog.lightbox"),
        stage = lightbox.locator(".lightbox-stage img");
      const close = async () => {
        await page.keyboard.press("Escape");
        await expect(lightbox).toHaveCount(0);
      };
      const nature = page
        .locator(".photo-subsection")
        .filter({
          has: page.getByRole("heading", {
            name: "Nature gallery",
            exact: true,
          }),
        });
      await nature.locator(".gallery-photo").first().click();
      await expect(stage).toHaveAttribute("src", "/assets/nature/forest.jpg");
      data.nature.photos[0].src = "assets/nature/coast.jpg";
      data.nature.photos[0].caption = "Updated direct caption";
      data.nature.photos.reverse();
      await refresh();
      await expect(stage).toHaveAttribute("src", "/assets/nature/coast.jpg");
      await expect(lightbox.locator(".lightbox-caption p")).toHaveText(
        "Updated direct caption",
      );
      await expect(lightbox.locator(".lightbox-caption")).toContainText(
        "2 / 2",
      );
      data.nature.photos[1].hidden = true;
      await refresh();
      await expect(stage).toHaveAttribute("src", "/assets/nature/lake.jpg");
      data.nature.photos[0].hidden = true;
      await refresh();
      await expect(lightbox).toHaveCount(0);
      data.nature.photos.forEach((photo) => {
        photo.hidden = false;
      });
      await refresh();
      await expect(lightbox).toHaveCount(0);

      await page
        .locator(".project-tile")
        .filter({ hasText: "Projection project" })
        .click();
      await page.locator("dialog .block-image").click();
      data.projects[0].blocks[0].src = "assets/nature/coast.jpg";
      data.projects[0].blocks[0].title = "Updated derived caption";
      await refresh();
      await expect(stage).toHaveAttribute("src", "/assets/nature/coast.jpg");
      await expect(lightbox).toHaveAccessibleName("Updated derived caption");
      data.projects[0].blocks[0].sample = true;
      await refresh();
      await expect(stage).toHaveAttribute("data-empty-image", "true");
      data.settings.showPlaceholders = false;
      await refresh();
      await expect(lightbox).toHaveCount(0);
      data.projects[0].blocks[0].sample = false;
      await refresh();
      await page.locator("dialog .block-image").click();
      data.projects[0].doNotExpand = true;
      await refresh();
      await expect(page.locator("dialog")).toHaveCount(0);
      data.projects[0].doNotExpand = false;
      await refresh();
      await expect(page.locator("dialog")).toHaveCount(0);

      const block = data.projects[0].blocks[0];
      block.type = "document";
      block.resource = {
        id: "block-resource",
        title: "Nested block document",
        category: "Resource",
        kind: "image",
        src: "assets/nature/forest.jpg",
      };
      await refresh();
      await page
        .locator(".project-tile")
        .filter({ hasText: "Projection project" })
        .click();
      const blockDocument = page.locator("dialog.document-modal");
      for (const type of ["text", "image"] as const) {
        await page.locator("dialog .resource-row").click();
        await expect(blockDocument).toHaveAccessibleName(
          "Nested block document",
        );
        block.type = type;
        await refresh();
        await expect(blockDocument).toHaveCount(0);
        await expect(page.locator("dialog")).toHaveCount(1);
        await expect(page.locator("dialog .resource-row")).toHaveCount(0);
        assert.ok(
          block.resource,
          "changing presentation preserves the stored optional resource",
        );
        block.type = "document";
        await refresh();
        await expect(blockDocument).toHaveCount(0);
      }
      await page.locator("dialog .resource-row").click();
      await expect(blockDocument).toBeVisible();
      block.hidden = true;
      await refresh();
      await expect(blockDocument).toHaveCount(0);
      await expect(page.locator("dialog")).toHaveCount(1);
      await expect(page.locator("dialog .resource-row")).toHaveCount(0);
      block.hidden = false;
      await refresh();
      await expect(blockDocument).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog")).toHaveCount(0);

      const entry = data.customSections![0].entries[0];
      await expect(page.locator(".custom-entry-tile")).toHaveAccessibleName(
        "Open entry details",
      );
      await page.locator(".custom-entry-tile").click();
      await expect(page.locator("dialog")).toHaveAccessibleName(
        "Entry details",
      );
      await expect(page.locator("dialog h2")).toHaveText("");
      await expect(
        page.locator("dialog .custom-entry-cover"),
      ).toHaveAccessibleName("Expand entry image");
      await expect(
        page.locator("dialog .custom-entry-images button"),
      ).toHaveAccessibleName("Expand photograph");
      await page.locator("dialog .custom-entry-cover").click();
      entry.thumbnail = "assets/nature/coast.jpg";
      await refresh();
      await expect(stage).toHaveAttribute("src", "/assets/nature/coast.jpg");
      entry.title = "Deleted visible title";
      data.textStyles = [
        { id: "customSections--custom--entries--shared--title", text: "" },
      ];
      await refresh();
      await expect(lightbox.locator("h2 .portfolio-text")).toHaveCount(0);
      await expect(lightbox).toHaveAccessibleName("Deleted visible title");
      await close();
      await expect(page.locator("dialog")).toHaveAccessibleName(
        "Deleted visible title",
      );
      await page.locator("dialog .resource-row").click();
      const document = page.locator("dialog.document-modal");
      await expect(document).toHaveAccessibleName("Non-resume resource");
      await expect(document.locator(".document-image")).toHaveAttribute(
        "src",
        "/assets/nature/forest.jpg",
      );
      entry.resources[0].src = "assets/nature/coast.jpg";
      entry.resources[0].title = "Updated resource";
      await refresh();
      await expect(document).toHaveAccessibleName("Updated resource");
      await expect(document.locator(".document-image")).toHaveAttribute(
        "src",
        "/assets/nature/coast.jpg",
      );
      data.textStyles.push(
        ...[
          "download",
          "skipToMainContent",
          "backToTop",
          "headerName",
          "nameSuffix",
        ].map((name) => ({ id: `copy--${name}`, text: "" })),
      );
      data.copy = {
        ...data.copy,
        download: "",
        skipToMainContent: "",
        backToTop: "",
        headerName: "",
        nameSuffix: "",
      };
      await refresh();
      await expect(page.locator(".skip-link")).toHaveAccessibleName(
        "Skip to main content",
      );
      await expect(page.locator(".wordmark")).toHaveAccessibleName(
        data.profile.name,
      );
      await expect(
        page.locator("footer a[href='#summary']"),
      ).toHaveAccessibleName("Back to top");
      await expect(
        document.getByRole("link", { name: "Download", exact: true }),
      ).toBeVisible();
      await expect(
        document
          .getByRole("link", { name: "Download", exact: true })
          .locator(".portfolio-text"),
      ).toHaveCount(0);
      data.customSections![0].hidden = true;
      await refresh();
      await expect(page.locator("dialog")).toHaveCount(0);
      data.customSections![0].hidden = false;
      await refresh();
      await expect(page.locator("dialog")).toHaveCount(0);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await server?.close();
      assert.equal(path.dirname(directory), parent);
      assert(path.basename(directory).startsWith("media-lifecycle-"));
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
