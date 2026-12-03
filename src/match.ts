import { cosine } from './embed.ts';
import type { Feature } from './features.ts';

export interface Vectorised {
  species: string;
  feature: Feature;
  vector: Float32Array;
}

export interface LibraryIndex {
  /** Mean library vector; subtracted from every vector so cosine reflects
   * what distinguishes an image from the library average, not what all
   * outdoor photos share. */
  mean: Float32Array;
  entries: Vectorised[];
  species: string[];
}

export interface Query {
  feature: Feature;
  vector: Float32Array;
}

export interface FeatureMatch {
  feature: Feature;
  /** 0..1 similarity of this photo to the top species' images of this feature. */
  match: number;
}

export interface Identification {
  species: string;
  /** 0..1, mean of the per-feature matches of the top species. */
  overall: number;
  /** In the order the photos were given. */
  features: FeatureMatch[];
  ranking: { species: string; score: number }[];
}

function centre(v: Float32Array, mean: Float32Array): Float32Array {
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] - mean[i];
  return out;
}

export function buildIndex(items: Vectorised[]): LibraryIndex {
  if (items.length === 0) throw new Error('The image library is empty');
  const size = items[0].vector.length;
  const mean = new Float32Array(size);
  for (const it of items) {
    if (it.vector.length !== size) throw new Error('Library embeddings have different sizes');
    for (let i = 0; i < size; i++) mean[i] += it.vector[i] / items.length;
  }
  const entries = items.map((it) => ({ ...it, vector: centre(it.vector, mean) }));
  const species = [...new Set(items.map((i) => i.species))].sort();
  return { mean, entries, species };
}

/** Similarity of one query to one species for one feature: best match over that species' images, clamped to 0..1. */
function speciesFeatureScore(index: LibraryIndex, species: string, q: Query, qc: Float32Array): number {
  let best = 0;
  for (const e of index.entries) {
    if (e.species !== species || e.feature !== q.feature) continue;
    best = Math.max(best, cosine(qc, e.vector));
  }
  return Math.min(1, Math.max(0, best));
}

/**
 * Nearest-neighbour identification. Each species is scored by the mean over
 * the photographed features of its best per-feature similarity; ties break
 * alphabetically so results are deterministic.
 */
export function identify(index: LibraryIndex, queries: Query[]): Identification | null {
  if (queries.length === 0) return null;
  const centred = queries.map((q) => centre(q.vector, index.mean));
  const perSpecies = index.species.map((species) => {
    const scores = queries.map((q, i) => speciesFeatureScore(index, species, q, centred[i]));
    const score = scores.reduce((a, b) => a + b, 0) / scores.length;
    return { species, score, scores };
  });
  perSpecies.sort((a, b) => b.score - a.score || a.species.localeCompare(b.species));
  const top = perSpecies[0];
  return {
    species: top.species,
    overall: top.score,
    features: queries.map((q, i) => ({ feature: q.feature, match: top.scores[i] })),
    ranking: perSpecies.map(({ species, score }) => ({ species, score })),
  };
}
