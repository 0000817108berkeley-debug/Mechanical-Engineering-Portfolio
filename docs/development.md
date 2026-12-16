# Development, testing, and publishing

For everyday content changes, use the [owner workflow in the README](../README.md#everyday-updates). This guide covers the React, TypeScript, and Vite repository. Follow [AGENTS.md](../AGENTS.md) before changing saved-data handling or deploying: retain current content, stable IDs, text styles, media, and the existing hosted stores.

## Editing modes

| Mode | Content source and editing |
| --- | --- |
| Configured local preview | Reads the hosted snapshot; Developer Mode opens the owner website. |
| GitHub Pages bridge | Reads the same hosted snapshot and media without credentials; editing opens the owner website. |
| Hosted owner editor | Authenticated saves and uploads go to the live database and media bucket. |
| Filesystem development | Without the bridge configuration, Developer Mode writes `src/content/portfolio.json` and `public/assets/uploads/`. |
| Standalone static build | Bundles repository content at build time; excludes editing and local save endpoints. |

The shared preview configuration is in [`.env.example`](../.env.example); copy it to ignored `.env.development.local` on a fresh checkout. It contains public URLs, not credentials. `VITE_PUBLIC_PORTFOLIO_ORIGIN` selects the public read API, `VITE_OWNER_EDITOR_URL` selects the editor, and `VITE_PUBLIC_SITE_URL` / `VITE_LOCAL_PREVIEW_URL` set the cross-page links. The hosted build has separate authentication/storage bindings; see [hosted deployment configuration](hosted-editing.md#deployment-configuration).

For an independent filesystem session, omit the bridge configuration from `.env.development.local` and clear any equivalent shell variables before restarting Vite. This does not synchronize or replace live content. Filesystem saves can be reviewed with `git diff`. Direct JSON changes hot-reload a clean preview; an unsaved editor draft is preserved with a conflict notice, and Discard restores the latest saved baseline. Portable export/import transfers content and referenced files between modes when explicitly requested.

## Local runtime and server

Install Node.js 22.13+ or 24 LTS and follow [Start the local preview](../README.md#start-the-local-preview). Node must be on the terminal's `PATH`. Windows examples use `npm.cmd` to avoid PowerShell's restricted `npm.ps1`; use `npm` on macOS/Linux. After the lockfile exists, use `npm.cmd ci` for a reproducible dependency installation.

The Windows helper detects a portable runtime under ignored `.local/`:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1 -Restart -Background
```

If the server is already running, the first command prints its URL without restarting it. The second restarts a verified repository server in the background. Use `-Stop` by itself to stop it; `-WhatIf` previews the action. Logs are `.local/dev-server.stdout.log` and `.local/dev-server.stderr.log`.

Before stopping port 5173, the helper checks the executable, command line, and recorded process identity. An untracked `npm.cmd run dev` server may be refused because its working directory cannot be proven; stop it with `Ctrl+C` in its original terminal, then use the helper. Sharing this workspace's Node executable with another repository does not establish ownership.

Missing `node_modules` triggers installation of locked dependencies. `-Install` reinstalls dependencies while stopped; `-Install -Restart` reinstalls and restarts a verified server. The portable runtime is a local convenience, not committed source; install Node normally on another computer.

To use that runtime for build/test commands in the current PowerShell terminal:

```powershell
$portableNode = Get-ChildItem .local -Directory -Filter 'node-*-win-x64' | Select-Object -First 1
$env:Path = "$($portableNode.FullName);$env:Path"
```

## Build and preview

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run preview
```

Without bridge variables, `build` creates a standalone static viewer in `dist/`. Preview normally uses `http://127.0.0.1:4173/`. Vite's relative `base: './'` keeps scripts, fonts, workers, and media compatible with a GitHub repository subpath. See [Vite static deployment](https://vite.dev/guide/static-deploy.html).

`npm.cmd run build:hosted` creates `dist/client`, `dist/server`, the hosting manifest, and database migrations. It includes authenticated owner editing but never the local filesystem service. Building does not publish. Configure the database, media bucket, site origin, and owner access through the [hosted guide](hosted-editing.md#deployment-configuration).

HTML title, description, Open Graph fields, and priority image hints are derived from profile content and its hidden/sample flags. The Pages workflow refreshes static metadata from the hosted profile during deployment. Visible content refreshes after an owner save; crawlers that only read static HTML need a new Pages deployment for updated sharing metadata.

PDF.js character maps, standard fonts, image decoders, and color profiles come from the locked dependency. They are served locally in development and emitted under `dist/assets/pdfjs/`, then downloaded only when needed. No external CDN or manual copying is required; the viewer does not execute embedded PDF scripts.

## Tests and content checks

Run editing tests against **disposable fixtures**, never an active owner session or live content. `test:browser`, `test:a11y`, and `test:engines` automatically copy `src/` and `public/` into a temporary project, start a filesystem-mode Vite server at `http://127.0.0.1:5186` without bridge variables, then stop it and remove that fixture after the suite. They need no main server and leave the shared preview on port 5173 untouched. Node-based focused suites also create their own temporary projects/servers.

For an existing disposable server, set `PORTFOLIO_TEST_URL` to its HTTP `127.0.0.1` or `localhost` URL; you then own that server's lifecycle. The override rejects port 5173, external origins, credentials, query strings, and fragments. Do not use it for the shared preview or owner website.

`npm.cmd run test:browser` uses installed Google Chrome and covers interactions, the five requested viewport widths, narrow 320-CSS-pixel reflow, nested-dialog keyboard confinement, and mixed-page-size PDFs. Change the Playwright channel if using another browser. Screenshots and failure traces go to ignored `test-results/`.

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

| Check | Scope |
| --- | --- |
| `npm.cmd test` | Local API validation, confined writes, and real server-restart persistence. |
| `test:a11y` | axe-core checks on homepage/viewers at desktop/mobile sizes; supplement with keyboard and visual review. |
| `test:production` | Builds, starts/stops a separate loopback static host under `/Mechanical-Engineering-Portfolio/`, checks relative assets and exclusion of local editing. |
| `check:content`, `test:content` | References, asset confinement, and content-checker behavior; do not modify content. |
| `test:preservation` | Frozen fictional saved-data compatibility and persistence. Both build commands run this guard. Preserve the original fixture; add a lossless migration when necessary. |
| `test:sync` | Clean-preview hot reload, unsaved drafts, and stable text IDs in isolated projects. |
| `test:workflow` | Upload/save/restart/archive recovery, delayed-operation protection, lazy-panel recovery, baselines, and text-style storage. |
| `test:editing`, `test:section-order` | Forms, entry/page ordering, typography, coursework flags, expansion, and responsive text layout. |
| `test:inline`, `test:media`, `test:resume` | On-page text tools, nested viewers, media lifecycle, and PDF recovery; synthetic files do not change portfolio assets. |
| `test:sections` | Custom sections and project associations. |
| `test:hosted`, `test:pages`, `test:live-sync` | Owner storage/authentication, public bridge/media, automatic refresh, and isolated failure/recovery. |

Install the additional engines with `npx.cmd playwright install firefox webkit`, then run `npm.cmd run test:engines`; it starts its disposable server automatically. It covers navigation, nested dialogs/focus return, PDF canvas/selectable text, local drafts, and native media. WebKit approximates Safari's engine; it does not replace a physical iPhone check.

`npm.cmd run test:stress:production` runs about 25 minutes of isolated owner import/save/discard, concurrent PDF previews, worker failures, and media navigation. Read [endurance-test options and measurement limits](../scripts/README.md#optional-production-endurance-check) first. [QA records](QA.md) distinguish dated live checks from fixture results; do not add historical counts together.

## Publish code changes to GitHub Pages

Content saves need no deployment. Source, layout, and feature changes require a commit, push, and manual workflow run. The [Pages workflow](../.github/workflows/deploy-pages.yml) runs **only when manually requested**, never on push.

Before publishing finished repository content, run `npm.cmd run check:publish`. This read-only check requires placeholder display off and validates assets/sample labels. It fails while visible samples remain; it does not delete files or fetch external assets. Check the current live snapshot separately under the [preservation rules](../AGENTS.md).

1. Review changes and run the relevant checks, then commit and push the intended source files.
2. In the repository, set **Settings → Pages → Source** to **GitHub Actions**.
3. Open **Actions → Deploy portfolio to GitHub Pages → Run workflow** and select the intended branch.
4. Check the deployment URL: `https://0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/`.

The workflow installs locked dependencies, runs local API/content validation and TypeScript checks, builds the public bridge, and uploads only `dist/`. It fetches the saved public profile for metadata without writing repository content; a failed metadata request stops deployment. See [GitHub custom Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) for permissions and the deployment environment.

To build the Pages bridge locally in PowerShell:

```powershell
$env:VITE_PUBLIC_PORTFOLIO_ORIGIN = 'https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site'
$env:VITE_OWNER_EDITOR_URL = 'https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site/?edit=1'
$env:VITE_PUBLIC_SITE_URL = 'https://0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/'
$env:VITE_LOCAL_PREVIEW_URL = 'http://127.0.0.1:5173/'
npm.cmd run build
```

These URLs are public configuration. Clear the shell variables for a standalone build. Public reads omit credentials; owner cookies, uploads, and writes stay on the owner origin. Production permits the Pages origin and configured local preview origins `http://127.0.0.1:5173` / `http://localhost:5173`; other origins or ports cannot read the API. Use `test:pages` or `test:live-sync` for isolated bridge testing.

## Source map and styling

| Location | Purpose |
| --- | --- |
| `src/content/portfolio.json` | Independent filesystem-editor/standalone snapshot. |
| [`src/types.ts`](../src/types.ts) | Content types and optional blocks. |
| [`src/sections/`](../src/sections/) | Main and custom page sections. |
| [`src/components/`](../src/components/) | Viewers, galleries, navigation, and display components. |
| [`src/hooks/usePortfolioData.ts`](../src/hooks/usePortfolioData.ts) | Saved baseline, drafts, and hot-reload synchronization. |
| [`src/styles/theme.css`](../src/styles/theme.css) | Theme variables at `:root`. |
| [`src/editor/`](../src/editor/) | Forms, inline editing, owner access, and storage adapters. |
| [`src/editor/storage.ts`](../src/editor/storage.ts) | Storage interface and filesystem adapter. |
| [`src/editor/hosted-storage.ts`](../src/editor/hosted-storage.ts) | Authenticated live content/upload adapter. |
| [`server/local-editor.ts`](../server/local-editor.ts) | Vite middleware for validated repository writes. |
| [`server/hosted.ts`](../server/hosted.ts) | Hosted content/media/public-page Worker. |
| [`server/hosted-auth.ts`](../server/hosted-auth.ts) | Password/passkey sessions and authorization. |
| [`drizzle/`](../drizzle/) | Database migrations. |
| [`build/portfolio-head.ts`](../build/portfolio-head.ts) | Profile-derived HTML metadata and preload hints. |
| [`build/pdf-assets.ts`](../build/pdf-assets.ts) | Lazy PDF.js resource serving/emission. |

Adjust centralized backgrounds, text, accents, fonts, borders/radius, widths, grid spacing, and animation variables before overriding individual components. The design uses bundled Inter and IBM Plex Mono, Lucide icons, and transitions that respect reduced-motion preferences.

Asset directories and content fields are in [the content reference](content-reference.md). [Sample-generation tools](../scripts/README.md) are optional and require an explicit reset flag because they replace demonstration content; ordinary editing/development does not require Python. Do not run them over personal assets.
