import { isFeature } from './features.ts';
import type { Feature } from './features.ts';

export interface LibraryEntry {
  species: string;
  feature: Feature;
  /** Path relative to the library folder (public/library). */
  file: string;
  author: string;
  license: string;
  sourceUrl: string;
  /** True for the procedurally generated placeholder images. */
  synthetic?: boolean;
}

export interface LibraryManifest {
  note?: string;
  entries: LibraryEntry[];
}

const LICENSE_PATTERNS = [/^CC0(-1\.0)?$/, /^CC-BY(-\d\.\d)?$/, /^CC-BY-SA(-\d\.\d)?$/];

/** Only licences that allow redistribution inside an offline app without a non-commercial clause. */
export function normaliseLicense(license: string): string | null {
  const n = license.trim().toUpperCase().replace(/[\s_]+/g, '-');
  return LICENSE_PATTERNS.some((p) => p.test(n)) ? n : null;
}

function isSafeRelativePath(file: string): boolean {
  return (
    file.length > 0 &&
    !file.startsWith('/') &&
    !file.includes('\\') &&
    !file.split('/').some((part) => part === '..' || part === '') &&
    /\.(png|jpe?g|webp)$/i.test(file)
  );
}

/** Returns a list of problems; empty means valid. File existence is checked by the caller (Node only). */
export function validateManifest(manifest: unknown): string[] {
  const errors: string[] = [];
  const m = manifest as LibraryManifest;
  if (!m || !Array.isArray(m.entries)) return ['manifest.entries must be an array'];
  if (m.entries.length === 0) errors.push('manifest has no entries');
  const files = new Set<string>();
  m.entries.forEach((e, i) => {
    const at = `entries[${i}]`;
    if (!e || typeof e !== 'object') {
      errors.push(`${at} is not an object`);
      return;
    }
    if (typeof e.species !== 'string' || !e.species.trim()) errors.push(`${at}.species is missing`);
    if (!isFeature(e.feature)) errors.push(`${at}.feature is not one of leaves, bark, flowers, fruit`);
    if (typeof e.file !== 'string' || !isSafeRelativePath(e.file)) errors.push(`${at}.file is not a safe relative image path`);
    else if (files.has(e.file)) errors.push(`${at}.file is listed twice`);
    else files.add(e.file);
    if (typeof e.author !== 'string' || !e.author.trim()) errors.push(`${at}.author is missing`);
    if (typeof e.license !== 'string' || normaliseLicense(e.license) === null) errors.push(`${at}.license is not CC0, CC-BY or CC-BY-SA`);
    if (typeof e.sourceUrl !== 'string' || !e.sourceUrl.trim()) errors.push(`${at}.sourceUrl is missing`);
  });
  return errors;
}
