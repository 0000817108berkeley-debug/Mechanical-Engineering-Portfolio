# Kevin Yi — Mechanical Engineering Portfolio

A single-page engineering portfolio built with React, TypeScript, and Vite. The six primary sections are Summary, Work History, University Projects, Coursework, Fun Facts, and Contact, with editable Skills and additional custom sections. Developer Mode supports forms, inline text pencils, drag ordering, media uploads, and portable backups. Public visitors need no account.

The repository includes **clearly labeled sample content** alongside supplied information and replacement assets. Replace or hide the remaining illustrative descriptions, documents, and media before presenting them as personal work.

The public GitHub Pages address is [0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/](https://0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/). The separate [owner editor](https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site/?edit=1) provides sign-in, uploads, and permanent saves. The Pages build reads the saved content and media from that hosted service; visitors need no account. See [the QA record](docs/QA.md) for deployment status and verified behavior.

| Mode                    | Access to editing                              | Where Save changes writes                                            |
| ----------------------- | ---------------------------------------------- | -------------------------------------------------------------------- |
| Configured local preview | Developer Mode opens the same owner editor     | Hosted content shared with GitHub Pages                              |
| Offline/file-based local development | Developer Mode without the bridge configuration | `src/content/portfolio.json` and uploaded files in this repository |
| Hosted owner editor     | Owner password or registered passkey           | The live website's database and media storage                        |
| GitHub Pages bridge     | Developer Mode opens the separate owner editor | No writes from Pages; visible pages refresh from hosted saved content |
| Standalone static build | Public viewing only                            | No online save interface; content is bundled at build time           |

After **Save changes** in the owner editor, the configured local preview and public Pages site read the same saved content. Visible viewers check for updates every five seconds and refresh when you return to the tab. Content edits do not need a code edit, commit, or Pages redeployment. The repository's offline JSON is not rewritten by these saves: use **Export portfolio data** and **Import portfolio data** to transfer or back up content and referenced files. See [hosted editing and passkeys](docs/hosted-editing.md).

For everyday updates, you need only a browser: open the public website → **Developer Mode** → sign in → edit fields or use **Upload replacement** → **Save changes**. Wait for the saved confirmation, then use **Public website** to check the result. An open public or configured local view updates within about five seconds, or when you return to its tab. You do not need VS Code, Codex, or a running local development server to update the public site. Saved changes survive closing the browser; an unsaved draft does not.

After important updates, save first and choose **Export portfolio data** to keep a dated backup on your own computer. To restore, choose **Import portfolio data**, review the loaded draft, and **Save changes**. The [owner guide](docs/hosted-editing.md#keeping-the-site-available) explains the GitHub and hosted-service dependencies: content is stored persistently, but no provider or URL is guaranteed to remain available forever.

Future maintenance must preserve the owner's saved content, presentation settings, stable IDs, and referenced media. [AGENTS.md](AGENTS.md) records this standing instruction for development agents, including backups and compatibility verification before deployment. See [future website changes and your content](docs/hosted-editing.md#future-website-changes-and-your-content).

## Start locally

Install [Node.js](https://nodejs.org/) 22.13+ or 24 LTS, then run from this repository:

```powershell
npm.cmd install
npm.cmd run dev
```

Open **http://127.0.0.1:5173/**. Stop the server with `Ctrl+C`; restart it with `npm.cmd run dev`.

This workspace's shared preview uses `.env.development.local` with the public addresses in [.env.example](.env.example). On a fresh checkout, copy that example to `.env.development.local` before starting the server. It contains no credentials. The local page links to the published website; Developer Mode from either view opens the same signed-in owner editor, whose **Public website** and **Local preview** links open new tabs. The local server and an internet connection must be available for that local preview to work. Without this configuration, the development server uses the independent file-based editor described below.

The examples use `npm.cmd` so Windows PowerShell does not try to execute a restricted `npm.ps1` script. In macOS/Linux terminals, use `npm` instead. The Node runtime must be on the current terminal's `PATH`.

On this Windows workspace, a portable Node runtime may be present in the ignored `.local` directory. The helper detects it automatically:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1
```

If the portfolio is already running, the helper prints its URL and leaves it running. To restart this repository's server in the background without keeping a terminal open:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1 -Restart -Background
```

Use `-Stop` by itself to stop it. The helper verifies the process executable, command line, and recorded identity before stopping a listener on port 5173; it leaves unrelated applications alone. Background output is saved in `.local/dev-server.stdout.log` and `.local/dev-server.stderr.log`. `-WhatIf` previews start/stop actions.

An untracked server started with `npm.cmd run dev` may be refused because its working directory cannot be proven from its process arguments. Stop that foreground server with `Ctrl+C` in its original terminal, then start it with the helper. Sharing this workspace's portable Node executable with another repository does not establish server ownership.

The helper installs locked dependencies if `node_modules` is missing. Pass `-Install` to reinstall them when the server is stopped, or use `-Install -Restart` to reinstall and restart an existing verified portfolio server. The portable runtime is a local convenience and is not committed. After cloning on another computer, install Node normally. For a reproducible dependency installation after the lockfile exists, use `npm.cmd ci`.

To run build or test commands with the bundled runtime in the current PowerShell window:

```powershell
$portableNode = Get-ChildItem .local -Directory -Filter 'node-*-win-x64' | Select-Object -First 1
$env:Path = "$($portableNode.FullName);$env:Path"
```

## Make your first edit

1. Open **Developer Mode**, below the navigation bar. GitHub Pages and the configured local preview both open the same owner editor, where you sign in with your owner account.
2. Choose the relevant content category and edit its fields. For example, open **Summary** and replace the introduction.
3. Use **Edit text on page** for inline pencils, or **Preview public view** to review your draft without controls.
4. Return to the full editor and choose **Save changes**. The owner editor updates the shared live content. Use **Public website** or **Local preview** to check it; an already-open viewer updates automatically. The local link requires the development server to be running.

The editor supports text fields, file references, upload previews, external links, array insertion/removal/reordering, and individual-item visibility. Expand an array entry to use **Move up**, **Move down**, or **Remove**; choose **Add** to create an entry. **Upload replacement** appears next to file references. Each project has its own ordered list of optional content blocks. **Discard changes**, followed by **Discard unsaved changes**, restores the saved version. **Export portfolio data** and **Import portfolio data** provide a portable JSON archive containing content and referenced local assets; keep exported backups somewhere outside the build output. Import fills the draft: select **Save changes** to make it permanent. A raw `portfolio.json` file can also be imported when its referenced assets are already present.

Saved content and uploads persist across browser sessions. Unsaved changes remain drafts. Uploads are stored immediately as staged files; discarding a draft does not delete them. Exporting or importing an archive alone does not save or deploy it.

The optional **filesystem mode**, started without the bridge configuration, edits an independent repository snapshot. Its **Save changes** writes `src/content/portfolio.json`; those changes can be reviewed with `git diff` and do not update the live site. Direct JSON edits update a clean filesystem preview through Vite's hot reload. If an unsaved visual-editor draft is open when the file changes, the draft is preserved and a notice asks you to review the newer saved version. Discard restores that latest saved baseline. In either editor, closing the panel keeps the in-memory draft; save or discard before refreshing or leaving the page.

Filesystem-editor uploads go to `public/assets/uploads/`; owner-editor uploads use the same public asset references with files stored in the website's media bucket. Filenames are generated from the file contents. Both modes accept PNG, JPG, WebP, GIF, PDF, MP3, WAV, OGG, M4A, MP4, WebM, PPTX, GLB, GLTF, and WebVTT after checking filename, size, and basic file signatures. Individual files are limited to 20 MB; portable archives are limited to 60 MB of media and contain the referenced local assets. New SVG uploads are disabled; original bundled SVGs can round-trip in exports. For larger media, use appropriate HTTPS file references. Export archives retain HTTPS references rather than downloading those external files.

The static production build excludes editing and local save endpoints. The separate hosted build includes authenticated owner editing; it never exposes the local filesystem service.

### Text, ordering, and entry settings

- **Website text** includes section headings, side notes, viewer labels, and other interface copy. Search for the words you want to change, or clear a field to remove its visible text. Regular content fields and website labels have **Hide text**, **Text size (%)**, and **Reset style** controls. Text inside an uploaded image or PDF is replaced through its source file.
- **Edit text on page** places pencils beside visible text, including inside detail dialogs. Apply wording, hide/delete, or size changes to the draft. **Text recovery** restores hidden text and display overrides; ordinary cleared content remains in its content form.
- **Appearance → Cal and social icon scale** controls the Cal, LinkedIn, and GitHub marks together. The default is **1.7**, making them 70% larger than the original template.
- Use each entry's drag handle to reorder it with a mouse or touch. **Move up/down** remain available for keyboard use. Nested lists reorder independently; project years remain newest first and projects reorder within their year.
- Open **Section order** to drag entire page headings, including all main and custom sections. The page and navigation follow the same saved order. Skills defaults to immediately after Coursework and before Fun Facts.
- Work rows open their full details when clicked. **Do Not Expand** keeps a work experience, project, or course visible without opening a viewer; project navigation skips these entries.
- Each course has independent **Humanities**, **Core Technical**, and **Technical Elective** checkboxes. Choose one grade from **A+ through F, P, or NP**, or keep **Do not indicate grade** checked. Grades start unset; A grades use strong green and B grades lighter green.

See [text and ordering controls](docs/text-and-ordering.md) and [coursework and expansion controls](docs/coursework-and-expansion.md) for details. Preview, save, discard, and export/import include these settings.

## File organization

| Location                                                       | Purpose                                                                                       |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `src/content/portfolio.json`                                   | Independent filesystem-editor content and standalone build snapshot                          |
| `src/types.ts`                                                 | Content types and optional modular block definitions                                          |
| [src/sections/](src/sections)                                  | The six primary page sections                                                                 |
| [src/components/](src/components)                              | Shared viewers, media, galleries, navigation helpers, and display components                  |
| [src/hooks/usePortfolioData.ts](src/hooks/usePortfolioData.ts) | Saved content, unsaved drafts, and hot-reload synchronization                                 |
| `src/styles/theme.css`                                         | Centralized visual design variables                                                           |
| `src/editor/`                                                  | Visual editor, inline text tools, owner access UI, and storage adapters                       |
| [src/editor/storage.ts](src/editor/storage.ts)                 | Shared storage interface and local implementation                                             |
| [src/editor/hosted-storage.ts](src/editor/hosted-storage.ts)   | Authenticated live-site content and upload adapter                                            |
| [server/local-editor.ts](server/local-editor.ts)               | Local Vite middleware for validated repository writes                                         |
| [server/hosted.ts](server/hosted.ts)                           | Hosted content, media, and public-page Worker                                                 |
| [server/hosted-auth.ts](server/hosted-auth.ts)                 | Password/passkey sessions and owner authorization                                             |
| `drizzle/`                                                     | Hosted database schema migrations                                                             |
| [build/portfolio-head.ts](build/portfolio-head.ts)             | Profile-derived title, description, sharing metadata, and priority image preload hints        |
| [build/pdf-assets.ts](build/pdf-assets.ts)                     | Serves and emits installed PDF.js rendering resources without bundling them into the homepage |
| `public/assets/profile/`                                       | Portrait placeholder and future profile photographs                                           |
| `public/assets/logos/`                                         | Replaceable organization/university marks                                                     |
| `public/assets/resume/`                                        | Resume PDF and optional preview image                                                         |
| `public/assets/work/`                                          | Work-history supporting material                                                              |
| `public/assets/projects/<year>/`                               | Project covers, media, and documentation                                                      |
| `public/assets/coursework/`                                    | Course notes, reports, and presentation previews                                              |
| `public/assets/afrotc/`, `public/assets/nature/`               | Photographic galleries                                                                        |
| `public/assets/veterans-history/`, `public/assets/piano/`      | Feature-portfolio media                                                                       |
| `.github/workflows/deploy-pages.yml`                           | Manual-only GitHub Pages publishing workflow                                                  |

Use stable, unique `id` values when editing JSON directly. Store asset references as `assets/projects/2026/my-project/cover.jpg`, relative to `public/`, without a leading slash. This is essential for repository-based GitHub Pages URLs. Public assets are public files, so only include material you intend to share.

## Replace the resume and portrait

In **Summary**, expand the Resume fields and replace the resume file with your uploaded PDF or its relative path (`profile.resume.src` in JSON). Changing this PDF also updates **Resume preview (PDF or image)** (`profile.resumePreview`) automatically. Selecting a PDF in the preview field also sets it as the full resume document. The homepage renders its first page, preserves the page's proportions, and opens the full document when clicked. No separate image is required. You can still choose a custom preview image, or leave the preview blank to use the resume PDF. Update the resource title and turn off Placeholder content (`sample: false`) once the document is yours.

For a manual replacement in filesystem mode, put the PDF in `public/assets/resume/`, set `profile.resume.src` to its relative path, and either set `profile.resumePreview` to that same path or clear it. For the portrait, update `profile.photo.src`, its alt text, and optional caption. `position` accepts a CSS object-position such as `50% 35%` to adjust the crop without distorting the source. The expanded lightbox preserves the full photograph's aspect ratio.

## Add a university project

In Developer Mode, open **University Projects**, add an entry, and set its title, year, category, date, cover, overview, and optional course/team/contributions. Give manually authored entries a stable ID such as `thermal-fixture-2026`. Project order within each year follows the content order; years display newest first in both the grid and previous/next modal navigation.

Under **Project association**, choose a work experience, a semester/course entry, or a manual description for **Done in / for**. Linked choices use stable IDs, so renaming a role or class updates the displayed association. A removed or hidden linked item is not shown publicly; choose another entry or use manual text when needed.

Add only the content blocks you need:

| Block type        | Contents                                                                 |
| ----------------- | ------------------------------------------------------------------------ |
| `text`            | A heading and prose: overview, analysis, manufacturing, results, lessons |
| `list`            | Requirements, contributions, test plans, or other bullet lists           |
| `image`           | One diagram, rendering, or photograph                                    |
| `gallery`         | Multiple photos with captions and optional location/date                 |
| `document`        | PDF, image, or presentation resource                                     |
| `equation`        | A displayed engineering equation                                         |
| `video` / `audio` | Native browser media with playback controls                              |
| `model`           | A reserved integration block for a future interactive model/simulation   |

Duplicate the structure of the complete illustrative Spherical Wrist Robot example if useful, then replace every sample claim and reference with your own work. The data format does not require every subsection. Use `github` for an optional repository link; visitors see an external-link confirmation before leaving.

## Skills and custom sections

Open **Skills & custom sections** in Developer Mode. The initial Skills section is empty so it makes no claims about proficiency. Add an entry with a title, square thumbnail, description, and **How it was acquired / learned**. Add images, supporting documents, or optional content blocks for evidence and examples. Entries open into their own detail views unless **Do Not Expand** is checked.

Use the **Add** control below the section list to create another topic with the same flexible entry structure. Rename, hide, remove, or reorder sections and their entries; visible sections also appear in the main navigation. Use **Section order** to position them among all main page headings. Empty image fields show a neutral placeholder. See [skills and custom sections](docs/skills-and-custom-sections.md) for the complete workflow.

## Add coursework and documents

Each semester contains an ordered `courses` array. A course has a number, title, description, `planned` / `in progress` / `completed` status, optional instructor, and multiple resources. Add resources with a title, category, kind, and file path.

PDFs open in the integrated viewer with zoom and download controls. PNG/JPG documents open as images. Use categories such as Handwritten cheat sheets, Typed cheat sheets, Presentations, Project reports, Personal notes, and Reference sheets.

PDF text is selectable, landscape slides retain their original proportions, and multipage files have previous/next page controls and a page selector. Use **Fit to width** to reset zoom. The scrollable document region is keyboard accessible.

PDF.js character maps, standard fonts, image decoders, and color profiles are served locally during development and emitted under `dist/assets/pdfjs/` at build time. The browser downloads them only when a document needs them. They come from the locked PDF.js dependency; no external CDN or manual asset copying is required. The viewer does not execute embedded PDF scripts.

For PowerPoint, export a PDF preview and set the resource's `kind` to `pdf`, `src` to the PDF, and `original` to the `.pptx` file. Browsers cannot reliably display PowerPoint directly. A document preview opens above the course modal; closing it returns to the course and preserves its place.

## Add photographs, recordings, and videos

Edit the AFROTC and Nature galleries to add, remove, hide, or reorder photos. Use descriptive alt text and optional captions, dates, and locations. Set `sample: false` after replacing a sample with your own photograph. Gallery images expand with previous/next controls.

The Veterans History Project uses the same optional blocks as engineering projects, including interview audio/video and scanned documents. Piano performances support title, composer, date, description, and audio/video file references. Use broadly supported media such as MP3/WAV audio and MP4 (H.264) or WebM video. Controls are native browser playback controls; closing a modal unmounts its media and stops playback.

Video resources, project media blocks, and piano performances support an optional `captions` path to an English WebVTT (`.vtt`) file. An optional `transcript` field provides plain readable text beneath the media player for video or audio. Add these when replacing the synthetic demonstration recordings with spoken interviews or narrated demonstrations. Captions and transcripts are supplied by you; the site does not automatically transcribe recordings.

Use **Upload replacement** for PDFs and captions in the owner editor; filesystem mode can also use files placed under `public/assets/`. External HTTPS-hosted PDFs and caption files must permit cross-origin browser requests (CORS); ordinary external website links open through the link-preview modal instead of being embedded.

Keep covers and gallery thumbnails reasonably sized (typically 1200–1800 pixels on the long edge); use optimized JPEG/WebP files for photographs. Large recordings should be compressed before inclusion. Avoid adding confidential interview material or personal contact details without reviewing them.

## Theme and placeholder controls

`src/styles/theme.css` centralizes the theme variables at `:root`: backgrounds, text, accents, font families, borders/radius, content width, grid spacing, and animation duration. Change these variables first instead of overriding individual components. The design uses locally bundled Inter and IBM Plex Mono fonts, Lucide interface icons, and restrained transitions that respect reduced-motion preferences.

Set `settings.showPlaceholders` to `false` in the editor or JSON to suppress entries marked `sample: true`. The `hidden` flag suppresses a single item independently. After replacing a sample, remove its sample flag or set it to `false`. Review the remaining descriptions, links, contact information, asset paths, and logos before publishing; the toggle is a visibility control, not a tool for removing unused files from `public/assets`.

Some entries preserve a real title while their assets are still samples. After replacing those assets, also turn off the relevant **Cover image is a placeholder** (`coverSample`), **Organization logo is a placeholder** (`logoSample`), **University logo is a placeholder** (`universityLogoSample`), or **Social links are placeholders** (`linksSample`) switch. Otherwise the replacement stays hidden when placeholder display is disabled.

## Build and preview production

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run preview
```

The static production output is `dist/`. Preview normally runs at http://127.0.0.1:4173/. It offers public viewing without online editing. Vite's relative `base: './'` keeps generated script, font, worker, and media URLs compatible with a GitHub repository subpath. See the [Vite deployment guide](https://vite.dev/guide/static-deploy.html) for static hosting details.

`npm.cmd run build:hosted` produces `dist/client` and `dist/server` plus the hosting manifest and database migrations. It enables authenticated owner editing and requires the database, media bucket, site origin, and owner settings described in [hosted editing and deployment](docs/hosted-editing.md). Building these files does not publish them.

The page title, description, and Open Graph title/description are generated from the profile when Vite serves the HTML or builds the site. Priority image hints use the current resume-thumbnail and portrait references and honor their hidden/sample flags. The Pages workflow refreshes this static HTML metadata from the hosted saved profile during each deployment. Visible content refreshes automatically after an owner save; social-link previews and other crawlers that read only static HTML need another manual Pages deployment to receive newer metadata.

`npm.cmd test` exercises local API validation, restricted writes, and persistence across a real server restart. With Google Chrome installed, `npm.cmd run test:browser` exercises browser interactions and the five requested viewport widths. Point `PORTFOLIO_TEST_URL` at a separate disposable filesystem-mode development server without the bridge configuration; these editing tests expect repository fixtures, not the shared live preview. Screenshots and failure traces are written under ignored `test-results/`. Install Chrome or change the Playwright channel setting if you use a different browser for development.

Additional focused checks:

```powershell
npm.cmd run test:a11y
npm.cmd run test:production
npm.cmd run test:engines
npm.cmd run check:content
npm.cmd run test:content
npm.cmd run test:preservation
npm.cmd run test:sync
npm.cmd run test:workflow
npm.cmd run test:editing
npm.cmd run test:resume
npm.cmd run test:sections
npm.cmd run test:section-order
npm.cmd run test:inline
npm.cmd run test:media
npm.cmd run test:hosted
npm.cmd run test:pages
npm.cmd run test:live-sync
```

The accessibility suite checks the homepage and every viewer at desktop/mobile sizes using axe-core; automated checks supplement keyboard and visual review. The production suite builds the site and starts an ephemeral, loopback-only static host under `/Mechanical-Engineering-Portfolio/`. It verifies relative image/font/PDF-worker paths, the disabled administrator interface, and the absence of local editing code and endpoints. It stops this test host automatically. Content checks validate references and file confinement; the development server remains separate and available during testing.

The optional engine smoke suite checks Firefox and WebKit in addition to the default Chrome suite: install its browser binaries once with `npx.cmd playwright install firefox webkit`, then run `npm.cmd run test:engines` against the same disposable filesystem-mode server using `PORTFOLIO_TEST_URL`. It covers desktop/mobile navigation, native nested dialogs and focus restoration, PDF canvas/selectable text, local draft editing, and native media playback. WebKit tests approximate Safari's rendering engine; they are not a substitute for checking the final site on a physical iPhone.

`npm.cmd run test:preservation` checks compatibility with a frozen, fictional saved portfolio rather than regenerating the test data from the current template. Both `build` and `build:hosted` run it before producing deployment files. Preserve that fixture when changing the schema; add a lossless migration when needed.

`npm.cmd run test:sync` verifies clean-preview hot reload and preservation of unsaved drafts using an isolated temporary project. The browser suite also checks narrow 320-CSS-pixel reflow, keyboard confinement inside nested dialogs, and long PDFs with mixed page sizes; synthetic PDFs are generated in memory without changing your portfolio.

`npm.cmd run test:workflow` uses isolated browser fixtures for upload/Save/restart/archive recovery, delayed operations that preserve newer drafts, lazy-panel recovery, saved-baseline synchronization, and text-style storage. `test:inline` checks on-page pencils and text inside document/gallery viewers. These temporary projects and loopback servers do not alter the portfolio you are currently editing.

For a longer production check, `npm.cmd run test:stress:production` exercises owner imports, saves/discards, concurrent PDF previews, temporary worker failures, and media navigation for about 25 minutes in an isolated fixture. See [the endurance-test options and measurement limits](scripts/README.md#optional-production-endurance-check) before running it.

## GitHub Pages and permanent content edits

The included workflow runs **only when manually requested**, never on push. It publishes the public viewer at [the repository's Pages address](https://0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/). **Developer Mode** opens the [separate authenticated owner editor](https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site/?edit=1). Save there to persist content and uploads; open Pages and configured local viewers refresh automatically without a source-code change or another workflow run.

The workflow sets `VITE_PUBLIC_PORTFOLIO_ORIGIN` to the hosted service origin and `VITE_OWNER_EDITOR_URL` to its `/?edit=1` address. These are public URLs, not secrets. Pages fetches public content without credentials and uses the service's read-only media endpoint for uploaded files, PDFs, and downloads. Owner cookies, passwords, passkeys, uploads, and saves remain on the owner website. If the first content request fails, the viewer offers a retry. If a later refresh fails, it keeps the last verified snapshot and explains that updates are temporarily unavailable; it never substitutes bundled template content.

Before publishing a finished portfolio, run `npm.cmd run check:publish`. This read-only check requires placeholder display to be disabled and validates assets and placeholder labels. It deliberately fails in the initial sample-filled state. It does not delete sample files or fetch external assets; review those separately.

1. Review and replace/hide placeholders, run the checks above, then commit and push the desired files to GitHub.
2. In the GitHub repository, open **Settings → Pages** and choose **GitHub Actions** as the source.
3. Open **Actions → Deploy portfolio to GitHub Pages → Run workflow** and select the intended branch.
4. After the workflow completes, use the URL reported by the deployment. For this repository the expected URL is `https://0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/`.

The workflow installs locked dependencies, runs local-server/content tests and content validation, checks TypeScript, builds the Pages bridge, and uploads only `dist/`. It then fetches the saved public profile to update HTML metadata without changing repository content. A failed metadata fetch stops deployment. The generated scripts and styles retain Vite's relative `./` base for this repository subpath. See [GitHub's custom Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) for the deployment permissions and environment.

Source, layout, or functionality changes still require a commit, push, and manual workflow run. A plain `npm.cmd run build` without the bridge variables creates the standalone static viewer instead. To create the same Pages output locally in PowerShell:

```powershell
$env:VITE_PUBLIC_PORTFOLIO_ORIGIN = 'https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site'
$env:VITE_OWNER_EDITOR_URL = 'https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site/?edit=1'
npm.cmd run build
```

Clear these shell variables before making a standalone build. For independent filesystem development, also omit the bridge configuration from `.env.development.local` and restart the server. The production API allows the Pages origin and the configured local preview origins (`http://127.0.0.1:5173` and `http://localhost:5173`); unrelated origins or ports cannot read it. Use `npm.cmd run test:pages` or `npm.cmd run test:live-sync` to check the bridge with disposable fixtures.

## Hosted owner access

The [hosted owner editor](https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site/?edit=1) uses server-validated sessions for content writes and uploads. Select **Developer Mode**, sign in, and save edits to the live portfolio. **Account security → Add passkey** starts your device's fingerprint, face, PIN, or security-key prompt. Registration requires your action on the hosted owner address; a local virtual-authenticator test does not enroll your device.

After adding a passkey, use **Sign in with passkey** on that same website. Password sign-in remains available. **Account security → Sign out** ends the current session. Passwords, passkey private keys, and session credentials are not included in portfolio exports or repository content. See [hosted editing and passkeys](docs/hosted-editing.md) for backups, setup, and recovery guidance.

## Materials to provide next

- Final one-page resume PDF and a portrait photograph.
- Your preferred email, phone number, LinkedIn, GitHub, and optional YouTube URLs.
- Verified descriptions and accomplishments for each listed role; approved organization logos.
- Project dates, course associations, team members, personal contributions, CAD/rendering images, analysis, test results, reports, slides, and demonstration recordings.
- Actual course list and shareable notes/resources.
- Certifications/awards with dates, issuers, and supporting documents.
- AFROTC and nature photographs with captions; Veterans History Project materials and piano recordings.

The sample assets are replaceable layout demonstrations, not evidence of completed work. The hosted database and media bucket hold the live saved content shared by Pages and the configured local preview. The repository's filesystem snapshot is independent. Export regular archives; import one into the filesystem editor and save when you want that repository snapshot to match the live content.

For asset provenance, see [the asset inventory](public/assets/ASSETS.md). The optional Python tools that regenerate sample artwork/documents are documented in [scripts/README.md](scripts/README.md); ordinary editing and site development do not require Python. Regeneration requires an explicit reset flag because it replaces sample content.

Runtime library and font licenses are preserved in the [third-party notice inventory](public/assets/licenses/THIRD-PARTY-NOTICES.txt). Authentication and Worker runtime dependencies are covered by the [hosted notice inventory](public/assets/licenses/HOSTED-THIRD-PARTY-NOTICES.txt). Both are included in public build assets.
