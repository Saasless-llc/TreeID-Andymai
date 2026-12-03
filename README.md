# Tree ID

A web app that identifies a tree species from photos of leaves/needles, bark, flowers and fruit/seeds/cones, and saves each identification as a located record. Vite + vanilla TypeScript, Vitest.

**Read this first:** the bundled image library is 32 *synthetic, procedurally generated* placeholder images ("Synthetic species A–D"), not real trees. The app works end to end, but it cannot identify a real tree until a real, licensed, labelled library is added. R5 (80% top-1) cannot be shown without one.

## Run

```
npm install
npm run build     # builds dist/ and dist/sw.js (service worker)
npm test          # 51 tests
npm start         # serves dist/ at http://127.0.0.1:4173 (run build first)
npm run dev       # Vite dev server
npm run typecheck
npm run eval -- <folder>   # top-1 accuracy on <folder>/<species>/<tree>/<feature>.png (8-bit PNG only)
```

The camera and geolocation need a secure context; `localhost`/`127.0.0.1` counts.

## Adding real images

`npm run add-to-library -- --species "Bay Laurel" --feature leaves --file ./photo.jpg --author "Jane Doe" --license CC-BY-4.0 --source-url https://example.org/photo/123` (features: leaves, bark, flowers, fruit). It refuses other licences (NC/ND) and never downloads. Run `npm run build` afterwards so the service worker caches the new files. Candidate sources found by research: iNaturalist Open Data (filter to CC0/CC-BY), Wikimedia Commons, Pl@ntNet-300K (CC BY 4.0, 31.7 GB, too big to bundle). Nothing was downloaded in this build.

Matching is a dependency-free colour/edge histogram embedder with nearest-neighbour search behind an `Embedder` interface (`src/embed.ts`). A MobileNet/TF.js model can be swapped in there; none was added. Real accuracy would need a tree-specific model.

## Requirements status

Met in code and exercised by tests or a browser walk: R1, R3 (exact text, tested), R6, R7 (denied path only), R16, R22, R23, R24, R25, R26.
Met in code, not fully exercised: R21 (live viewfinder never run; file fallback walked), R19, R20 (Credits screen is an addition for attribution), R2 (classic features, not a learned model, on synthetic data).
Partly: R4 and R17 (service worker, manifest and icons are built and served, but offline use and install were never seen working: the in-app browser refused to register the worker; test in real Chrome, Safari, Firefox, Edge), R8 (notes and extra pictures before saving, notes editable later; pictures cannot be added to a saved record), R9 (responsive layout, not tried on phones/tablets), R18 (landmarks, labels, aria-live, focus management, contrast and target sizes by design; no axe or screen-reader audit).
Not met: R5.
Cut as per brief: R10–R15.

## Decisions on assumptions

- **A1** Offline = in the browser: no server matching; a hand-written service worker precaches the build and library. Not yet verified offline.
- **A2** Records live in the browser's IndexedDB on the device; no accounts or sync.
- **A3** Target WCAG 2.2 AA, designed for but not audited.
- **A4** If the camera is denied, missing, busy or the context is insecure, a clear message is shown and a file input (`accept=image/*`, `capture=environment`) is offered. If location fails, the record is saved with no location and a visible note.

## How this was built

Roles from the andymai-skills harness (researcher, engineer, gap-finder, reviewer, optimizer) were run as subagents from their definition files, not loaded as a plugin. Working notes: `notes/engineer-notes.md`.

## Live site

https://saasless-llc.github.io/TreeID-Andymai/ (a prototype: the image library is placeholder data, so it cannot identify real trees yet; see the in-app manual).
