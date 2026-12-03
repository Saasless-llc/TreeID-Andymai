import { histogramEmbedder } from './embed.ts';
import type { Embedder, RgbaImage } from './embed.ts';
import type { LibraryManifest } from './library.ts';
import { buildIndex } from './match.ts';
import type { LibraryIndex } from './match.ts';

/** Images are embedded at this size so library and photos are compared at the same scale. */
const EMBED_SIZE = 128;
/** Stored photos are downscaled to keep IndexedDB small. */
const STORE_MAX = 1024;

type Source = HTMLVideoElement | HTMLImageElement | ImageBitmap;

function sourceSize(s: Source): [number, number] {
  if (s instanceof HTMLVideoElement) return [s.videoWidth, s.videoHeight];
  if (s instanceof HTMLImageElement) return [s.naturalWidth, s.naturalHeight];
  return [s.width, s.height];
}

function draw(s: Source, w: number, h: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas is not available');
  ctx.drawImage(s, 0, 0, w, h);
  return ctx;
}

export function toDataUrl(s: Source): string {
  const [w, h] = sourceSize(s);
  if (!w || !h) throw new Error('The camera has not produced an image yet');
  const k = Math.min(1, STORE_MAX / Math.max(w, h));
  return draw(s, Math.round(w * k), Math.round(h * k)).canvas.toDataURL('image/jpeg', 0.85);
}

function toRgba(s: Source): RgbaImage {
  return draw(s, EMBED_SIZE, EMBED_SIZE).getImageData(0, 0, EMBED_SIZE, EMBED_SIZE);
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image ${url}`));
    img.src = url;
  });
}

export async function fileToDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    return toDataUrl(await loadImage(url));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function embedDataUrl(dataUrl: string, embedder: Embedder = histogramEmbedder): Promise<Float32Array> {
  return embedder.embed(toRgba(await loadImage(dataUrl)));
}

export async function fetchManifest(): Promise<LibraryManifest> {
  const res = await fetch('./library/manifest.json');
  if (!res.ok) throw new Error('The image library could not be loaded');
  return res.json();
}

let indexPromise: Promise<LibraryIndex> | null = null;

/** Embeds the library once per page load; images come from the service worker cache when offline. */
export function loadLibraryIndex(embedder: Embedder = histogramEmbedder): Promise<LibraryIndex> {
  indexPromise ??= (async () => {
    const manifest = await fetchManifest();
    const items = await Promise.all(
      manifest.entries.map(async (e) => ({
        species: e.species,
        feature: e.feature,
        vector: embedder.embed(toRgba(await loadImage(`./library/${e.file}`))),
      })),
    );
    return buildIndex(items);
  })();
  indexPromise.catch(() => (indexPromise = null));
  return indexPromise;
}
