# Kevin Yi — Mechanical Engineering Portfolio

A single-page engineering portfolio built with React, TypeScript, and Vite. The six primary sections are Summary, Work History, University Projects, Coursework, Fun Facts, and Contact. Content lives in structured JSON, media lives in `public/assets`, and local Developer Mode saves back to the repository. Public visitors need no account.

This first iteration contains **clearly labeled sample content**. The provided name, education, work-history entries, and three project titles are retained; illustrative technical descriptions, documents, media, and unspecified entries are placeholders. Nothing has been published.

## Start locally

Install [Node.js](https://nodejs.org/) 22.13+ or 24 LTS, then run from this repository:

```powershell
npm install
npm run dev
```

Open **http://127.0.0.1:5173/**. Stop the server with `Ctrl+C`; restart it with `npm run dev`.

On this Windows workspace, a portable Node runtime may be present in the ignored `.local` directory. The helper detects it automatically:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1
```

The helper installs locked dependencies if `node_modules` is missing. Pass `-Install` to reinstall them. The portable runtime is a local convenience and is not committed. After cloning on another computer, install Node normally. For a reproducible dependency installation after the lockfile exists, use `npm ci`.

## Make your first edit

1. Start the development server and select **Developer Mode**, below the navigation bar.
2. Choose the relevant content category and edit its fields. For example, open Profile and replace the introduction.
3. Use **Preview public view** to review your draft without editing controls.
4. Use **Save changes** to write the validated draft to `src/content/portfolio.json`.

The editor supports text fields, file references, upload previews, external links, array insertion/removal/reordering, and individual-item visibility. Expand an array entry to use **Move up**, **Move down**, or **Remove**; choose **Add** to create an entry. **Upload replacement** appears next to file references. Each project has its own ordered list of optional content blocks. **Discard changes**, followed by **Discard unsaved changes**, restores the saved version. **Export portfolio data** and **Import portfolio data** provide a portable JSON archive containing content and referenced local assets; keep exported backups somewhere outside the build output. Import fills the draft: select **Save changes** to make it permanent. A raw `portfolio.json` file can also be imported when its referenced assets are already present.

Saved data and uploaded assets persist on disk across browser and development-server restarts. Unsaved changes are drafts. Uploads are written immediately as staged asset files; discarding a draft does not delete these files. Review `git diff` and commit the content and asset changes when ready. Export/import and saving do not publish the website.

Uploads are restricted to `public/assets/uploads/`, with generated content-based filenames. The local service accepts PNG, JPG, WebP, GIF, PDF, MP3, WAV, OGG, M4A, MP4, WebM, PPTX, GLB, and GLTF after checking filename, size, and basic file signatures. Individual files are limited to 20 MB; portable archives are limited to 60 MB of media and contain the referenced local assets. New SVG uploads are disabled; the original repository SVGs can round-trip in exports. For larger media, maintain files manually or use appropriate HTTPS file references. Export archives retain HTTPS references rather than downloading those external files.

The public production build has no local save endpoints or local editor. Its administrator interface explains that online editing is not configured.

## File organization

| Location | Purpose |
| --- | --- |
| `src/content/portfolio.json` | All editable portfolio content, grouped by category |
| `src/types.ts` | Content types and optional modular block definitions |
| `src/editor/` | Development-only visual editor and persistence adapter |
| `server/` | Local Vite middleware for validation and restricted disk writes |
| `public/assets/profile/` | Portrait placeholder and future profile photographs |
| `public/assets/logos/` | Replaceable organization/university marks |
| `public/assets/resume/` | Resume PDF and thumbnail |
| `public/assets/work/` | Work-history supporting material |
| `public/assets/projects/<year>/` | Project covers, media, and documentation |
| `public/assets/coursework/` | Course notes, reports, and presentation previews |
| `public/assets/afrotc/`, `public/assets/nature/` | Photographic galleries |
| `public/assets/veterans-history/`, `public/assets/piano/` | Feature-portfolio media |
| `.github/workflows/deploy-pages.yml` | Manual-only GitHub Pages publishing workflow |

Use stable, unique `id` values when editing JSON directly. Store asset references as `assets/projects/2026/my-project/cover.jpg`, relative to `public/`, without a leading slash. This is essential for repository-based GitHub Pages URLs. Public assets are public files, so only include material you intend to share.

## Replace the resume and portrait

In Profile, replace `resume.src` with the uploaded PDF or a relative path to your one-page PDF. Replace `resumePreview` with a matching portrait preview image. The preview should use US Letter proportions (8.5:11). Update the resource title and set `sample` to `false` once the document is yours.

For a manual replacement, put both files in `public/assets/resume/`, then update their references in `profile`. For the portrait, update `profile.photo.src`, its alt text, and optional caption. `position` accepts a CSS object-position such as `50% 35%` to adjust the crop without distorting the source. The expanded lightbox preserves the full photograph's aspect ratio.

## Add a university project

In Developer Mode, open Projects, add an entry, and set its title, year, category, date, cover, overview, and optional course/team/contributions. Give manually authored entries a stable ID such as `thermal-fixture-2026`. Project order within each year follows the content order; years display newest first.

Add only the content blocks you need:

| Block type | Contents |
| --- | --- |
| `text` | A heading and prose: overview, analysis, manufacturing, results, lessons |
| `list` | Requirements, contributions, test plans, or other bullet lists |
| `image` | One diagram, rendering, or photograph |
| `gallery` | Multiple photos with captions and optional location/date |
| `document` | PDF, image, or presentation resource |
| `equation` | A displayed engineering equation |
| `video` / `audio` | Native browser media with playback controls |
| `model` | A reserved integration block for a future interactive model/simulation |

Duplicate the structure of the complete illustrative Spherical Wrist Robot example if useful, then replace every sample claim and reference with your own work. The data format does not require every subsection. Use `github` for an optional repository link; visitors see an external-link confirmation before leaving.

## Add coursework and documents

Each semester contains an ordered `courses` array. A course has a number, title, description, `planned` / `in progress` / `completed` status, optional instructor, and multiple resources. Add resources with a title, category, kind, and file path.

PDFs open in the integrated viewer with zoom and download controls. PNG/JPG documents open as images. Use categories such as Handwritten cheat sheets, Typed cheat sheets, Presentations, Project reports, Personal notes, and Reference sheets.

For PowerPoint, export a PDF preview and set the resource's `kind` to `pdf`, `src` to the PDF, and `original` to the `.pptx` file. Browsers cannot reliably display PowerPoint directly. A document preview opens above the course modal; closing it returns to the course and preserves its place.

## Add photographs, recordings, and videos

Edit the AFROTC and Nature galleries to add, remove, hide, or reorder photos. Use descriptive alt text and optional captions, dates, and locations. Set `sample: false` after replacing a sample with your own photograph. Gallery images expand with previous/next controls.

The Veterans History Project uses the same optional blocks as engineering projects, including interview audio/video and scanned documents. Piano performances support title, composer, date, description, and audio/video file references. Use broadly supported media such as MP3/WAV audio and MP4 (H.264) or WebM video. Controls are native browser playback controls; closing a modal unmounts its media and stops playback.

Keep covers and gallery thumbnails reasonably sized (typically 1200–1800 pixels on the long edge); use optimized JPEG/WebP files for photographs. Large recordings should be compressed before inclusion. Avoid adding confidential interview material or personal contact details without reviewing them.

## Theme and placeholder controls

The main stylesheet centralizes the theme variables at `:root`: backgrounds, text, accents, font families, borders/radius, content width, grid spacing, and animation duration. Change these variables first instead of overriding individual components. The design uses locally bundled Inter and IBM Plex Mono fonts, Lucide interface icons, and restrained transitions that respect reduced-motion preferences.

Set `settings.showPlaceholders` to `false` in the editor or JSON to suppress entries marked `sample: true`. The `hidden` flag suppresses a single item independently. After replacing a sample, remove its sample flag or set it to `false`. Review the remaining descriptions, links, contact information, asset paths, and logos before publishing; the toggle is a visibility control, not a tool for removing unused files from `public/assets`.

## Build and preview production

```powershell
npm run typecheck
npm test
npm run build
npm run preview
```

The production output is `dist/`. Preview normally runs at http://127.0.0.1:4173/. It intentionally does not offer local editing. Vite's relative `base: './'` keeps generated script, font, worker, and media URLs compatible with a GitHub repository subpath. See the [Vite deployment guide](https://vite.dev/guide/static-deploy.html) for hosting details.

`npm test` exercises local API validation, restricted writes, and persistence across a real server restart. With the development server running and Google Chrome installed, `npm run test:browser` exercises browser interactions and the five requested viewport widths. Screenshots and failure traces are written under ignored `test-results/`. You can override the browser-test URL with the `PORTFOLIO_TEST_URL` environment variable. Install Chrome or change the Playwright channel setting if you use a different browser for development.

## Publish to GitHub Pages when ready

The included workflow runs **only when manually requested**, never on push. Nothing in local editing, saving, exporting, or building deploys the portfolio.

1. Review and replace/hide placeholders, run the checks above, then commit and push the desired files to GitHub.
2. In the GitHub repository, open **Settings → Pages** and choose **GitHub Actions** as the source.
3. Open **Actions → Deploy portfolio to GitHub Pages → Run workflow** and select the intended branch.
4. After the workflow completes, use the URL reported by the deployment. For this repository the expected URL is `https://0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/`.

The workflow installs locked dependencies, checks TypeScript, builds the static site, and uploads only `dist/`. Use `npm run preview` to check the public build before manually triggering deployment. No accounts, paid services, or backend infrastructure are required for public viewing.

## Future authenticated online editing

The local persistence adapter is the boundary for a later secure service. To add Supabase or another backend, replace that adapter with authenticated content/storage calls, enforce ownership on the server (for example, row-level security), validate both data and uploads server-side, and publish approved content through a trusted build process.

Do not enable the local filesystem middleware on a public host. Do not substitute a frontend password check for authentication or place service-role keys in browser code. The production administrator form remains disabled until a real authentication/storage adapter is configured. No credentials are included in this project.

## Materials to provide next

- Final one-page resume PDF and a portrait photograph.
- Your preferred email, phone number, LinkedIn, GitHub, and optional YouTube URLs.
- Verified descriptions and accomplishments for each listed role; approved organization logos.
- Project dates, course associations, team members, personal contributions, CAD/rendering images, analysis, test results, reports, slides, and demonstration recordings.
- Actual course list and shareable notes/resources.
- Certifications/awards with dates, issuers, and supporting documents.
- AFROTC and nature photographs with captions; Veterans History Project materials and piano recordings.

The sample assets are replaceable layout demonstrations, not evidence of completed work. This repository remains the permanent content source until a future backend is configured.
