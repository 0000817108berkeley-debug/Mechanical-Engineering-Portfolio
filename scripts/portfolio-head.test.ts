import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import {
  applyPortfolioDocumentHead,
  portfolioPriorityImages,
} from "../src/page-metadata";
import { shouldUseImagePlaceholder } from "../src/media";
import type { PortfolioData } from "../src/types";

const source = JSON.parse(
  await readFile("src/content/portfolio.json", "utf8"),
) as PortfolioData;

test("priority hints omit gray placeholders, retain displayed uploads, and honor explicit sample visibility", () => {
  const data = structuredClone(source);
  data.settings.showPlaceholders = true;
  Object.assign(data.profile.resume, {
    sample: true,
    hidden: false,
    src: "assets/resume/sample-resume.pdf",
  });
  data.profile.resumePreview = "assets/resume/sample-preview.svg";
  Object.assign(data.profile.photo, {
    sample: true,
    hidden: false,
    src: "assets/profile/architecture.jpg",
  });
  assert.deepEqual(portfolioPriorityImages(data), []);
  data.profile.resumePreview = "assets/uploads/resume.png";
  data.profile.photo.src = "assets/uploads/portrait.jpg";
  assert.deepEqual(portfolioPriorityImages(data, "/portfolio/"), [
    { href: "/portfolio/assets/uploads/resume.png", fetchpriority: "high" },
    {
      href: "/portfolio/assets/uploads/portrait.jpg",
      media: "(min-width: 601px)",
    },
  ]);
  data.profile.resumePreview = "assets/uploads/resume.pdf";
  data.profile.photo.hidden = true;
  assert.deepEqual(portfolioPriorityImages(data), []);
  data.settings.showPlaceholders = false;
  data.profile.resumePreview = "";
  data.profile.resume.src = "assets/uploads/personal-resume.png";
  assert.deepEqual(portfolioPriorityImages(data), []);
  data.profile.resume.sample = false;
  assert.deepEqual(portfolioPriorityImages(data), [
    { href: "./assets/uploads/personal-resume.png", fetchpriority: "high" },
  ]);
  assert.equal(
    shouldUseImagePlaceholder("/portfolio/assets/uploads/portrait.jpg", true),
    false,
  );
  assert.equal(shouldUseImagePlaceholder("", false), true);
});

test("head refresh replaces saved metadata and preloads while preserving unrelated head assets", () => {
  const initial = structuredClone(source);
  initial.profile.name = "Old owner";
  initial.profile.photo.src = "assets/uploads/old.jpg";
  initial.profile.photo.hidden = false;
  initial.profile.photo.sample = false;
  const preserved =
    '<link rel="preload" as="font" href="/font.woff2"><script type="module" src="/app.js"></script><link rel="stylesheet" href="/site.css">';
  const original = `<html><head><title>Template title</title><meta name="description" content="Old description">${preserved}</head><body></body></html>`;
  const built = applyPortfolioDocumentHead(original, initial);
  const saved = structuredClone(initial);
  saved.profile.name = 'New <owner> & "engineer" $&';
  saved.profile.photo.src = "assets/uploads/new.jpg";
  const refreshed = applyPortfolioDocumentHead(built, saved, "/");
  assert.ok(refreshed.includes(preserved));
  assert.ok(!refreshed.includes("Old owner") && !refreshed.includes("old.jpg"));
  assert.ok(refreshed.includes("New &lt;owner&gt; &amp; &quot;engineer&quot;"));
  assert.ok(refreshed.includes("$&"));
  assert.ok(refreshed.includes('href="/assets/uploads/new.jpg"'));
  assert.equal((refreshed.match(/<title\b/g) ?? []).length, 1);
  assert.equal((refreshed.match(/name="description"/g) ?? []).length, 1);
  assert.equal((refreshed.match(/property="og:title"/g) ?? []).length, 1);
});
