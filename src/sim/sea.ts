/** Waves that boats float on and the shader draws, from the same numbers. */
const WAVES = [
  { way: 0.1, length: 41, share: 0.42 },
  { way: 0.75, length: 23, share: 0.27 },
  { way: -0.6, length: 13.7, share: 0.19 },
  { way: 1.9, length: 7.9, share: 0.12 },
].map((w) => {
  const k = (2 * Math.PI) / w.length;
  return { x: Math.cos(w.way) * k, z: Math.sin(w.way) * k, share: w.share, rate: Math.sqrt(9.81 * k) };
});
export const phases = (seconds: number) => WAVES.map((w) => (w.rate * seconds) % (2 * Math.PI));

/** Height of the water above its resting level. `size` is trough to crest, in metres. */
export function swell(east: number, north: number, seconds: number, size: number): number {
  return WAVES.reduce((y, w) => y + Math.sin(east * w.x - north * w.z - ((w.rate * seconds) % (2 * Math.PI))) * w.share, 0) * (size / 2);
}
export const SEA_GLSL = `
  uniform float uSwell; uniform vec4 uPhase;
  vec3 seaWave(vec2 p) {
    float y = 0.0; vec2 slope = vec2(0.0);
    ${WAVES.map((w, i) => `{ float a = p.x * ${w.x.toFixed(6)} + p.y * ${w.z.toFixed(6)} - uPhase[${i}]; y += sin(a) * ${w.share.toFixed(3)}; slope += cos(a) * ${w.share.toFixed(3)} * vec2(${w.x.toFixed(6)}, ${w.z.toFixed(6)}); }`).join('\n    ')}
    return vec3(slope.x, y, slope.y) * uSwell * 0.5;
  }`;
/** What a wind of this many km/h raises in a sheltered bay, trough to crest. */
export const seaFor = (wind: number) => Math.min(2.4, 0.08 + (wind / 45) ** 1.6 * 1.3);
