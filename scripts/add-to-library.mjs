// Adds a LOCAL image file to the reference library with its attribution.
//
//   npm run add-to-library -- --species "Bay Laurel" --feature leaves \
//     --file ./photos/laurel-leaf.jpg --author "Jane Doe" --license CC-BY-4.0 \
//     --source-url https://example.org/photo/123
//
// Only CC0, CC-BY and CC-BY-SA licences are accepted. This script never
// downloads anything. Embeddings are not precomputed: the app embeds the
// library in the browser on first identification, so nothing else needs
// regenerating after an add. Rebuild (npm run build) so the service worker
// precaches the new file.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isFeature } from '../src/features.ts';
import { normaliseLicense, validateManifest } from '../src/library.ts';

const DEFAULT_LIB = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'library');

function slug(s) {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'species';
}

/**
 * @param {{libDir?:string, species:string, feature:string, src:string, author:string, license:string, sourceUrl:string}} opts
 */
export function addToLibrary({ libDir = DEFAULT_LIB, species, feature, src, author, license, sourceUrl }) {
  const lic = normaliseLicense(String(license ?? ''));
  if (!lic) throw new Error(`Refused: licence "${license}" is not CC0, CC-BY or CC-BY-SA.`);
  if (!species?.trim()) throw new Error('Missing --species');
  if (!isFeature(feature)) throw new Error('--feature must be one of leaves, bark, flowers, fruit');
  if (!author?.trim()) throw new Error('Missing --author');
  if (!sourceUrl?.trim()) throw new Error('Missing --source-url');
  if (!src || !existsSync(src)) throw new Error(`File not found: ${src}`);
  if (!statSync(src).isFile()) throw new Error(`Not a file: ${src}`);
  const ext = extname(src).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) throw new Error('Image must be .png, .jpg, .jpeg or .webp');

  const manifestPath = join(libDir, 'manifest.json');
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { entries: [] };
  const dir = slug(species);
  mkdirSync(join(libDir, dir), { recursive: true });
  let n = 1;
  while (existsSync(join(libDir, dir, `${feature}-${n}${ext}`))) n++;
  const file = `${dir}/${feature}-${n}${ext}`;
  const entry = { species: species.trim(), feature, file, author: author.trim(), license: lic, sourceUrl: sourceUrl.trim() };
  const next = { ...manifest, entries: [...manifest.entries, entry] };
  const errors = validateManifest(next);
  if (errors.length) throw new Error(`Manifest would be invalid: ${errors.join('; ')}`);
  copyFileSync(src, join(libDir, file));
  writeFileSync(manifestPath, JSON.stringify(next, null, 2) + '\n');
  return entry;
}

/** Parses `--name value` pairs; a missing value or one that starts with `--` is an error. */
export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z-]+)$/.exec(argv[i]);
    if (!m) throw new Error(`Unexpected argument: ${argv[i]}`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for --${m[1]}`);
    out[m[1]] = value;
    i++;
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const a = parseArgs(process.argv.slice(2));
    const entry = addToLibrary({
      species: a.species,
      feature: a.feature,
      src: a.file,
      author: a.author,
      license: a.license,
      sourceUrl: a['source-url'],
      libDir: a['library-dir'] ?? DEFAULT_LIB,
    });
    console.log(`Added ${entry.file} (${entry.species}, ${entry.feature}, ${entry.license}).`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
