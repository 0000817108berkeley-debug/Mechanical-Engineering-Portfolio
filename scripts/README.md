# Content checks and sample-asset generators

Normal website development uses `npm install` and `npm run dev`. Python is **not** required to view, edit, save, export, build, or deploy the portfolio.

## Read-only content checks

From the repository root:

```powershell
npm.cmd run check:content
npm.cmd run test:content
npm.cmd run check:publish
```

These Windows commands use `npm.cmd` to avoid PowerShell script-policy conflicts. Use `npm` in macOS/Linux terminals.

`check:content` validates the shared content schema, every local asset reference, asset existence, viewer/file-format compatibility, and known sample flags. It resolves symbolic links and rejects references that leave `public/`. Repeated references to the same asset are read and counted once. It does not modify content, contact external websites, start a server, or publish anything.

The default demonstration content passes `check:content` with a reminder that placeholder display is enabled. `check:publish` additionally requires `settings.showPlaceholders` to be false. It is a readiness aid, not a guarantee that every sentence or attachment has been reviewed. Hidden files still exist in `public/` and are copied to the production build; remove any file that should not be publicly accessible.

Use `npm run check:content -- --json` for a machine-readable report. Both check commands exit with code 1 on errors. Fix the indicated JSON field or replace the referenced file. HTTPS assets are reported but not fetched, so check their availability separately.

`sample-assets.json` contains SHA-256 fingerprints of the original demonstration assets, with their provenance category. The checker recognizes a sample even if the file is renamed. Replacing a sample with different personal media at the same filename does not inherit its sample status. The corresponding `sample`, `coverSample`, `logoSample`, `universityLogoSample`, or `linksSample` field should reflect the current content. `profile.resume.sample` also controls the resume preview. Never regenerate the fingerprint list from personal uploads; it is a baseline of the original examples, not an inventory of all current media.

The tests use isolated temporary directories and cover missing files, incorrectly marked samples, replacement files, content-format mismatches, publishing state, and symlink escapes.

## Optional production endurance check

Run this from the repository root with Node 22.13+ and the installed npm dependencies. It requires the locally installed Chrome used by the browser fixtures.

```powershell
# About 25 minutes: 50 cycles paced to at least 30 seconds each.
npm.cmd run test:stress:production -- --cycles=50 --period-ms=30000

# Quick functional preflight using the same production build and owner form.
npm.cmd run test:stress:production -- --cycles=5 --period-ms=0

# Isolate editor lifecycle and import behavior; collect GC measurements each cycle.
npm.cmd run test:stress:production -- --probe=open --cycles=6 --period-ms=0
npm.cmd run test:stress:production -- --probe=edit --cycles=6 --period-ms=0
npm.cmd run test:stress:production -- --probe=import --cycles=6 --period-ms=0
```

The runner copies application source into an ignored `.local/production-media-stress-*` directory and builds it once. Chrome loads those production files through browser-local request fulfillment, including a real authenticated hosted API backed by an isolated in-memory SQLite database and R2 adapter. No public website is contacted, and repository content, uploads, the running development preview, and deployed storage are unchanged. The owner credentials are generated for the fixture in memory.

Normal cycles import a complete draft through the actual editor, replace the resume PDF, exercise its thumbnail and full viewer concurrently, resize the viewer, navigate a gallery with reused IDs, then save or discard. Every fifth cycle saves into the fixture database; other cycles verify restoration of the last saved data. Periodic controlled 404 responses test both the native worker wrapper and raw PDF worker module, followed by successful reopening with the draft preserved.

`--cycles` accepts 1–100; `--period-ms` accepts 0–30000 and sets a minimum cycle duration, not a performance threshold. `--probe=open`, `edit`, or `import` selects a short diagnostic instead of the full media sequence. Each run prints its directory and source SHA-256 (excluding controlled fixture JSON), and retains `report.jsonl`, its copied source, and built assets. A failed assertion stops the run and records a screenshot and error.

To stop a production run cleanly, create an empty file named `STOP` inside the exact run directory printed by that process. The runner checks it before each bounded cycle, captures `stopped.heapsnapshot`, records a stopped result, and closes its browser and database. A stopped run is not a completed endurance pass.

Imports default to browser-native `File`/`DataTransfer` and ordinary input/change events through `locator.evaluate`. This exercises the application's normal import handler without a retained remote handle in the installed Playwright `setInputFiles` implementation. `--input-mode=payload` and `--input-mode=path` preserve that helper-based diagnostic; their detached-node growth must not be attributed to the application. Neither mode opens a system file chooser.

Measurements include forced-GC page JavaScript heap, DOM nodes, event listeners, visible element counts, and created/closed worker counts. A mounted PDF thumbnail legitimately retains one worker; a simultaneous document viewer temporarily needs another. These are local functional and lifetime measurements, not whole-browser RSS, all worker/native memory, network performance, or a claim that every production workload is leak-free. Compare warmed samples after editor/PDF modules have loaded.

For development/HMR behavior, the separate `node --import tsx scripts/stress-media.ts --cycles=60 --period-ms=26000` runner exercises source refreshes and dirty-draft preservation in a disposable Vite checkout. Its heap includes retained development module versions and is not directly comparable with production memory measurements.

