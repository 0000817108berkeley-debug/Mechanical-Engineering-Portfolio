import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { within } from "./local-editor";
import type { PortfolioData } from "../src/types";
import { resolveResume } from "../src/resume";

test(
  "derived photos and resumes keep their exact text origins through duplicate IDs, navigation and source refresh",
  { timeout: 90_000 },
  async () => {
    const repository = process.cwd(),
      parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const directory = await fs.mkdtemp(path.join(parent, "derived-text-"));
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ViteDevServer | undefined;
    try {
      await fs.cp(path.join(repository, "src"), path.join(directory, "src"), {
        recursive: true,
      });
      const content = path.join(directory, "src/content/portfolio.json");
      const data = JSON.parse(
        await fs.readFile(content, "utf8"),
      ) as PortfolioData;
      data.textStyleVersion = 2;
      data.projects = ["first", "second"].map((id, index) => ({
        ...data.projects[0],
        id,
        title: `${id} project`,
        blocks: [
          {
            id: "shared-image",
            type: "image",
            title: index ? "Second image caption" : "First image caption",
            src: "assets/nature/forest.jpg",
            sample: false,
          },
        ],
      }));
      data.customSections = [
        {
          id: "custom",
          title: "Custom",
          description: "",
          entries: [
            {
              id: "shared-image",
              title: "Custom thumbnail title",
              thumbnail: "assets/nature/forest.jpg",
              thumbnailSample: false,
              description: "",
              acquiredHow: "",
              images: [],
              resources: [],
              blocks: [],
            },
          ],
        },
      ];
      data.profile.resume = {
        ...data.profile.resume,
        id: "shared-image",
        title: "Resolved resume title",
        category: "Resolved resume category",
        kind: "image",
        src: "assets/resume/sample-resume.png",
        sample: false,
      };
      data.profile.resumePreview = data.profile.resume.src;
      data.textStyles = [
        { id: "projects--first--blocks--shared-image--title", scale: 150 },
        { id: "projects--second--blocks--shared-image--title", scale: 200 },
        {
          id: "customSections--custom--entries--shared-image--title",
          scale: 125,
        },
        { id: "profile--resume--title", scale: 175 },
      ];
      const resolved = resolveResume(data.profile).resource;
      assert.equal(Object.getOwnPropertySymbols(resolved).length, 1);
      assert.deepEqual(JSON.parse(JSON.stringify(resolved)), {
        ...data.profile.resume,
      });
      await fs.writeFile(content, JSON.stringify(data));
      await fs.writeFile(
        path.join(directory, "index.html"),
        '<!doctype html><html><head><title>Derived text fixture</title></head><body><div id="root"></div><script type="module" src="/src/derived-main.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(directory, "src/derived-main.tsx"),
        'import { createRoot } from "react-dom/client"; import Fixture from "./derived-fixture"; createRoot(document.getElementById("root")!).render(<Fixture />);',
      );
      await fs.writeFile(
        path.join(directory, "src/derived-fixture.tsx"),
        `
import { useRef, useState } from "react";
import { TypographyProvider, FieldText } from "./text/Typography";
import { ProjectContentBlocks } from "./components/ProjectDetails";
import CustomEntryDetails from "./components/CustomEntryDetails";
import { Lightbox } from "./components/Lightbox";
import { Modal } from "./components/Modal";
import { resolveResume } from "./resume";
import { usePortfolioData } from "./hooks/usePortfolioData";
import source from "./content/portfolio.json";
import type { Photo, PortfolioData, Resource } from "./types";
import "./styles/theme.css";import "./styles/main.css";
export default function Fixture() {
 const { data, setData, acceptSaved } = usePortfolioData(source as PortfolioData);
 const [photos,setPhotos] = useState<Photo[]|null>(null), [index,setIndex]=useState(0), [document,setDocument]=useState<Resource|null>(null);
 const captured=useRef<Photo[]>([]);
 Object.assign(window,{derivedData:data,acceptDraft:()=>acceptSaved(data)});
 const open=(items:Photo[])=>{captured.current=[...captured.current,...items];setPhotos(captured.current);setIndex(captured.current.length-1)};
 return <TypographyProvider data={data} editing onChange={setData}>
  <output data-testid="first-title">{data.projects[0].blocks[0].title}</output><output data-testid="second-title">{data.projects[1].blocks[0].title}</output>
  {data.projects.map(project=><section key={project.id} data-project={project.id}><ProjectContentBlocks blocks={project.blocks} samples onDocument={()=>{}} onPhotos={open}/></section>)}
  <CustomEntryDetails entry={data.customSections![0].entries[0]} samples onDocument={()=>{}} onPhotos={open} onExternal={()=>{}} />
  <button onClick={()=>setDocument(resolveResume(data.profile).resource)}>Open resolved resume</button>
  {photos && <Lightbox photos={photos} index={index} onIndex={setIndex} onClose={()=>setPhotos(null)}/>}
  {document && <Modal title={<FieldText object={document} field="title"/>} onClose={()=>setDocument(null)}><FieldText object={document} field="category"/></Modal>}
 </TypographyProvider>
}
`,
      );
      server = await createServer({
        configFile: false,
        root: directory,
        cacheDir: path.join(directory, "node_modules/.vite"),
        publicDir: path.join(repository, "public"),
        plugins: [react()],
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0, fs: { allow: [repository] } },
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
      const caption = page.locator(".lightbox-caption p .portfolio-text");
      await page.locator('[data-project="first"] .block-image').click();
      await expect(caption).toHaveText("First image caption");
      await expect(caption).toHaveAttribute(
        "data-text-id",
        "projects--first--blocks--shared-image--title",
      );
      await expect(caption).toHaveAttribute("style", "font-size: 1.5em;");
      await page
        .locator(
          '[data-inline-text-id="projects--first--blocks--shared-image--title"]',
        )
        .first()
        .click();
      await page
        .getByRole("dialog", { name: "Edit displayed text", exact: true })
        .getByRole("textbox")
        .fill("First caption edited in its lightbox");
      await page
        .getByRole("button", { name: "Apply to draft", exact: true })
        .click();
      await expect(caption).toHaveText("First caption edited in its lightbox");
      await expect(page.getByTestId("first-title")).toHaveText(
        "First caption edited in its lightbox",
      );
      await expect(page.getByTestId("second-title")).toHaveText(
        "Second image caption",
      );
      await page.keyboard.press("Escape");
      await page.locator('[data-project="second"] .block-image').click();
      await expect(caption).toHaveText("Second image caption");
      await expect(caption).toHaveAttribute("style", "font-size: 2em;");
      await page.keyboard.press("ArrowLeft");
      await expect(caption).toHaveText("First caption edited in its lightbox");
      await expect(caption).toHaveAttribute("style", "font-size: 1.5em;");
      await page
        .locator(
          '[data-inline-text-id="projects--first--blocks--shared-image--title"]',
        )
        .first()
        .click();
      const captionEditor = page.getByRole("dialog", {
        name: "Edit displayed text",
        exact: true,
      });
      await captionEditor.getByRole("textbox").focus();
      await page.keyboard.press("ArrowRight");
      await expect(caption).toHaveText("First caption edited in its lightbox");
      await page.keyboard.press("ArrowLeft");
      await expect(caption).toHaveText("First caption edited in its lightbox");
      await page.keyboard.press("Escape");
      await expect(captionEditor).toHaveCount(0);
      await page
        .locator(".lightbox-stage img")
        .evaluate((element) =>
          element.setAttribute("data-photo-identity", "held-photo"),
        );
      const refreshed = await page.evaluate(() => {
        const state = window as unknown as {
          derivedData: PortfolioData;
          acceptDraft: () => void;
        };
        state.acceptDraft();
        return structuredClone(state.derivedData);
      });
      refreshed.projects[0].blocks[0].title =
        "First caption after source refresh";
      refreshed.textStyles!.find(
        (entry) => entry.id === "projects--first--blocks--shared-image--title",
      )!.scale = 160;
      await fs.writeFile(content, JSON.stringify(refreshed));
      await expect(caption).toHaveText("First caption after source refresh");
      await expect(caption).toHaveAttribute("style", "font-size: 1.6em;");
      await expect(page.locator(".lightbox-stage img")).toHaveAttribute(
        "data-photo-identity",
        "held-photo",
      );
      await page.keyboard.press("ArrowRight");
      await expect(caption).toHaveText("Second image caption");
      await page.keyboard.press("Escape");
      await page.locator(".custom-entry-cover").click();
      await expect(caption).toHaveText("Custom thumbnail title");
      await expect(caption).toHaveAttribute(
        "data-text-id",
        "customSections--custom--entries--shared-image--title",
      );
      await expect(caption).toHaveAttribute("style", "font-size: 1.25em;");
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Open resolved resume", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toHaveAccessibleName(
        "Resolved resume title",
      );
      await expect(
        page.locator('dialog h2 [data-text-id="profile--resume--title"]'),
      ).toHaveAttribute("style", "font-size: 1.75em;");
      await expect(
        page.locator('dialog [data-text-id="profile--resume--category"]'),
      ).toHaveText("Resolved resume category");
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await server?.close();
      assert(
        within(parent, directory) &&
          path.basename(directory).startsWith("derived-text-"),
      );
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
