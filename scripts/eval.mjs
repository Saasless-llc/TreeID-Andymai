// Measures top-1 accuracy of the matcher against the library in public/library.
//
//   npm run eval                 held-out SYNTHETIC samples (pipeline check only)
//   npm run eval -- <folder>     a labelled folder laid out as
//                                <folder>/<species name>/<tree id>/<feature>.png
//                                where <feature> is leaves, bark, flowers or fruit.
//
// R5 (top-1 >= 80%) can only be shown with a real labelled library and a real
// labelled test folder. A synthetic score says nothing about real trees.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { histogramEmbedder } from '../src/embed.ts';
import { buildIndex, identify } from '../src/match.ts';
import { decodePng } from './lib/png.mjs';
import { SYNTHETIC_SPECIES, syntheticImage } from './lib/synthetic.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const libDir = join(root, 'public', 'library');
const FEATURES = ['leaves', 'bark', 'flowers', 'fruit'];

const manifest = JSON.parse(readFileSync(join(libDir, 'manifest.json'), 'utf8'));
const index = buildIndex(
  manifest.entries.map((e) => {
    if (extname(e.file).toLowerCase() !== '.png') {
      throw new Error(`eval can only decode PNG; convert ${e.file} or extend scripts/lib/png.mjs`);
    }
    return {
      species: e.species,
      feature: e.feature,
      vector: histogramEmbedder.embed(decodePng(readFileSync(join(libDir, e.file)))),
    };
  }),
);

/** @type {{species:string, photos:{feature:string,image:any}[]}[]} */
const samples = [];
const folder = process.argv[2];
let label;
if (folder) {
  label = `labelled folder ${folder}`;
  if (!existsSync(folder)) {
    console.error(`Folder not found: ${folder}`);
    process.exit(1);
  }
  for (const species of readdirSync(folder)) {
    const sDir = join(folder, species);
    if (!statSync(sDir).isDirectory()) continue;
    for (const tree of readdirSync(sDir)) {
      const tDir = join(sDir, tree);
      if (!statSync(tDir).isDirectory()) continue;
      const photos = readdirSync(tDir)
        .filter((f) => FEATURES.includes(basename(f, extname(f))) && extname(f).toLowerCase() === '.png')
        .map((f) => ({ feature: basename(f, extname(f)), image: decodePng(readFileSync(join(tDir, f))) }));
      if (photos.length) samples.push({ species, photos });
    }
  }
} else {
  label = 'held-out SYNTHETIC samples (not real trees)';
  SYNTHETIC_SPECIES.forEach((sp, si) => {
    for (let seed = 100; seed < 110; seed++) {
      samples.push({ species: sp.name, photos: FEATURES.map((f) => ({ feature: f, image: syntheticImage(si, f, seed) })) });
    }
  });
}

if (!samples.length) {
  console.error('No samples found.');
  process.exit(1);
}

function run(select) {
  let correct = 0;
  for (const s of samples) {
    const photos = select(s.photos);
    if (!photos.length) continue;
    const r = identify(index, photos.map((p) => ({ feature: p.feature, vector: histogramEmbedder.embed(p.image) })));
    if (r && r.species === s.species) correct++;
  }
  return correct;
}

const all = run((p) => p);
console.log(`Embedder: ${histogramEmbedder.id}`);
console.log(`Library: ${manifest.entries.length} images, ${index.species.length} species`);
console.log(`Test set: ${samples.length} trees from ${label}`);
console.log(`Top-1 accuracy (all photos per tree): ${((100 * all) / samples.length).toFixed(1)}% (${all}/${samples.length})`);
for (const f of FEATURES) {
  const n = samples.filter((s) => s.photos.some((p) => p.feature === f)).length;
  if (!n) continue;
  const c = run((p) => p.filter((x) => x.feature === f));
  console.log(`Top-1 accuracy (${f} only): ${((100 * c) / n).toFixed(1)}% (${c}/${n})`);
}
if (!folder) console.log('Note: synthetic images do not identify real trees; R5 needs a real labelled library and test set.');
