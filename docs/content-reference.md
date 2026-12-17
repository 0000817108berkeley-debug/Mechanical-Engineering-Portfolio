# Portfolio content reference

Use [the everyday editing workflow](../README.md#everyday-updates) for sign-in, saves, and shared previews. This reference describes content fields and files; it does not require editing JSON manually.

## Forms, files, and portable archives

Expand an entry for **Move up**, **Move down**, and **Remove**; use **Add** to create one. Entries also support drag handles, optional fields, links, upload previews, and visibility settings. [Text and ordering](text-and-ordering.md) explains inline pencils, 25–400% text sizing, text recovery, and the introduction icon scale (default 1.7). [Coursework settings](coursework-and-expansion.md) covers independent categories, optional grades, and **Do Not Expand**.

**Upload replacement** accepts PNG, JPG, WebP, GIF, PDF, MP3, WAV, OGG, M4A, MP4, WebM, PPTX, GLB, GLTF, and WebVTT after filename, size, and basic signature checks. Files are limited to 20 MB. For logos and thumbnails, check **Use SVG for replacement**, choose **Upload replacement**, then **Save changes**. Uncheck it for a regular image. Switching the checkbox keeps the current file until you upload another one. Use static UTF-8 SVGs up to 2 MB with no scripts, embedded images, or external links. Uploads are staged immediately, so discarding a draft does not delete them. Filenames derive from file contents.

Owner uploads go to the hosted media bucket. Independent filesystem-editor uploads go to `public/assets/uploads/`. Both retain portable `assets/...` references. Archives include the current draft and referenced local portfolio assets, with a 60 MB media limit. External HTTPS assets remain links rather than downloaded copies. A raw `portfolio.json` can also be imported when its referenced files already exist. Import fills the draft; review and **Save changes** to keep it. See [backup and local-copy guidance](hosted-editing.md#portable-backups-and-local-copies).

When editing JSON deliberately, retain stable, unique IDs and use relative references such as `assets/projects/2026/my-project/cover.jpg`, without a leading slash. These resolve across repository-subpath Pages and hosted media. Files referenced by hidden content remain part of the portfolio. Only include material intended for public sharing.

## Resume and portrait

In **Summary**, replace the Resume file (`profile.resume.src`) with a PDF. The editor updates **Resume preview (PDF or image)** (`profile.resumePreview`) to match. Selecting a PDF in the preview field also sets the full document. The homepage renders its first page in proportion, and clicking opens the full viewer. A custom preview image is optional; an empty preview uses the document itself.

For a manual filesystem replacement, put the PDF under `public/assets/resume/`, use its relative path in `profile.resume.src`, and set the same preview path or clear it. Update the resource title and review its placeholder flag. For the portrait, update `profile.photo.src`, alt text, and optional caption. `position` accepts CSS object-position, such as `50% 35%`, to change the crop; the expanded lightbox retains the full photograph's proportions.

## University projects and associations

In **University Projects**, add the title, year, category, date, cover, overview, and optional course/team/contributions. Manually authored entries need stable IDs such as `thermal-fixture-2026`. Years display newest first; entry order within each year controls both the grid and Previous/Next project navigation.

Under **Project association**, select a work experience, semester/course, or manual description for **Done in / for**. Linked choices use stable IDs, so renaming a role or course updates its displayed label. Removed/hidden linked entries are not shown; choose another association or manual text when needed. An optional `github` link opens through the external-link confirmation.

Use only the blocks needed for that project; no subsection is mandatory:

| Block | Contents |
| --- | --- |
| `text` | Heading and prose: overview, analysis, manufacturing, results, or lessons. |
| `list` | Requirements, contributions, test plans, or other bullets. |
| `image` | One diagram, rendering, or photograph. |
| `gallery` | Multiple photos with captions and optional location/date. |
| `document` | PDF, image, or presentation resource. |
| `equation` | Displayed engineering equation. |
| `video` / `audio` | Native browser media playback. |
| `model` | Reserved block for a future model/simulation integration. |

The illustrative Spherical Wrist Robot entry demonstrates a complete structure. If using it as a starting point, replace every sample claim and reference with your own work.

## Skills, custom sections, and coursework

**Skills & custom sections** supports a title, square thumbnail, description, **How it was acquired / learned**, images, supporting materials, and optional blocks per entry. Initial Skills is empty so it invents no proficiency claims. Visible custom sections appear in page navigation; **Section order** positions them among the main headings. See [the custom-section guide](skills-and-custom-sections.md) for adding, hiding, removing, and reordering them.

Each semester has an ordered `courses` array. A course has a number, title, description, `planned` / `in progress` / `completed` status, optional instructor, and multiple resources. Give each resource a title, category, kind, and path. Useful categories include handwritten/typed cheat sheets, presentations, project reports, personal notes, and reference sheets. Category, grade, and expansion behavior are detailed in [the coursework guide](coursework-and-expansion.md).

## Documents and presentations

PDFs open with selectable text, zoom, downloads, Previous/Next controls, and a page selector. Landscape pages retain their proportions; **Fit to width** resets zoom. The scrollable document area is keyboard accessible. PNG/JPG documents use the image viewer. Closing a nested preview returns to its parent details and preserves position.

For PowerPoint, export a PDF preview: set resource `kind` to `pdf`, `src` to the PDF, and `original` to the `.pptx` download. Browsers cannot reliably display PowerPoint files directly. Words inside uploaded files are changed in the source document, not through HTML text controls. [PDF runtime details](development.md#build-and-preview) describe local auxiliary resources and script restrictions.

## Photographs, recordings, and captions

AFROTC and Nature galleries support adding, removing, hiding, and reordering photos, descriptive alt text, and optional captions/dates/locations. Expanded galleries have Previous/Next controls. Review sample flags after replacing demonstration photographs.

Veterans History Project uses the same optional project blocks, including interview audio/video and scanned documents. Piano performances support title, composer, date, description, and audio/video references. Prefer broadly supported media such as MP3/WAV and MP4 (H.264) or WebM. Playback controls are native to the browser; closing a modal unmounts its media and stops playback.

Videos, media blocks, and piano performances accept an optional English WebVTT `.vtt` `captions` path. `transcript` supplies readable plain text beneath audio/video. Supply these for spoken interviews and narrated demonstrations; the site does not automatically transcribe recordings.

Use **Upload replacement** for media and captions in the owner editor; filesystem mode can use files under `public/assets/`. External HTTPS PDFs/captions must allow cross-origin browser requests (CORS). Ordinary external website links use the link-preview confirmation rather than an embedded website.

Keep thumbnail/cover images reasonably sized—typically 1200–1800 pixels on the long edge—and use optimized JPEG/WebP for photographs. Compress large recordings before including them, or use appropriate HTTPS file references. Review confidential interview material and personal contact details before sharing.

## Placeholder visibility

`settings.showPlaceholders: false` suppresses entries marked `sample: true`. An entry's `hidden` flag works independently. After replacing samples, review descriptions, links, contact details, asset references, and flags. The visibility setting does not delete unused assets.

Some real titles still have illustrative assets. Review **Cover image is a placeholder** (`coverSample`), **Organization logo is a placeholder** (`logoSample`), **University logo is a placeholder** (`universityLogoSample`), and **Social links are placeholders** (`linksSample`). A replacement left marked as a sample stays hidden when sample display is off. Keep all referenced media, including hidden files, when maintaining the repository.

## Content review checklist

- Current resume PDF and portrait.
- Intended public email, phone, LinkedIn, GitHub, and optional YouTube links.
- Verified role descriptions/accomplishments and approved organization logos.
- Project dates, associations, team roles, contributions, CAD/renderings, analysis, tests, reports, slides, and demonstrations.
- Actual coursework and shareable notes/resources.
- Certifications/awards with dates, issuers, and supporting evidence.
- AFROTC/nature captions, Veterans History materials, and piano recordings.

This is a review checklist, not an assertion that any supplied content is missing. Sample assets demonstrate layout, not completed personal work.

## Repository asset directories

These organize the independent filesystem snapshot and bundled assets. New hosted uploads use the media bucket, not a local-folder write.

| Directory under `public/assets/` | Purpose |
| --- | --- |
| `profile/` | Portraits and profile images. |
| `logos/` | Organization/university marks. |
| `resume/` | Resume documents and optional cover images. |
| `work/` | Work-history supporting material. |
| `projects/<year>/` | Project covers, media, and documentation. |
| `coursework/` | Notes, reports, and presentation previews. |
| `afrotc/`, `nature/` | Photographic galleries. |
| `veterans-history/`, `piano/` | Feature media. |
| `uploads/` | Files uploaded through the filesystem editor. |

See [asset provenance](../public/assets/ASSETS.md), [library/font notices](../public/assets/licenses/THIRD-PARTY-NOTICES.txt), and [hosted-runtime notices](../public/assets/licenses/HOSTED-THIRD-PARTY-NOTICES.txt). [Optional sample generators](../scripts/README.md) require an explicit reset flag and can replace demonstration content; they are not needed for ordinary editing.
