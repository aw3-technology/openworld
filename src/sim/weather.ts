export interface Weather {
  temperature: number;
  /** How much of the sky is covered, 0 to 1. */
  cloud: number;
  /** The same for each height: wisps, ripples, then puffs and solid grey. */
  high: number;
  middle: number;
  low: number;
  storm?: boolean;
  /** Millimetres in the last quarter hour. */
  rain: number;
  /** Kilometres per hour, and the direction it blows from in degrees. */
  wind: number;
  windFrom: number;
  /** Metres. */
  visibility: number;
  summary: string;
}

/** Weather a visitor can choose instead of the real thing. */
const pick = (summary: string, temperature: number, sky: [number, number, number], wind: number, more: Partial<Weather> = {}): Weather => ({
  temperature, wind, summary, high: sky[0], middle: sky[1], low: sky[2], cloud: Math.min(1, sky[2] + sky[1] * 0.35 + sky[0] * 0.15), rain: 0, windFrom: 270, visibility: 30_000, ...more,
});
export const CHOSEN: Record<string, Weather> = {
  clear: pick('clear', 18, [0.05, 0, 0], 9),
  wisps: pick('clear with high cloud', 19, [0.85, 0, 0], 12),
  mackerel: pick('mackerel sky', 17, [0.2, 0.85, 0], 14),
  puffy: pick('fair with puffy clouds', 18, [0.1, 0, 0.42], 18),
  overcast: pick('overcast', 14, [0, 0.3, 1], 16, { visibility: 18_000 }),
  fog: pick('fog', 12, [0, 0.1, 0.45], 22, { visibility: 14_000 }),
  drizzle: pick('drizzle', 12, [0, 0.4, 1], 14, { rain: 0.3, visibility: 9000 }),
  rain: pick('rain', 11, [0, 0.4, 1], 28, { rain: 1.4, windFrom: 200, visibility: 8000 }),
  windy: pick('clear and very windy', 15, [0.4, 0, 0.22], 58),
  storm: pick('thunderstorm', 11, [0, 0.5, 1], 62, { rain: 3, windFrom: 200, visibility: 6000, storm: true }),
};

function summarize(code: number): string {
  if (code === 0) return 'clear';
  if (code <= 2) return 'partly cloudy';
  if (code === 3) return 'overcast';
  if (code <= 48) return 'fog';
  if (code <= 57) return 'drizzle';
  if (code <= 67) return 'rain';
  if (code <= 77) return 'snow';
  if (code <= 82) return 'showers';
  if (code <= 86) return 'snow showers';
  return 'thunderstorm';
}

/** Current conditions from Open-Meteo. Returns null when they can't be read. */
export async function fetchWeather(lat: number, lon: number): Promise<Weather | null> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', lat.toFixed(3));
  url.searchParams.set('longitude', lon.toFixed(3));
  url.searchParams.set(
    'current',
    'temperature_2m,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m,visibility,weather_code,cloud_cover_low,cloud_cover_mid,cloud_cover_high',
  );
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const c = (await res.json()).current;
    if (typeof c?.temperature_2m !== 'number') return null;
    return {
      temperature: c.temperature_2m,
      cloud: (c.cloud_cover ?? 0) / 100,
      high: (c.cloud_cover_high ?? 0) / 100,
      middle: (c.cloud_cover_mid ?? 0) / 100,
      low: (c.cloud_cover_low ?? c.cloud_cover ?? 0) / 100,
      storm: (c.weather_code ?? 0) >= 95,
      rain: c.precipitation ?? 0,
      wind: c.wind_speed_10m ?? 0,
      windFrom: c.wind_direction_10m ?? 0,
      visibility: c.visibility ?? 20_000,
      summary: summarize(c.weather_code ?? 0),
    };
  } catch {
    return null;
  }
}
