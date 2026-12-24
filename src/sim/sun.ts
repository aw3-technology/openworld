const RAD = Math.PI / 180;

/** Where the sun is directly overhead right now. Accurate to about 0.01 degrees. */
export function subsolarPoint(time: Date): { lat: number; lon: number } {
  const d = time.getTime() / 86_400_000 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const tilt = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l)) / RAD;
  const sidereal = 280.46062 + 360.98564737 * d;
  const lon = ((((ra - sidereal + 180) % 360) + 360) % 360) - 180;
  return { lat: Math.asin(Math.sin(tilt) * Math.sin(l)) / RAD, lon };
}

/** Unit vector to the sun as seen from a place, plus its height above the horizon in degrees. */
export function sunFrom(lat: number, lon: number, time: Date) {
  const sun = subsolarPoint(time);
  const h = (sun.lon - lon) * RAD;
  const p = lat * RAD;
  const s = sun.lat * RAD;
  const east = Math.cos(s) * Math.sin(h);
  const north = Math.cos(p) * Math.sin(s) - Math.sin(p) * Math.cos(s) * Math.cos(h);
  const up = Math.sin(p) * Math.sin(s) + Math.cos(p) * Math.cos(s) * Math.cos(h);
  return { east, north, up, altitude: Math.asin(up) / RAD };
}
