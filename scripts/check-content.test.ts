import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { auditContent, isInside, type SampleAsset } from "./check-content";
import type { PortfolioData } from "../src/types";

async function cleanFixture(directory: string) {
  // Delete only an absolute fixture directory created under this process's temp root.
  assert.equal(
    path.dirname(path.resolve(directory)),
    path.resolve(os.tmpdir()),
  );
  assert(path.basename(directory).startsWith("portfolio-content-audit-"));
  await fs.rm(directory, { recursive: true, force: true });
}

async function fixture() {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), "portfolio-content-audit-"),
  );
  const publicRoot = path.join(directory, "public");
  await fs.mkdir(path.join(publicRoot, "assets"), { recursive: true });
  const file = Buffer.from(
    "A sample image fixture, hashed rather than decoded by the audit.",
  );
  await fs.writeFile(path.join(publicRoot, "assets", "fixture.png"), file);
  const data = JSON.parse(
    await fs.readFile(
      new URL("../src/content/portfolio.json", import.meta.url),
      "utf8",
    ),
  ) as PortfolioData;
  // Keep this fixture small: only the profile image/logo/preview need local files.
  data.work = [];
  data.projects = [];
  data.certifications = [];
  data.semesters = [];
  data.afrotc.photos = [];
  data.nature.photos = [];
  data.veterans.blocks = [];
  data.piano.performances = [];
  data.profile.photo.src = "assets/fixture.png";
  data.profile.universityLogo = "assets/fixture.png";
  data.profile.resumePreview = "assets/fixture.png";
  data.profile.resume.src = "";
  data.veterans.cover = "assets/fixture.png";
  data.piano.cover = "assets/fixture.png";
  const samples: SampleAsset[] = [
    {
      path: "assets/fixture.png",
      sha256: createHash("sha256").update(file).digest("hex"),
      source: "stock photograph",
    },
  ];
  return { directory, publicRoot, data, samples };
}

test("audit counts repeated files once and distinguishes authoring from publish checks", async () => {
  const f = await fixture();
  try {
    const result = await auditContent(f.data, {
      publicRoot: f.publicRoot,
      sampleAssets: f.samples,
    });
    assert.equal(
      result.issues.filter((issue) => issue.severity === "error").length,
      0,
    );
    assert.equal(result.stats.uniqueLocalFiles, 1);
    assert.equal(result.stats.localReferences, 5);
    const publish = await auditContent(f.data, {
      publicRoot: f.publicRoot,
      sampleAssets: f.samples,
      forPublish: true,
    });
    assert(
      publish.issues.some(
        (issue) =>
          issue.code === "SAMPLES_ENABLED" && issue.severity === "error",
      ),
    );
    f.data.settings.showPlaceholders = false;
    const ready = await auditContent(f.data, {
      publicRoot: f.publicRoot,
      sampleAssets: f.samples,
      forPublish: true,
    });
    assert.equal(
      ready.issues.filter((issue) => issue.severity === "error").length,
      0,
    );
    await fs.writeFile(
      path.join(f.publicRoot, "assets", "captions.vtt"),
      "WEBVTT\n\n00:00.000 --> 00:01.000\nA short caption.\n",
    );
    f.data.piano.performances = [
      {
        id: "captioned-recording",
        title: "Recording",
        composer: "Composer",
        date: "",
        description: "",
        video: "https://example.com/recording.mp4",
        captions: "assets/captions.vtt",
        transcript:
          "This prose mentions assets/not-a-file.txt; it is not an attachment.",
      },
    ];
    const captioned = await auditContent(f.data, {
      publicRoot: f.publicRoot,
      sampleAssets: f.samples,
    });
    assert.equal(
      captioned.issues.filter((issue) => issue.severity === "error").length,
      0,
    );
    assert.equal(
      captioned.stats.localReferences,
      6,
      "caption files are audited; transcript prose is not",
    );
  } finally {
    await cleanFixture(f.directory);
  }
});

