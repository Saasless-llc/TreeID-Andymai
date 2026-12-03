# Engineer notes: Tree ID

## What was built

Vite + vanilla TypeScript single-page app, Vitest tests, devDependencies only (vite, vitest, typescript, fake-indexeddb).

- `src/embed.ts`: `Embedder` interface (`embed(image) -> Float32Array`) and the dependency-free `histogramEmbedder` (HSV colour histogram, 108 bins, plus Sobel edge-orientation x magnitude histogram, 25 bins; each part L2-normalised). The upgrade path is a MobileNet/TF.js embedder behind the same interface, with model files precached by the service worker. No model was downloaded.
- `src/match.ts`: `buildIndex` (subtracts the library mean vector), `identify` (cosine nearest neighbour per feature, best image per species, clamped to 0..1; species score is the mean over the features provided; ties break alphabetically). Overall confidence is the top species' mean per-feature match.
- `src/format.ts`: the R3 text exactly: `Most likely species: X. Overall confidence: N%`, then `Match on <feature>: N%` in the order the photos were captured.
- `src/library.ts`: manifest types and validation, plus the licence allowlist (CC0 / CC-BY / CC-BY-SA, any version; NC/ND refused).
- `src/camera.ts`: getUserMedia (rear camera), error to reason/message mapping, `stopStream`. `src/geo.ts`: geolocation with a 10 s timeout plus a backstop timer; never rejects. `src/records.ts`: IndexedDB record store (on device only, A2).
- `src/main.ts`, `index.html`, `src/styles.css`: the UI. `src/browser-image.ts`: canvas helpers and the library loader.
- `src/sw-template.js` + plugin in `vite.config.ts`: emits `dist/sw.js` with a precache list of every built asset plus everything in `public/` (library, icons, manifest). Cache name is a content hash. `public/manifest.webmanifest` + PNG icons 192/512.
- `public/library/`: 32 SYNTHETIC procedurally generated PNGs (4 "Synthetic species A-D" x 4 features x 2), CC0, marked `synthetic: true`. They do not depict or identify real trees.
- `scripts/generate-seed.mjs` (regenerates the synthetic set and icons), `scripts/add-to-library.mjs` (adds a local file with metadata; refuses other licences; never downloads), `scripts/eval.mjs` (top-1 accuracy), `scripts/lib/png.mjs` (minimal PNG codec, 8-bit non-interlaced only), `scripts/lib/synthetic.mjs`.
- Embeddings are not precomputed: the browser embeds the library on first load and caches it in memory. So add-to-library has nothing to recompute; rebuild to update the SW precache list.

## UI flow

Identify screen: 4 feature cards (buttons, no "Take photo" button). Card -> camera screen with live viewfinder and Capture / Cancel; tracks stop on leaving the screen and on pagehide. If the camera is insecure/unsupported/denied/missing/busy: a role=alert message plus a file input (`accept=image/*`, `capture=environment`) (A4). After capture: Results screen with scaled thumbnails at top, R3 text in an aria-live region, "Add or retake a photo", notes, additional pictures, "Save record". Re-capture re-runs identification (stale runs are discarded). Save gets GPS (null + visible note on failure) and writes to IndexedDB; then "Start a new tree" appears. Records and Credits (from the manifest) screens. Focus moves to each screen's heading on screen change.

## R-id status (my belief)

