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
  const worker = new Worker(new URL('./surface.worker.ts', import.meta.url), { type: 'module' });
  const data = await new Promise<Uint8Array<ArrayBuffer>>((done, fail) => {
    worker.onmessage = ({ data }) => (data.error ? fail(new Error(data.error)) : done(data.data));
    worker.onerror = (e) => fail(new Error(e.message));
    worker.postMessage({ url, px, count: COUNT });
  }).finally(() => worker.terminate());
  const t = new THREE.DataArrayTexture(data, px, px, COUNT);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  return t;
}

/** The half-size images are enough to begin with, and all that phones get. The scene still works if they never load. */
export async function loadSurfaces(small: boolean, anisotropy: number) {
  const px = small ? 512 : 1024;
  try {
    const [colour, surface] = await Promise.all([
      stack(`/materials/colour-${px}.webp`, px, anisotropy),
      stack(`/materials/surface-${px}.webp`, px, anisotropy),
    ]);
    colour.colorSpace = THREE.SRGBColorSpace;
    colour.needsUpdate = surface.needsUpdate = true;
    // One at a time, because each is a lot to send to the graphics card in one frame.
    for (const [kept, fresh] of [[surfaces.uColour, colour], [surfaces.uSurface, surface]] as const) {
      const old = kept.value;
      kept.value = fresh;
      old.dispose();
      await new Promise((done) => setTimeout(done, small ? 0 : 400));
    }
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
