# Hosted editing, passkeys, and backups

The public portfolio is live at [GitHub Pages](https://0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/). Editing takes place in the separate [owner editor](https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site/?edit=1). A live save and fresh public-page check confirmed persistent revision 2, preserving the existing content. This guide describes permanent content saves, personal passkey registration, and backups. See the [current deployment and verification record](QA.md#2026-12-16-shared-preview-release-and-live-verification), including shared local/cloud content, whole-section ordering, and links that retain editor drafts. Earlier live checks also cover PDF viewing, range delivery, downloads, and owner-editor handoff. Public visitors need no account.

## Sign in and edit

1. Open **Developer Mode** on the public Pages website or configured [local preview](http://127.0.0.1:5173/), or open the [owner editor](https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site/?edit=1) directly. Both viewers use the same authenticated editor and saved content.
2. Enter the owner username and password, or choose **Sign in with passkey** after registering a passkey.
3. Edit content in the full forms, choose **Edit text on page** for inline pencils, or use **Upload replacement** beside a file field for a new PDF, image, or recording.
4. Use **Preview public view** to inspect the draft, then return to editing and select **Save changes**. Wait for the saved confirmation before closing the page.
5. The public and local viewers pick up the saved result automatically while visible, normally within five seconds, or immediately when returning to the tab. Visitors need no account.

Hosted **Save changes** updates the live portfolio's database. GitHub Pages and the configured local preview read this saved content and its media through public read-only endpoints. A content edit does not require a source-code edit, GitHub push, or Pages deployment. Open visible viewers check for changes every five seconds; inactive tabs refresh when you return. Uploads are stored immediately, but the new file reference becomes part of saved content only after you save the draft. Unsaved drafts are not broadcast to the public views.

Routine updates require only your browser and owner sign-in. VS Code, Codex, and the local development server are not needed. Saved content remains available after you close the editor or browser; **Save changes** stores it on the service rather than just in the current page.

Pages and the configured local page are viewers; the hosted editor retains owner sign-in, uploads, and saves. Public requests omit credentials, and neither viewer receives owner session cookies. If initial content cannot load, the viewer offers Retry instead of showing an old bundled portfolio. A later refresh failure keeps the last verified saved view and displays a refresh notice; reconnect or retry to get current content. Keep the hosted service and media storage active even though the public address is on GitHub.

The local page's **View published site** link opens GitHub Pages. Inside the signed-in editor, **Public website** and **Local preview** open separate tabs, keeping the editor and its draft open. The local link refers to this computer and requires its local server to be running. The hosted editor itself does not poll over your draft; revision checks prevent another session's save from being silently overwritten.

Closing the editor or entering preview keeps the current in-memory draft. Refreshing or leaving the page can lose unsaved edits. **Discard changes** restores the saved baseline; it does not delete uploaded files that were staged during the draft. If another tab has already saved a newer revision, saving is refused: export your draft first, then reload and review the latest saved content before merging changes.

## Future website changes and your content

Saved portfolio information and presentation settings are stored separately from the application code. Normal website rebuilds and deployments retain them, including text edits, formatting, hidden entries, ordering, icon scale, coursework settings, custom sections, and media references.

The repository's [preservation instructions](../AGENTS.md) apply to future development work. They require a fresh backup before deployment or data migration, preservation of existing fields and text/item IDs, continued availability of referenced media, and compatibility checks before release. Changes to the data format must migrate existing values rather than reset them to the template. Both production build commands run `test:preservation`, which checks a frozen saved-data fixture independently of the current template; a failure stops the build.

Use **Save changes** and wait for its confirmation before handing the site over for an update. An unsaved draft is still held in the current browser session; editor tabs, search queries, and open/closed form panels are temporary interface state. **Export portfolio data** provides an additional portable copy of your content and settings. You do not need to repeat the preservation instruction in each request made in this repository.

## Add your passkey

1. Sign in with your owner password on the hosted owner editor address.
2. Open **Account security** and choose **Add passkey**.
3. Complete the device prompt using its available fingerprint, face recognition, PIN, or security key.
4. Wait for the confirmation that the passkey was added.

Registration needs your action on your device. It cannot be completed automatically on your behalf. The virtual authenticator used during testing is not your passkey and does not enroll a real device.

On a later visit, choose **Sign in with passkey**. You can add another supported device through **Account security**, and password sign-in remains available when a passkey cannot be used. **Sign out** ends the current browser session.

Passkeys are tied to the website's hostname. Register them on `kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site`, where owner sign-in takes place; the public GitHub hostname does not register or use owner passkeys. A passkey created on a temporary or local address is not a substitute for this registration. The portfolio stores the public credential needed to verify sign-in; the private credential remains with the authenticator.

## Portable backups and local copies

To back up the live version: **Save changes** → wait for confirmation → **Export portfolio data** → keep the downloaded archive with a date in its filename, outside this repository or hosting service. Keep another copy in storage you control.

To restore: sign in → **Import portfolio data** → select your archive → review the draft and media → **Save changes** → refresh the public website. Import alone does not replace the public saved version, so you can review or discard it first.

**Export portfolio data** downloads a JSON archive of the current draft, text styling, ordering, custom sections, and referenced local media. Save a copy outside the build directory. Exports can include unsaved draft edits, so save first when you want a backup of the exact live version.

**Import portfolio data** loads an archive into the draft and restores its media references. Review it, then choose **Save changes** to make it permanent. A raw `portfolio.json` can also be imported when its referenced assets are already available on the destination.

The same archive format transfers content between local Developer Mode and the hosted site. Online changes do not automatically update `src/content/portfolio.json`; import a hosted export into the local editor and save when you want a matching repository copy. Local changes do not automatically replace the hosted database; import and save them on the hosted site when ready.

Archives contain portfolio data and assets, not passwords, passkey credentials, or browser sessions. HTTPS links remain links; their remote contents are not downloaded into the archive. The portable media limit is **60 MB total**, with **20 MB per file**. Original bundled SVG assets can round-trip, while new SVG uploads are not accepted. Larger externally hosted media remain external references.

## Keeping the site available

The intended public address stays the same while the GitHub account/repository names and Pages configuration remain in place. Keep access to the GitHub account and leave this repository's Pages deployment enabled. GitHub hosts the public interface; the separate hosted service supplies the saved content, uploaded media, and authenticated owner editor. Both must remain active for the complete site to work.

Keep access to your owner password or registered passkey and to the hosting account/settings used to manage the service. Provider availability, account status, storage limits, and future service changes still apply; this implementation does not guarantee perpetual hosting. Routine content edits are self-service, while changing the hosting provider, public address, or application features may require deployment maintenance. Portable exports let you retain your content and media independently and restore them to a compatible deployment.

## Deployment configuration

The application has two build targets, with an optional public-data bridge for the static viewer:

| Command                                                   | Output                                             | Editing behavior                                                            |
| --------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------- |
| `npm.cmd run build`                                       | `dist/`                                            | Static public viewer; no online editing                                     |
| `npm.cmd run build` with the Pages bridge variables below | `dist/`                                            | Public viewer of hosted saved content; Developer Mode links to owner editor |
| `npm.cmd run build:hosted`                                | `dist/client`, `dist/server`, and hosting metadata | Authenticated owner editing through the Worker                              |

The manual `.github/workflows/deploy-pages.yml` sets these public build variables:

| Variable                       | Value                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------- |
| `VITE_PUBLIC_PORTFOLIO_ORIGIN` | `https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site`         |
| `VITE_OWNER_EDITOR_URL`        | `https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site/?edit=1` |
| `VITE_PUBLIC_SITE_URL`         | `https://0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/` |
| `VITE_LOCAL_PREVIEW_URL`       | `http://127.0.0.1:5173/` |

The hosted backend sets `PUBLIC_SITE_ORIGIN` to the exact allowed public origin, `https://0000817108berkeley-debug.github.io`. This permits credential-free reads of `/api/portfolio` and `/api/public-assets/assets/...`; it does not permit cross-origin owner sign-in or writes. Media requests support range delivery for PDF/audio/video, and downloads use the read-only endpoint with `?download=1`.

`PUBLIC_PREVIEW_ORIGINS` additionally allows `http://127.0.0.1:5173,http://localhost:5173`, as an exact comma-separated loopback allowlist. It grants only the same anonymous reads, including conditional ETag requests; it does not grant authentication or write access. Copy the public values in `.env.example` to ignored `.env.development.local` to enable the shared local viewer. The hosted build supplies default public/local link addresses, which can be overridden with the two corresponding `VITE_` variables above. These variables must never contain credentials.

Pushes never trigger deployment. After a source or layout change, run **Actions → Deploy portfolio to GitHub Pages → Run workflow** on the intended branch. The workflow fetches the current saved profile to refresh the generated HTML title/description and image hints without modifying `src/content/portfolio.json`. Ordinary content saves appear on a fresh public visit immediately; static HTML metadata used by social previews updates on the next manual Pages deployment.

Building does not publish either target. The hosted build uses the bindings declared in `.openai/hosting.json`: `DB` for the content/account database and `BUCKET` for uploaded media. `ASSETS` serves the bundled scripts, styles, fonts, and other files. Apply the numbered SQL migrations in `drizzle/` in order; later migrations extend the existing database without rewriting an applied migration.

The hosted build embeds its generated HTML template in the Worker and removes only `dist/client/index.html`. The hosting service serves matching static assets before invoking the Worker, so leaving that file in the asset directory would bypass fresh database content. Document requests instead reach the Worker, which reads the saved portfolio, updates page metadata, and injects escaped JSON for the client. Hosted asset URLs use the absolute `/` base; the separate static build retains its relative base for repository subpaths. This delivery path was verified on the published site.

The hosted deployment must configure `SITE_ORIGIN` to the owner website's exact origin, plus `OWNER_USERNAME` and the bcrypt `OWNER_PASSWORD_HASH`. `PUBLIC_SITE_ORIGIN` is a separate setting for allowed public Pages reads. Configure owner values through the hosting service's secret/settings mechanism; no real password is included in the repository or this guide. Credentials must not be placed in the frontend build variables. The client feature flag only selects the hosted interface; authorization is checked by the server on save, upload, and account operations.

For a disposable local Workers preview, use a matching `http://localhost:<port>` origin when testing passkeys. A literal `127.0.0.1` passkey relying-party domain is rejected by the browser. Use HTTPS for the published site, and keep `SITE_ORIGIN` aligned with its final address.

Once the hosted database contains saved content, rebuilding the client does not synchronize or replace that content with the repository JSON. Use the editor's import/save workflow for an intentional content transfer. Keep portable backups alongside the hosting provider's database and media backups.

Large portfolios use unique private `portfolio-data/*.json` objects while the database stores their revision-checked pointer. Migration `0002` queues a replaced object in the same database transaction and retains it for at least 24 hours. Each later successful owner save attempts at most four due cleanup jobs. The current object and uploaded media are protected; failed housekeeping preserves its retry job and does not invalidate a committed save. This cleanup does not scan for historical objects created before the queue existed, and it runs only when the owner saves.

An earlier native version 5 was checked on 2026-12-16 at desktop and mobile sizes: saved revision 1 arrived in the HTML, the uploaded resume and public detail/navigation controls worked, and a locally simulated worker failure recovered after reopening. Separate owner checks verified sign-in, restored sessions, editor/inline editing availability, rejection of anonymous updates, and sign-out without saving content. Migration `0002`'s cleanup table had been verified in version 4. See [the historical QA record](QA.md#2026-12-16-published-version-5-checks) for that scope and artifacts; the current Pages/version 8 result is linked above. A personal passkey has not been registered; use **Account security → Add passkey** on your own device when ready.
