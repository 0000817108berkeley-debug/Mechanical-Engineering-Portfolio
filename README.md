# Kevin Yi — Mechanical Engineering Portfolio

A personal portfolio with editable work, projects, coursework, Skills, photographs, and recordings. Visitors do not need an account.

| Open | Address |
| --- | --- |
| Public website | [GitHub Pages](https://0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/) |
| Owner editor | [Sign in and edit](https://kevin-yi-engineering-portfolio.jazzy-fox-6850.chatgpt.site/?edit=1) |
| Local preview | [http://127.0.0.1:5173/](http://127.0.0.1:5173/) — requires the local server |

## Everyday updates

1. Open the **owner editor**, or choose **Developer Mode** on the public website or configured local preview. Sign in with your password or registered passkey.
2. Choose a content category and edit its fields. Use **Upload replacement** beside a file field to add a document, photograph, or recording.
3. Choose **Preview public view** to inspect the draft, then **Return to editing**.
4. Choose **Save changes** and wait for the saved confirmation. **Public website** and **Local preview** open the corresponding views in new tabs.

The public site and configured local preview read the **same saved content**. Visible views check for updates every five seconds and refresh when you return to the tab. Content changes require no code edit, commit, or redeployment. You only need a browser to update the public site; a local server is optional.

**Drafts:** editing, previewing, and closing the editor panel do not save. An unsaved draft stays in that page's memory, so save before refreshing or leaving. **Discard changes → Discard unsaved changes** restores the latest saved version. If updates temporarily fail, the viewer retains its last verified snapshot with a status message and retry control.

## Text and section order

- **Edit text on page** adds pencils beside displayed HTML text, including inside detail dialogs. Edit, clear, hide, or resize text, then apply it to the draft. **Website text** provides searchable form controls; **Text recovery** restores hidden text and display overrides.
- **Section order** reorders every main or custom heading and its navigation link. Skills defaults to **Coursework → Skills → Fun Facts**. Drag handles support mouse/touch; **Move up/down** supports keyboard use.
- Entry handles reorder items within a list. **Skills & custom sections** adds new topics and entries. **Do Not Expand** keeps an entry visible without opening its detail viewer.

See [text and ordering](docs/text-and-ordering.md), [Skills and custom sections](docs/skills-and-custom-sections.md), and [course categories, grades, and expansion](docs/coursework-and-expansion.md).

## Resume, photographs, and other files

In **Summary**, upload your PDF into the Resume file field. Its first page becomes the homepage preview and clicking it opens the full document. Selecting a PDF in **Resume preview (PDF or image)** also sets the full resume; selecting an image there gives it a custom cover. No separate preview image is required.

Use **Upload replacement** for the portrait and other media. Review alt text, captions, and placeholder flags after replacing a sample. PDF viewers include zoom, page navigation, selectable text, and downloads. Words embedded inside a PDF or image must be changed in the source file, not with inline pencils.

Files are limited to **20 MB each**. Portable backups support **60 MB of referenced media**. [The content reference](docs/content-reference.md) covers accepted formats, project blocks, PowerPoint previews, captions/transcripts, photo sizing, and placeholder controls. Remaining samples are layout demonstrations, not claims about personal work.

## Back up, restore, and sign in

After important updates, **save first**, then choose **Export portfolio data** and keep a dated copy outside this repository's build output. The archive contains your current draft and referenced portfolio files; external HTTPS files remain links. To restore, choose **Import portfolio data**, review the draft, and **Save changes**. Import alone does not make it permanent.

In **Account security → Add passkey**, follow your device's fingerprint, face, PIN, or security-key prompt. Then use **Sign in with passkey** on the owner website. Password sign-in remains available; **Sign out** ends the session. Exports contain no passwords or passkey credentials.

[The owner guide](docs/hosted-editing.md) explains backup recovery, passkeys, hosting dependencies, and availability. Keep your own exports; no hosting provider or URL is guaranteed forever.

## Start the local preview

This workspace is configured to show the shared live content. For a fresh checkout, install [Node.js](https://nodejs.org/) **22.13+ or 24 LTS**, copy [.env.example](.env.example) to `.env.development.local`, and run:

```powershell
npm.cmd install
npm.cmd run dev
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/). The shared preview needs an internet connection. Stop the foreground server with `Ctrl+C`. Use `npm` instead of `npm.cmd` on macOS/Linux.

This Windows workspace can also use its portable Node runtime:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-dev.ps1
```

The helper prints the URL if the server is already running. See [development setup](docs/development.md#local-runtime-and-server) for background start/restart/stop, dependency installation, and troubleshooting.

**Optional filesystem mode** runs without the shared-preview configuration. It edits an independent `src/content/portfolio.json` and repository uploads; those saves do not change the live site. Hosted saves do not rewrite that file. Use a portable export/import when deliberately transferring content between modes. See [editing modes](docs/development.md#editing-modes).

## Preserve content during maintenance

Code and layout changes must preserve saved content, text styles, ordering, stable IDs, and referenced media. Back up current saved data before deployment or migration, and use disposable fixtures for editing tests. [AGENTS.md](AGENTS.md) records the standing preservation rules; [the owner guide](docs/hosted-editing.md#future-website-changes-and-your-content) explains what future changes should retain.

For development work, use [setup, builds, tests, and publishing](docs/development.md). [QA records](docs/QA.md) distinguish live verification from isolated tests. Source/layout changes require deployment; everyday saved content edits do not.

Asset sources are listed in [ASSETS.md](public/assets/ASSETS.md). [Library/font notices](public/assets/licenses/THIRD-PARTY-NOTICES.txt) and [hosted-runtime notices](public/assets/licenses/HOSTED-THIRD-PARTY-NOTICES.txt) are included in public build assets.
