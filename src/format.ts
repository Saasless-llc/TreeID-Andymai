import { RESULT_LABEL } from './features.ts';
import type { Identification } from './match.ts';

export function toPercent(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.round(Math.min(1, Math.max(0, x)) * 100);
}

/** R3 result text, one string per line. */
export function formatResult(result: Identification): string[] {
  return [
    `Most likely species: ${result.species}. Overall confidence: ${toPercent(result.overall)}%`,
    ...result.features.map((f) => `Match on ${RESULT_LABEL[f.feature]}: ${toPercent(f.match)}%`),
  ];
}