| R | Status | Evidence |
|---|---|---|
| R1 | Done | 4 cards, any combination; browser walk captured bark then leaves |
| R2 | Done (pipeline) | histogram embedder + nearest neighbour; "AI" is classic features, not a learned model |
| R3 | Done | exact strings tested in `test/match.test.ts`; seen in browser walk |
| R4 | Built, not verified in a browser | SW + precache emitted; the Browser pane refused SW registration ("unknown error when fetching the script") although `sw.js` serves 200. Needs a check in real Chrome/Firefox/Safari |
| R5 | Not shown | synthetic held-out top-1 = 100% (`npm run eval`), meaningless for real trees. Needs a real licensed labelled library and test folder |
| R6 | Done | single "Save record" button; record seen in Records list |
| R7 | Done | geolocation with 10 s timeout; denial path seen in browser walk (note shown) and tested |
| R8 | Mostly | notes and additional pictures before saving; notes editable later from Records; pictures cannot be added to a saved record |
| R9 | Assumed | responsive layout, native controls; not tested on phones/tablets |
| R10-R15 | Cut | nothing built |
| R16 | Done | no payments |
| R17 | Partly | manifest + icons + SW; installability and offline not verified in a real browser |
| R18 | Partly | landmarks, labels, alt text, aria-live, focus management, visible focus, 44px targets, reduced-motion, contrast chosen >= 4.5:1; no screen-reader or axe audit run |
| R19 | Done (inferred) | system font, native controls, no vendor design system |
| R20 | Done (inferred) | white, no decorative elements. Credits screen added for CC-BY attribution |
| R21 | Done (camera unverified) | camera blocked in Browser pane; fallback path walked |
| R22 | Done | cards have no "Take photo" button |
| R23 | Done | identification runs automatically after capture |
| R24 | Done | thumbnails at top of Results |
| R25 | Done | card shows captured image (seen: 2 card images) |
| R26 | Done | second capture updated scores (100% -> 96% overall, leaves 92% added) |

## Assumptions

- Result lines follow capture order (the brief's example lists bark before leaves).
- Per-feature match = clamped cosine on mean-centred embeddings; overall = mean of the top species' per-feature matches.
- A feature the library has no images for scores 0.
- Photos are stored as JPEG data URLs (max 1024 px) rather than Blobs.
- `npm start` = `vite preview` on http://127.0.0.1:4173 after `npm run build`.

## Ran vs only written

Ran: `npm install` (38 packages, 0 vulnerabilities); `npm run build` (succeeds, Node 26.14, Windows); `npm test` (3 files, 49 tests passed); `npx tsc --noEmit` (src only, clean); a mutation of an R3 expected string made the suite fail, then restored; `npm run eval` (synthetic 40/40); `npm start` + curl (/, sw.js, manifest, library 200); add-to-library CLI refused CC-BY-NC (exit 1); browser walk in the Claude Browser pane (fallback file input, identify, re-identify, save with location denied, records list).

## Review fixes (round 2)

1. Saving the same tree twice no longer duplicates: `savedRecord` {id, createdAt} is kept after the first save, later saves call `store.update`, and `resetTree` clears it. Verified in the browser: record count 1 -> 2 across two saves; status "Record saved." then "Record updated.".
2. `runIdentification` clears `resultLines`/species at the start and disables Save until the current run finishes; onSave leaves Save disabled if a re-run started meanwhile.
3. Additional pictures are read one file at a time; failures are listed by file name in the error.
4. The record's species comes from the kept `Identification` (`resultSpecies`), not a regex over the display text.
5. `add-to-library.mjs`: the source must be a regular file (`statSync().isFile()`); `parseArgs` (now exported) rejects a missing value, a value starting with `--`, and stray arguments. Two tests added.
6. R8: each record in the Records list has a labelled Notes textarea and a "Save notes" button (`store.update`). Verified in the browser: edited note persisted after re-rendering the list. Adding pictures to a saved record is still not possible.

Re-ran: `npm run build` (ok), `npm test` (3 files, 51 passed), `npm run typecheck` (exit 0).

Only written, not exercised: live camera viewfinder and Capture button, successful GPS fix, service worker install/offline, home-screen install, Safari/Firefox/Edge.

## Optimizer pass

Simplify-only pass over src/, scripts/, test/. The code was already compact, with no dead code or meaningful duplication found. One change: made five exports that nothing outside their own module uses into module-private (`toRgba`, `GEO_TIMEOUT_MS`, `COLOR_SIZE`, `TEXTURE_SIZE`, `isSafeRelativePath`). R3 text, manifest schema and tests are untouched. After the change: `npm run build` ok, `npm test` 3 files / 51 passed, `npm run typecheck` ok.
