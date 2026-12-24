export interface Weather {
  temperature: number;
  /** 0 to 1. */
  cloud: number;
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
export const CHOSEN: Record<string, Weather> = {
  clear: { temperature: 18, cloud: 0.08, rain: 0, wind: 9, windFrom: 270, visibility: 30_000, summary: 'clear' },
  fog: { temperature: 12, cloud: 0.5, rain: 0, wind: 22, windFrom: 270, visibility: 14_000, summary: 'fog' },
  rain: { temperature: 11, cloud: 1, rain: 1.4, wind: 26, windFrom: 200, visibility: 9000, summary: 'rain' },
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
    'temperature_2m,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m,visibility,weather_code',
  );
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const c = (await res.json()).current;
    if (typeof c?.temperature_2m !== 'number') return null;
    return {
      temperature: c.temperature_2m,
      cloud: (c.cloud_cover ?? 0) / 100,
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
