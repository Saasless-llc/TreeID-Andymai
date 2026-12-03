import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { normaliseLicense, validateManifest } from '../src/library.ts';
// @ts-expect-error untyped .mjs script
import { addToLibrary, parseArgs } from '../scripts/add-to-library.mjs';

const libDir = join(__dirname, '..', 'public', 'library');

describe('shipped library manifest', () => {
  const manifest = JSON.parse(readFileSync(join(libDir, 'manifest.json'), 'utf8'));

  it('is valid', () => {
    expect(validateManifest(manifest)).toEqual([]);
  });

  it('has a licence, author and an existing file for every entry', () => {
    for (const e of manifest.entries) {
      expect(e.author.length).toBeGreaterThan(0);
      expect(normaliseLicense(e.license)).not.toBeNull();
      expect(existsSync(join(libDir, e.file)), e.file).toBe(true);
    }
  });

  it('labels synthetic placeholders as such and covers all four features', () => {
    for (const e of manifest.entries.filter((x: { synthetic?: boolean }) => x.synthetic)) {
      expect(e.species).toMatch(/^Synthetic /);
      expect(e.license).toBe('CC0-1.0');
    }
    expect(new Set(manifest.entries.map((e: { feature: string }) => e.feature))).toEqual(
      new Set(['leaves', 'bark', 'flowers', 'fruit']),
    );
  });
});

describe('validateManifest', () => {
  const good = { species: 'S', feature: 'bark', file: 's/bark-1.png', author: 'A', license: 'CC-BY-4.0', sourceUrl: 'u' };
  it('reports missing fields, bad features, unsafe paths and duplicates', () => {
    expect(validateManifest({})).toEqual(['manifest.entries must be an array']);
    expect(validateManifest({ entries: [] })).toEqual(['manifest has no entries']);
    expect(validateManifest({ entries: [{ ...good, author: '' }] })).toEqual(['entries[0].author is missing']);
    expect(validateManifest({ entries: [{ ...good, feature: 'roots' }] })).toHaveLength(1);
    expect(validateManifest({ entries: [{ ...good, file: '../x.png' }] })).toHaveLength(1);
    expect(validateManifest({ entries: [good, good] })).toEqual(['entries[1].file is listed twice']);
    expect(validateManifest({ entries: [{ ...good, license: 'CC-BY-NC-4.0' }] })).toHaveLength(1);
  });
});

describe('normaliseLicense', () => {
  it.each(['CC0', 'CC0-1.0', 'cc-by-4.0', 'CC BY 2.0', 'CC-BY', 'CC-BY-SA-3.0'])('accepts %s', (l) => {
    expect(normaliseLicense(l)).not.toBeNull();
  });
  it.each(['CC-BY-NC-4.0', 'CC-BY-ND-4.0', 'CC-BY-NC-SA-4.0', 'All rights reserved', 'MIT', ''])('refuses %s', (l) => {
    expect(normaliseLicense(l)).toBeNull();
  });
});

describe('add-to-library', () => {
  let dir: string;
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  function setup() {
    dir = mkdtempSync(join(tmpdir(), 'treeid-'));
    const lib = join(dir, 'library');
    const src = join(dir, 'photo.png');
    writeFileSync(src, readFileSync(join(libDir, 'synthetic/a/bark-1.png')));
    return { lib, src };
  }
  const base = { species: 'Bay Laurel', feature: 'bark', author: 'Jane', sourceUrl: 'https://example.org/1' };

  it('refuses a non-commercial licence and writes nothing', () => {
    const { lib, src } = setup();
    expect(() => addToLibrary({ ...base, libDir: lib, src, license: 'CC-BY-NC-4.0' })).toThrow(/Refused/);
    expect(existsSync(join(lib, 'manifest.json'))).toBe(false);
  });

  it('adds an allowed image with metadata and numbers repeats', () => {
    const { lib, src } = setup();
    const e1 = addToLibrary({ ...base, libDir: lib, src, license: 'cc by 4.0' });
    const e2 = addToLibrary({ ...base, libDir: lib, src, license: 'CC0' });
    expect(e1).toEqual({ ...base, file: 'bay-laurel/bark-1.png', license: 'CC-BY-4.0' });
    expect(e2.file).toBe('bay-laurel/bark-2.png');
    const m = JSON.parse(readFileSync(join(lib, 'manifest.json'), 'utf8'));
    expect(m.entries).toHaveLength(2);
    expect(existsSync(join(lib, 'bay-laurel/bark-2.png'))).toBe(true);
  });

  it('refuses an unknown feature or a missing file', () => {
    const { lib, src } = setup();
    expect(() => addToLibrary({ ...base, feature: 'roots', libDir: lib, src, license: 'CC0' })).toThrow(/feature/);
    expect(() => addToLibrary({ ...base, libDir: lib, src: join(dir, 'nope.png'), license: 'CC0' })).toThrow(/not found/);
  });

  it('refuses a directory as the source file', () => {
    const { lib } = setup();
    expect(() => addToLibrary({ ...base, libDir: lib, src: dir, license: 'CC0' })).toThrow(/Not a file/);
  });

  it('parseArgs reads pairs and rejects a missing value or a flag as a value', () => {
    expect(parseArgs(['--species', 'Oak', '--feature', 'bark'])).toEqual({ species: 'Oak', feature: 'bark' });
    expect(() => parseArgs(['--species', '--feature', 'bark'])).toThrow('Missing value for --species');
    expect(() => parseArgs(['--license'])).toThrow('Missing value for --license');
    expect(() => parseArgs(['stray'])).toThrow('Unexpected argument');
  });
});
