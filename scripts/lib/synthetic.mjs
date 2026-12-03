// Procedural SYNTHETIC placeholder images. They exist only so the
// capture -> embed -> match pipeline can run end to end without a real,
// licensed photo library. They do not look like, and cannot identify, real trees.

export const SYNTHETIC_SPECIES = [
  { name: 'Synthetic species A', hue: 0.3, angle: 0, freq: 0.35 },
  { name: 'Synthetic species B', hue: 0.08, angle: Math.PI / 4, freq: 0.6 },
  { name: 'Synthetic species C', hue: 0.55, angle: Math.PI / 2, freq: 0.45 },
  { name: 'Synthetic species D', hue: 0.85, angle: (3 * Math.PI) / 4, freq: 0.8 },
];

const FEATURE_SHIFT = { leaves: 0, bark: 0.04, flowers: -0.04, fruit: 0.08 };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hsvToRgb(h, s, v) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
  return [r * 255, g * 255, b * 255];
}

/**
 * @param {number} speciesIndex index into SYNTHETIC_SPECIES
 * @param {'leaves'|'bark'|'flowers'|'fruit'} feature
 * @param {number} seed variation seed
 */
export function syntheticImage(speciesIndex, feature, seed, size = 64) {
  const sp = SYNTHETIC_SPECIES[speciesIndex];
  const rnd = mulberry32(seed * 7919 + speciesIndex * 104729 + feature.length * 31);
  const hue = sp.hue + FEATURE_SHIFT[feature] + (rnd() - 0.5) * 0.04;
  const angle = sp.angle + (rnd() - 0.5) * 0.25;
  const freq = sp.freq * (0.9 + rnd() * 0.2);
  const phase = rnd() * Math.PI * 2;
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x * ca + y * sa;
      let wave = Math.sin(u * freq + phase);
      if (feature === 'flowers' || feature === 'fruit') {
        const w = -x * sa + y * ca;
        wave = wave * Math.sin(w * freq + phase);
      }
      const v = 0.45 + 0.35 * (wave > 0 ? 1 : 0) + (rnd() - 0.5) * 0.08;
      const s = feature === 'bark' ? 0.45 : 0.7;
      const [r, g, b] = hsvToRgb(hue, s, Math.min(1, Math.max(0, v)));
      const i = (y * size + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}
