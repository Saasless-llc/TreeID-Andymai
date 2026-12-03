/**
 * Image embedding behind a small interface so the matcher does not care how
 * vectors are produced.
 *
 * The shipped embedder is dependency-free: an HSV colour histogram plus a
 * gradient-orientation (texture) histogram. It runs anywhere, including Node
 * for tests and `npm run eval`.
 *
 * Upgrade path: implement `Embedder` with a pretrained CNN (for example
 * MobileNet via TensorFlow.js), bundle the model files so the service worker
 * precaches them (R4), and pass that embedder to `buildIndex`/`identify`.
 * Nothing else in the app has to change.
 */
export interface RgbaImage {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel, row-major (same layout as ImageData.data). */
  data: Uint8ClampedArray | Uint8Array;
}

export interface Embedder {
  readonly id: string;
  embed(image: RgbaImage): Float32Array;
}

const HUE_BINS = 12;
const SAT_BINS = 3;
const VAL_BINS = 3;
const ORIENT_BINS = 8;
const MAG_BINS = 3;
/** Edges weaker than this (0-255 scale gradient magnitude) count as flat. */
const EDGE_THRESHOLD = 24;

const COLOR_SIZE = HUE_BINS * SAT_BINS * VAL_BINS;
const TEXTURE_SIZE = ORIENT_BINS * MAG_BINS + 1;
export const EMBEDDING_SIZE = COLOR_SIZE + TEXTURE_SIZE;

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max / 255];
}

function l2normalize(v: Float32Array, start: number, end: number, weight: number): void {
  let sum = 0;
  for (let i = start; i < end; i++) sum += v[i] * v[i];
  const n = Math.sqrt(sum);
  if (n === 0) return;
  for (let i = start; i < end; i++) v[i] = (v[i] / n) * weight;
}

function bin(value: number, bins: number): number {
  return Math.min(bins - 1, Math.floor(value * bins));
}

export const histogramEmbedder: Embedder = {
  id: 'hsv-gradient-histogram-v1',
  embed(image: RgbaImage): Float32Array {
    const { width, height, data } = image;
    if (width < 3 || height < 3 || data.length < width * height * 4) {
      throw new Error('Image is too small or malformed to embed');
    }
    const v = new Float32Array(EMBEDDING_SIZE);
    const gray = new Float32Array(width * height);

    for (let p = 0, i = 0; p < width * height; p++, i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      gray[p] = 0.299 * r + 0.587 * g + 0.114 * b;
      const [h, s, val] = rgbToHsv(r, g, b);
      // Low-saturation pixels have unstable hue; put them in hue bin 0.
      const hb = s < 0.1 ? 0 : bin(h, HUE_BINS);
      v[(hb * SAT_BINS + bin(s, SAT_BINS)) * VAL_BINS + bin(val, VAL_BINS)] += 1;
    }

    const t0 = COLOR_SIZE;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x;
        const gx =
          gray[p - width + 1] + 2 * gray[p + 1] + gray[p + width + 1] -
          gray[p - width - 1] - 2 * gray[p - 1] - gray[p + width - 1];
        const gy =
          gray[p + width - 1] + 2 * gray[p + width] + gray[p + width + 1] -
          gray[p - width - 1] - 2 * gray[p - width] - gray[p - width + 1];
        const mag = Math.sqrt(gx * gx + gy * gy) / 4;
        if (mag < EDGE_THRESHOLD) {
          v[t0 + ORIENT_BINS * MAG_BINS] += 1;
          continue;
        }
        // Orientation is unsigned (0..pi): an edge and its mirror are the same texture.
        let a = Math.atan2(gy, gx);
        if (a < 0) a += Math.PI;
        const ob = bin(a / Math.PI, ORIENT_BINS);
        const mb = mag < 64 ? 0 : mag < 128 ? 1 : 2;
        v[t0 + ob * MAG_BINS + mb] += 1;
      }
    }

    l2normalize(v, 0, COLOR_SIZE, 1);
    l2normalize(v, COLOR_SIZE, EMBEDDING_SIZE, 1);
    return v;
  },
};

export function cosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) throw new Error('Embedding sizes differ');
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / Math.sqrt(na * nb);
}
