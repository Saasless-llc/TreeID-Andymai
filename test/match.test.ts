import { describe, expect, it } from 'vitest';
import { cosine, EMBEDDING_SIZE, histogramEmbedder } from '../src/embed.ts';
import type { RgbaImage } from '../src/embed.ts';
import { formatResult, toPercent } from '../src/format.ts';
import { buildIndex, identify } from '../src/match.ts';
import type { Identification } from '../src/match.ts';
// @ts-expect-error untyped .mjs helper
import { syntheticImage } from '../scripts/lib/synthetic.mjs';

const img = (si: number, f: string, seed: number): RgbaImage => syntheticImage(si, f, seed);

function solid(r: number, g: number, b: number, size = 16): RgbaImage {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < data.length; i += 4) data.set([r, g, b, 255], i);
  return { width: size, height: size, data };
}

describe('histogramEmbedder', () => {
  it('is deterministic and has the declared size', () => {
    const a = histogramEmbedder.embed(img(0, 'bark', 5));
    const b = histogramEmbedder.embed(img(0, 'bark', 5));
    expect(a.length).toBe(EMBEDDING_SIZE);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('ranks a variant of the same species/feature above another species', () => {
    const q = histogramEmbedder.embed(img(1, 'leaves', 50));
    const same = histogramEmbedder.embed(img(1, 'leaves', 51));
    const other = histogramEmbedder.embed(img(2, 'leaves', 51));
    expect(cosine(q, same)).toBeGreaterThan(cosine(q, other));
  });

  it('gives a flat solid image all its texture weight in the "no edge" bin', () => {
    const v = histogramEmbedder.embed(solid(10, 200, 10));
    expect(v[EMBEDDING_SIZE - 1]).toBeCloseTo(1, 6);
  });

  it('rejects an image too small to embed', () => {
    expect(() => histogramEmbedder.embed(solid(0, 0, 0, 2))).toThrow();
  });
});

describe('cosine', () => {
  it('is 1 for identical, 0 for orthogonal and for a zero vector', () => {
    expect(cosine(Float32Array.of(1, 2), Float32Array.of(2, 4))).toBeCloseTo(1, 6);
    expect(cosine(Float32Array.of(1, 0), Float32Array.of(0, 1))).toBe(0);
    expect(cosine(Float32Array.of(0, 0), Float32Array.of(0, 1))).toBe(0);
  });
});

describe('identify', () => {
  // Hand-built 2D vectors so expected scores can be computed by hand.
  // Library mean = (0.5, 0.5); centred: A leaves (0.5,-0.5), B leaves (-0.5,0.5),
  // A bark (0.5,-0.5), B bark (-0.5,0.5).
  const index = buildIndex([
    { species: 'A', feature: 'leaves', vector: Float32Array.of(1, 0) },
    { species: 'B', feature: 'leaves', vector: Float32Array.of(0, 1) },
    { species: 'A', feature: 'bark', vector: Float32Array.of(1, 0) },
    { species: 'B', feature: 'bark', vector: Float32Array.of(0, 1) },
  ]);

  it('returns null with no photos', () => {
    expect(identify(index, [])).toBeNull();
  });

  it('picks the nearest species and averages per-feature matches', () => {
    // leaves query (1,0) -> centred (0.5,-0.5): cos with A = 1, with B = -1 -> clamped 0.
    // bark query (0.5,0.5) -> centred (0,0): cos = 0 for both.
    const r = identify(index, [
      { feature: 'bark', vector: Float32Array.of(0.5, 0.5) },
      { feature: 'leaves', vector: Float32Array.of(1, 0) },
    ])!;
    expect(r.species).toBe('A');
    expect(r.features.map((f) => f.feature)).toEqual(['bark', 'leaves']);
    expect(r.features[0].match).toBe(0);
    expect(r.features[1].match).toBeCloseTo(1, 6);
    expect(r.overall).toBeCloseTo(0.5, 6);
    expect(r.ranking.map((x) => x.species)).toEqual(['A', 'B']);
  });

  it('scores a feature the library has no images of as 0', () => {
    const r = identify(index, [{ feature: 'flowers', vector: Float32Array.of(1, 0) }])!;
    expect(r.features[0].match).toBe(0);
    expect(r.overall).toBe(0);
    expect(r.species).toBe('A'); // alphabetical tie-break
  });

  it('refuses an empty library', () => {
    expect(() => buildIndex([])).toThrow('empty');
  });
});

describe('formatResult (R3)', () => {
  it('produces the exact R3 strings in photo order', () => {
    const r: Identification = {
      species: 'Bay Laurel',
      overall: 0.81,
      features: [
        { feature: 'bark', match: 0.66 },
        { feature: 'leaves', match: 0.96 },
      ],
      ranking: [],
    };
    expect(formatResult(r)).toEqual([
      'Most likely species: Bay Laurel. Overall confidence: 81%',
      'Match on bark: 66%',
      'Match on leaves: 96%',
    ]);
  });

  it('labels flowers and fruit', () => {
    const r: Identification = {
      species: 'X',
      overall: 0.5,
      features: [
        { feature: 'flowers', match: 0.125 },
        { feature: 'fruit', match: 1 },
      ],
      ranking: [],
    };
    expect(formatResult(r).slice(1)).toEqual(['Match on flowers: 13%', 'Match on fruit: 100%']);
  });

  it('clamps and rounds percentages', () => {
    expect(toPercent(-0.2)).toBe(0);
    expect(toPercent(1.7)).toBe(100);
    expect(toPercent(0.004)).toBe(0);
    expect(toPercent(0.005)).toBe(1);
    expect(toPercent(Number.NaN)).toBe(0);
  });
});

