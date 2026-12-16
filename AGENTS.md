# Preserve the owner's portfolio

The owner is actively populating this website. Treat saved content and Developer Mode presentation settings as user data, not a disposable template. Future requests to change layout, features, performance, or bugs must preserve that data unless the user specifically requests a content change. This instruction applies to the whole repository.

## Authoritative content

- The public GitHub Pages site reads the latest saved snapshot from the hosted owner service's `/api/portfolio`. The service stores the complete snapshot in its existing database/media bucket. Read [docs/hosted-editing.md](docs/hosted-editing.md) for the public and owner addresses and the backup format.
- `src/content/portfolio.json` and `public/assets/uploads/` hold local-editor content. They may differ from the live site. Never deploy or import the repository template over newer hosted content as part of ordinary feature work.
- The configured local preview uses the same hosted saved content as GitHub Pages, through `.env.development.local`. Developer Mode in either viewer opens the same authenticated owner editor. Preserve this shared-content configuration; unconfigured/offline filesystem editing is a separate mode, not a second synchronized content store.
- Preserve all saved fields: projects, work, coursework, grades/categories, associations, expansion/visibility flags, Skills/custom sections, order, copy overrides, intentional empty text, text styles, icon scale, media, and file references. Empty strings, `false`, and zero can be deliberate values; do not replace them with defaults merely because they are falsy.
- Preserve existing item IDs, Website text keys, and text-style target IDs. Renaming a field or component must not disconnect the owner's edited text, formatting, links, or associations.
- A successful **Save changes** persists content. Unsaved drafts and transient editor navigation/search state are different. Do not refresh, close, or discard the owner's active editor to test a change; use an isolated test session.

## Before deployment or data migration

1. Capture a fresh dated backup of the latest saved data and its referenced media, using the existing portable export format or equivalent read-only backup. Include the saved revision and a file inventory/checksums. Keep backups outside tracked source, for example under ignored `.local/backups/`, and retain originals. If local content is also affected, back up the current local JSON and media too. Never commit credentials or private backups.
2. Check the latest live snapshot against the proposed schema/renderer, not just the repository's template. Use copies for validation, migration, and tests. Keep the existing portable archive import/export format compatible, or provide an explicit lossless migration with tests.
3. Keep schema changes additive where possible. New fields should have backward-compatible defaults. Renamed or restructured fields require a migration that preserves their values and associated text-style/media references. Do not silently strip unrecognized fields to make an older save pass validation.
4. Preserve the original saved-data compatibility fixture used by `npm run test:preservation`. Do not update it to match a new schema just to make tests pass. Keep the old fixture and test its lossless migration when a migration is necessary.
5. Preserve all uploaded files and all bundled `public/assets/` files referenced by saved content, including hidden entries and original SVGs needed for archive restoration. A file being absent from local JSON does not prove it is unused online. Check references against the candidate build and existing hosted media before deleting, renaming, or replacing assets. Do not run sample-asset generators over personal assets.
6. Keep the existing hosting project, database, bucket, owner origin, authentication configuration, and passkey records. A normal code deployment must not recreate, reset, reseed, truncate, or switch those stores. Any necessary storage move must retain the data and references before switching traffic.
7. After deployment, confirm the latest saved data/settings and referenced media still load and remain editable. Account for the owner saving concurrently: a newer revision is not grounds to restore an older backup. Keep revision-conflict protections; never force an overwrite or automatically roll back a newer save.

These protections do not require another permission question for ordinary authorized maintenance. Complete backups and verification as part of the work. A request to change website code is not a request to replace portfolio content.

## Verification and scope

Use disposable fixtures for save/upload/import/delete tests, never the live portfolio. Prefer read-only checks in production. Run `npm run test:preservation` for schema, storage, rendering, or deployment changes, plus the existing tests relevant to the changed behavior. Documentation-only changes do not need a website redeployment.

Do not reset unrelated working-tree changes or overwrite an in-progress local edit. Keep source code changes separate from content changes in review and commit only the intended work.