### Recorded checks on December 16, 2026

The corrected production run completed **50/50 cycles in 25 minutes 3.84 seconds**, with 50 imports, 10 authenticated fixture saves, five simulated worker outages followed by recovery, and zero page errors. It used Chrome 158.0.8127.109 and frozen frontend SHA-256 `866591bfaf8a9c5e9e8345d07e379ce9d187c4880054161879e60b1a7d6731ea` (77 source files, excluding controlled JSON). Every warmed sample from cycle 5 through cycle 50 retained exactly **1,835 DOM nodes, 330 listeners, and 1,457 elements**. Page JavaScript heap was 8.857 MB at cycle 5 and 9.663 MB at cycle 50; the final three-second quiet sample was unchanged. One thumbnail worker remained while the page was open, the concurrent-viewer peak was two, and browser shutdown balanced all **124 created / 124 closed** workers. The source, build, and detailed report remain at `.local/production-media-stress-VJBpkx/report.jsonl`. These bounded local measurements do not establish whole-browser memory usage or rule out leaks in untested workloads.

The development run completed 60 cycles and 180 HMR updates in 26 minutes 5 seconds on frozen frontend SHA-256 `8170ca723790bc708af0849a10047d169ec1094dbefbb1f920cfe340c78141a4`. Its report is retained locally at `.local/media-stress-IsRCBi/report.jsonl`. All selected paths, media actions, and dirty-draft assertions passed. Warmed DOM/listener counts stayed close to their starting values (1,750/328 at cycle 12; 1,754/328 at the end), while page heap increased from 20.68 MB to 47.29 MB. This development build retained HMR module versions and predates the later owned-worker recovery change; it is not evidence of a production heap plateau.

A separate five-cycle production comparison measured the modal focus hint before and after changing its reference to `WeakRef`. Without another interaction after editor closure, forced-GC counts decreased by 718 DOM nodes and 247 listeners (6,153/1,812 before; 5,435/1,565 after). That bounded improvement is distinct from the cumulative import growth observed with the installed Playwright 1.66.0 `setInputFiles` helper. Six-cycle controls stayed flat for ordinary editor open/close and typing/discard; helper-based imports retained roughly one editor subtree per cycle with either an in-memory payload or a real file path. The same application's import handler, exercised with native `File` events, stayed flat at 1,826 nodes and 328 listeners. The helper-confounded 16-cycle soak was stopped and is not an endurance pass.

The comparison/control artifacts remain in `.local/production-media-stress-cbMCx4`, `6krFrq`, `WQOPIo`, `FIXm5S`, `fY43sM`, `Da9giv`, `Q6aEob`, `fSVotd`, and `xqwRfO` (each suffix is part of the same `production-media-stress-` directory prefix). These ignored directories are local evidence, not files shipped with the website.

## Recreate the demonstration assets

These generators are development utilities for the original examples. **Do not run the content reset after adding personal information unless you intend to replace it.** Keep a Git commit or export backup first.

Tested with Python 3.13. Create an isolated Python environment:

```powershell
python -m venv .local/assets-venv
.\.local\assets-venv\Scripts\python.exe -m pip install -r scripts/requirements-assets.txt
```

On macOS/Linux, use `.local/assets-venv/bin/python` instead of the Windows path below.

```powershell
# Explicitly resets src/content/portfolio.json and regenerates demo SVGs/audio.
# Downloads missing stock photographs from the sources listed in ASSETS.md.
.\.local\assets-venv\Scripts\python.exe scripts/generate-assets.py --reset-sample-content

# Recreates only the well-known sample PDF/PNG/PPTX/MP4 files.
.\.local\assets-venv\Scripts\python.exe scripts/generate-sample-documents.py
```

`generate-assets.py` uses Python's standard library. Its stock image downloads require internet access and retain existing files. `generate-sample-documents.py` uses:

- ReportLab for the PDFs.
- PyMuPDF to render PDF preview PNGs and verify extractable text.
- Pillow for the synthetic notes image and video frames.
- python-pptx for the editable sample slide deck.
- NumPy, imageio, and imageio-ffmpeg for the original H.264 motion graphic. The imageio-ffmpeg wheel supplies FFmpeg on supported platforms; no system FFmpeg is normally required. On other systems, install FFmpeg and set `IMAGEIO_FFMPEG_EXE` to its executable.

PDFs use built-in Helvetica/Courier faces. Illustrations prefer Windows Arial/Segoe Print, Linux DejaVu Sans, or macOS Arial, with a bundled Pillow fallback. Regenerated raster images may differ slightly across platforms. PDF timestamps and font rendering may also change file hashes. If you intentionally revise the original demonstration assets, update only their reviewed fingerprint entries in `sample-assets.json`; do not blindly hash personal replacements as samples.

The media is explicitly illustrative: the WAV is an original synthetic tone sequence, the MP4 is an original motion graphic, and neither is Kevin's performance or experimental evidence. Photo sources and licensing are listed in [the asset provenance file](../public/assets/ASSETS.md). No personal photograph is generated.

After generation, render-inspect the resume, notes, report, and presentation previews, run `npm run check:content`, and check the resulting diff before retaining the reset.
