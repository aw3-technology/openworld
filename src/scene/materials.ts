import * as THREE from 'three';

/** Square images stacked in public/materials, in this order. See scripts/pack-materials.ts. */
export const LAYER = { asphalt: 0, paving: 1, grass: 2, brick: 3, plaster: 4, concrete: 5, granite: 6, siding: 7, bark: 8 } as const;
const COUNT = Object.keys(LAYER).length;

const grey = (values: number[]) => {
  const data = new Uint8Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) data.set(values, i * 4);
  const t = new THREE.DataArrayTexture(data, 1, 1, COUNT);
  t.needsUpdate = true;
  return t;
};

/** Scanned surfaces, shared by every shader. Flat grey until the images arrive. */
export const surfaces = {
  uColour: { value: grey([128, 128, 128, 255]) as THREE.DataArrayTexture },
  uSurface: { value: grey([128, 128, 220, 255]) as THREE.DataArrayTexture },
};
surfaces.uColour.value.colorSpace = THREE.SRGBColorSpace;

async function stack(url: string, px: number, anisotropy: number): Promise<THREE.DataArrayTexture> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none' });
  const data = new Uint8Array(px * px * 4 * COUNT);
  const canvas = new OffscreenCanvas(px, px);
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  for (let i = 0; i < COUNT; i++) {
    c.drawImage(image, 0, i * px, px, px, 0, 0, px, px);
    data.set(c.getImageData(0, 0, px, px).data, i * px * px * 4);
  }
  image.close();
  const t = new THREE.DataArrayTexture(data, px, px, COUNT);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  return t;
}

/** Phones get the half-size images. The scene still works if they never load. */
export async function loadSurfaces(small: boolean, anisotropy: number) {
  const px = small ? 512 : 1024;
  try {
    const [colour, surface] = await Promise.all([
      stack(`/materials/colour-${px}.webp`, px, anisotropy),
      stack(`/materials/surface-${px}.webp`, px, anisotropy),
    ]);
    colour.colorSpace = THREE.SRGBColorSpace;
    colour.needsUpdate = surface.needsUpdate = true;
    surfaces.uColour.value = colour;
    surfaces.uSurface.value = surface;
  } catch (e) {
    console.warn('The scanned materials didn’t load, so surfaces are plain.', e);
  }
}

/** Shader helpers. A material's average colour is 1, so multiplying by it only adds detail. */
export const SURFACE_GLSL = `
  uniform highp sampler2DArray uColour, uSurface;
  vec3 matColour(float layer, vec2 p) { return texture(uColour, vec3(p.x, -p.y, layer)).rgb / 0.2159; }
  /** Slope across and up the surface, then roughness. */
  vec3 matSurface(float layer, vec2 p) { vec3 s = texture(uSurface, vec3(p.x, -p.y, layer)).rgb; return vec3(s.xy * 2.0 - 1.0, s.z); }
`;
