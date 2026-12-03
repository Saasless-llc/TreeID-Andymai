// Regenerates the SYNTHETIC placeholder library and the app icons.
// Usage: npm run generate-seed
// Overwrites public/library/manifest.json: run it only on a fresh checkout,
// before any real images were added with add-to-library.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng } from './lib/png.mjs';
import { SYNTHETIC_SPECIES, syntheticImage } from './lib/synthetic.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const libDir = join(root, 'public', 'library');
const FEATURES = ['leaves', 'bark', 'flowers', 'fruit'];
const SEEDS = [1, 2];

const entries = [];
SYNTHETIC_SPECIES.forEach((sp, si) => {
  const dir = `synthetic/${String.fromCharCode(97 + si)}`;
  mkdirSync(join(libDir, dir), { recursive: true });
  for (const feature of FEATURES) {
    for (const seed of SEEDS) {
      const file = `${dir}/${feature}-${seed}.png`;
      writeFileSync(join(libDir, file), encodePng(syntheticImage(si, feature, seed)));
      entries.push({
        species: sp.name,
        feature,
        file,
        author: 'Tree ID project (procedurally generated)',
        license: 'CC0-1.0',
        sourceUrl: 'scripts/generate-seed.mjs',
        synthetic: true,
      });
    }
  }
});

writeFileSync(
  join(libDir, 'manifest.json'),
  JSON.stringify(
    {
      note: 'Entries marked synthetic are procedurally generated placeholders. They do not depict real trees and cannot identify them. Replace them with licensed photos using npm run add-to-library.',
      entries,
    },
    null,
    2,
  ) + '\n',
);

function icon(size) {
  const data = new Uint8ClampedArray(size * size * 4);
  const c = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      let rgb = [255, 255, 255];
      const inCrown = (x - c) ** 2 + (y - size * 0.4) ** 2 < (size * 0.27) ** 2;
      const inTrunk = Math.abs(x - c) < size * 0.05 && y > size * 0.5 && y < size * 0.82;
      if (inCrown) rgb = [22, 101, 52];
      else if (inTrunk) rgb = [87, 56, 31];
      data.set([...rgb, 255], i);
    }
  }
  return { width: size, height: size, data };
}

mkdirSync(join(root, 'public', 'icons'), { recursive: true });
for (const size of [192, 512]) {
  writeFileSync(join(root, 'public', 'icons', `icon-${size}.png`), encodePng(icon(size)));
}
console.log(`Wrote ${entries.length} synthetic library images and 2 icons.`);