test("audit recognizes renamed sample bytes and accepts a real replacement at the old filename", async () => {
  const f = await fixture();
  try {
    f.data.profile.photo.sample = false;
    const result = await auditContent(f.data, {
      publicRoot: f.publicRoot,
      sampleAssets: f.samples,
    });
    assert(
      result.issues.some(
        (issue) =>
          issue.code === "UNMARKED_SAMPLE" &&
          issue.field === "portfolio.profile.photo.src",
      ),
    );
    await fs.rename(
      path.join(f.publicRoot, "assets/fixture.png"),
      path.join(f.publicRoot, "assets/renamed.png"),
    );
    f.data.profile.photo.src = "assets/renamed.png";
    const renamed = await auditContent(f.data, {
      publicRoot: f.publicRoot,
      sampleAssets: f.samples,
    });
    assert(
      renamed.issues.some(
        (issue) =>
          issue.code === "UNMARKED_SAMPLE" &&
          issue.field === "portfolio.profile.photo.src",
      ),
    );
    await fs.writeFile(
      path.join(f.publicRoot, "assets/renamed.png"),
      Buffer.from("Different original photograph bytes"),
    );
    const replaced = await auditContent(f.data, {
      publicRoot: f.publicRoot,
      sampleAssets: f.samples,
    });
    assert(
      !replaced.issues.some(
        (issue) =>
          issue.code === "UNMARKED_SAMPLE" &&
          issue.field === "portfolio.profile.photo.src",
      ),
    );
  } finally {
    await cleanFixture(f.directory);
  }
});

test("audit reports missing files, mismatched viewer formats, and misleading contact placeholders", async () => {
  const f = await fixture();
  try {
    f.data.profile.photo.src = "assets/missing.png";
    f.data.contact.sample = false;
    f.data.certifications = [
      {
        id: "unmarked-award",
        name: "Sample: award",
        organization: "Example issuer",
        date: "Date to add",
        sample: false,
      },
    ];
    const result = await auditContent(f.data, {
      publicRoot: f.publicRoot,
      sampleAssets: f.samples,
    });
    for (const code of [
      "MISSING_ASSET",
      "UNMARKED_SAMPLE_CONTACT",
      "UNMARKED_SAMPLE_LABEL",
    ])
      assert(
        result.issues.some((issue) => issue.code === code),
        code,
      );
    f.data.profile.resume.src = "assets/fixture.png";
    const mismatched = await auditContent(f.data, {
      publicRoot: f.publicRoot,
      sampleAssets: f.samples,
    });
    assert(
      mismatched.issues.some(
        (issue) => issue.code === "SCHEMA" || issue.code === "VIEWER_FORMAT",
      ),
    );
  } finally {
    await cleanFixture(f.directory);
  }
});

test("audit rejects lexical traversal and symlinks that leave public", async () => {
  const f = await fixture();
  try {
    assert.equal(
      isInside(f.publicRoot, path.join(f.directory, "public-other/file.png")),
      false,
    );
    f.data.profile.photo.src = "assets/../../outside.png";
    assert(
      (await auditContent(f.data, { publicRoot: f.publicRoot })).issues.some(
        (issue) => issue.code === "SCHEMA",
      ),
    );
    const outside = path.join(f.directory, "outside");
    await fs.mkdir(outside);
    await fs.writeFile(path.join(outside, "file.png"), "not public");
    // A directory junction works on Windows without requesting symlink privileges.
    await fs.symlink(
      outside,
      path.join(f.publicRoot, "assets", "escape"),
      process.platform === "win32" ? "junction" : "dir",
    );
    f.data.profile.photo.src = "assets/escape/file.png";
    const escaped = await auditContent(f.data, { publicRoot: f.publicRoot });
    assert(escaped.issues.some((issue) => issue.code === "PATH_ESCAPE"));
  } finally {
    await cleanFixture(f.directory);
  }
});

test("resume previews accept a PDF, an image, or an empty fallback without allowing unrelated media", async () => {
  const f = await fixture();
  try {
    await fs.writeFile(
      path.join(f.publicRoot, "assets", "resume.pdf"),
      "%PDF-1.7\nfixture",
    );
    for (const preview of ["assets/resume.pdf", "assets/fixture.png", ""]) {
      f.data.profile.resumePreview = preview;
      const result = await auditContent(f.data, {
        publicRoot: f.publicRoot,
        sampleAssets: f.samples,
      });
      assert.equal(
        result.issues.filter((issue) => issue.severity === "error").length,
        0,
        preview || "empty PDF fallback",
      );
    }
    f.data.profile.resumePreview = "assets/recording.mp4";
    const invalid = await auditContent(f.data, {
      publicRoot: f.publicRoot,
      sampleAssets: f.samples,
    });
    assert(invalid.issues.some((issue) => issue.code === "SCHEMA"));
  } finally {
    await cleanFixture(f.directory);
  }
});
