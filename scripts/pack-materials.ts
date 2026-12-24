/**
 * Packs scanned materials into two tall images, one square per material.
 *
 *   node scripts/pack-materials.ts <folder of Poly Haven downloads>
 *
 * colour.webp is evened out so its average is mid grey, which lets the scene
 * tint it. surface.webp holds the bumps in red and green, and roughness in blue.
 */
import { join } from 'node:path';
import sharp from 'sharp';

/**
 * In the order the shaders expect. See src/scene/materials.ts.
 * `even` takes out big stains, `contrast` softens what's left, and `hue` is how
 * much of the scan's own colour to keep. Walls keep none, so buildings can tint them.
 */
const LAYERS = [
  { name: 'asphalt_02', even: 0.5, contrast: 0.9, hue: 0.3 },
  { name: 'concrete_floor_worn_001', even: 0.8, contrast: 0.75, hue: 0.3 },
  { name: 'leafy_grass', even: 0.7, contrast: 0.85, hue: 0.7 },
  { name: 'brick_wall_001', even: 0.95, contrast: 0.5, hue: 0.12 },
  { name: 'painted_plaster_wall', even: 1, contrast: 0.55, hue: 0 },
  { name: 'concrete_wall_003', even: 1, contrast: 0.32, hue: 0, bumps: 0.22 },
  { name: 'granite_tile', even: 1, contrast: 0.45, hue: 0 },
  { name: 'exterior_wall_cladding_02', even: 1, contrast: 0.6, hue: 0 },
  { name: 'bark_brown_02', even: 0.6, contrast: 1, hue: 0.6 },
];
const from = process.argv[2];
if (!from) throw new Error('Say which folder holds the downloads.');

for (const px of [1024, 512]) {
  const [colour, surface] = [Buffer.alloc(px * px * 3 * LAYERS.length), Buffer.alloc(px * px * 3 * LAYERS.length)];
  for (const [k, { name, even, contrast, hue, bumps = 1 }] of LAYERS.entries()) {
    const read = (map: string) => sharp(join(from, name, `${map}.jpg`)).resize(px, px).removeAlpha().toColourspace('srgb').raw().toBuffer();
    const [c, n, arm] = await Promise.all([read('Diffuse'), read('nor_gl'), read('arm')]);
    const soft = await sharp(c, { raw: { width: px, height: px, channels: 3 } }).blur(px / 14).raw().toBuffer();
    const mean = [0, 1, 2].map((ch) => {
      let sum = 0;
      for (let i = ch; i < c.length; i += 3) sum += c[i];
      return sum / (c.length / 3);
    });
    const start = k * px * px * 3;
    for (let i = 0; i < c.length; i += 3) {
      // Corners and cracks stay dark even in flat light.
      const shade = 0.7 + 0.3 * (arm[i] / 255);
      const rel = [0, 1, 2].map((ch) => c[i + ch] / (mean[ch] + (soft[i + ch] - mean[ch]) * even));
      const light = rel[0] * 0.3 + rel[1] * 0.59 + rel[2] * 0.11;
      for (let ch = 0; ch < 3; ch++) colour[start + i + ch] = Math.min(255, (1 + (light + (rel[ch] - light) * hue - 1) * contrast) * 128 * shade);
      surface[start + i] = 128 + (n[i] - 128) * bumps;
      surface[start + i + 1] = 128 + (n[i + 1] - 128) * bumps;
      surface[start + i + 2] = arm[i + 1];
    }
  }
  const raw = { raw: { width: px, height: px * LAYERS.length, channels: 3 as const } };
  await sharp(colour, raw).webp({ quality: 80 }).toFile(`public/materials/colour-${px}.webp`);
  await sharp(surface, raw).webp({ quality: 84 }).toFile(`public/materials/surface-${px}.webp`);
}
