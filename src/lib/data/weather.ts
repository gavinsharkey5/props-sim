/**
 * Kickoff weather for NFL games at the home stadium, from up to three free sources so they can be checked against each other:
 * - the National Weather Service's hourly forecast (no key, about 6 days ahead)
 * - Open-Meteo's (no key; free only while the site has no ads or subscriptions)
 * - ESPN's, which comes from AccuWeather: temperature and sky only, no wind or chance of rain
 */

export type Sky = "clear" | "partly" | "cloudy" | "fog" | "rain" | "snow" | "storm";
/** One source's forecast. Temperature and sky are at kickoff; `wind` (mph) and `rain` (%) are the highest from kickoff through the next 3 hours. */
export interface Forecast { source: "NWS" | "Open-Meteo" | "ESPN"; temp?: number; sky?: Sky; night?: boolean; wind?: number; windFrom?: string; rain?: number; snow?: boolean }
/** `indoor`: roof closed or fixed. `canOpen`: the roof opens. `roof`: covered but open on the sides (SoFi). Otherwise open air. */
export interface GameWeather { place: "indoor" | "roof" | "open"; canOpen?: boolean; forecasts?: Forecast[] }

const STADIUM: Record<string, [number, number]> = {
  BAL: [39.278, -76.6227], BUF: [42.7738, -78.787], CAR: [35.2258, -80.8528], CHI: [41.8623, -87.6167], CIN: [39.0955, -84.5161], CLE: [41.5061, -81.6995],
  DEN: [39.7439, -105.0201], GB: [44.5013, -88.0622], JAX: [30.3239, -81.6373], KC: [39.0489, -94.4839], MIA: [25.958, -80.2389], NE: [42.0909, -71.2643],
  NYG: [40.8135, -74.0745], NYJ: [40.8135, -74.0745], PHI: [39.9008, -75.1675], PIT: [40.4468, -80.0158], SEA: [47.5952, -122.3316], SF: [37.403, -121.97],
  TB: [27.9759, -82.5033], TEN: [36.1665, -86.7713], WAS: [38.9076, -76.8645], LAC: [33.9535, -118.3392], LAR: [33.9535, -118.3392],
};
const ROOF_OPENS = new Set(["ARI", "ATL", "DAL", "HOU", "IND"]);
const SOFI = new Set(["LAC", "LAR"]);

export interface NwsHour { startTime: string; endTime: string; isDaytime?: boolean; temperature: number; windSpeed?: string; windDirection?: string; shortForecast?: string; probabilityOfPrecipitation?: { value?: number | null } }
const HOUR = 3600_000;
const mph = (s?: string) => Math.max(0, ...(s?.match(/\d+/g) ?? []).map(Number)); // "5 to 10 mph" -> 10

const isWet = (k?: Sky) => k === "rain" || k === "snow" || k === "storm";

/** "Mostly Clear", "Chance Light Rain" and so on, as one of a few skies. */
export function skyOf(text?: string): Sky | undefined {
  if (!text) return undefined;
  if (/thunder|t-storm/i.test(text)) return "storm";
  if (/snow|flurr|sleet|wintry|\bice\b/i.test(text)) return "snow";
  if (/rain|shower|drizzle/i.test(text)) return "rain";
  if (/fog|mist|haze|hazy/i.test(text)) return "fog";
  if (/partly|intermittent|mostly (sunny|clear)/i.test(text)) return "partly";
  return /cloud|overcast|dreary/i.test(text) ? "cloudy" : "clear";
}
/** The same from a WMO weather code. */
const skyOfCode = (c: number): Sky => (c >= 95 ? "storm" : (c >= 71 && c <= 77) || c === 85 || c === 86 ? "snow" : c >= 51 ? "rain" : c >= 45 ? "fog" : c === 3 ? "cloudy" : c ? "partly" : "clear");

/** NWS hours of a game, boiled down. Null when the forecast doesn't reach kickoff. */
export function readHours(hours: NwsHour[], start: string): Forecast | null {
  const t0 = Date.parse(start);
  const at = hours.find((h) => Date.parse(h.startTime) <= t0 && Date.parse(h.endTime) > t0);
  if (!at) return null;
  const game = hours.filter((h) => Date.parse(h.endTime) > t0 && Date.parse(h.startTime) < t0 + 3 * HOUR);
  const windy = game.reduce((a, b) => (mph(b.windSpeed) > mph(a.windSpeed) ? b : a));
  return {
    source: "NWS", temp: at.temperature, sky: skyOf(at.shortForecast), night: at.isDaytime === false, wind: mph(windy.windSpeed), windFrom: windy.windDirection,
    rain: Math.max(...game.map((h) => h.probabilityOfPrecipitation?.value ?? 0)), snow: game.some((h) => skyOf(h.shortForecast) === "snow"),
  };
}

export interface OpenMeteo { hourly: { time: string[]; temperature_2m: (number | null)[]; wind_speed_10m: (number | null)[]; precipitation_probability: (number | null)[]; weather_code: (number | null)[]; is_day: (number | null)[] } }
/** The same from Open-Meteo, whose times are GMT without saying so. */
export function readOpenMeteo({ hourly: h }: OpenMeteo, start: string): Forecast | null {
  const t0 = Date.parse(start), at = h.time.map((t) => Date.parse(`${t}Z`));
  const i = at.findIndex((t) => t <= t0 && t + HOUR > t0);
  const temp = h.temperature_2m[i], code = h.weather_code[i];
  if (temp == null || code == null) return null;
  const game = at.flatMap((t, n) => (t + HOUR > t0 && t < t0 + 3 * HOUR ? [n] : []));
  const most = (xs: (number | null)[]) => { const v = game.flatMap((n) => xs[n] ?? []); return v.length ? Math.round(Math.max(...v)) : undefined; };
  return { source: "Open-Meteo", temp: Math.round(temp), sky: skyOfCode(code), night: h.is_day[i] === 0, wind: most(h.wind_speed_10m), rain: most(h.precipitation_probability), snow: game.some((n) => skyOfCode(h.weather_code[n] ?? 0) === "snow") };
}

async function get<T>(url: string, revalidate: number): Promise<T> {
  const r = await fetch(url, { next: { revalidate, tags: ["weather"] }, headers: { "User-Agent": "nfl-kickoff-weather", Accept: "application/geo+json, application/json" }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return (await r.json()) as T;
}

export interface EspnVenue { indoor?: boolean; neutral?: boolean; weather?: { displayValue?: string; temperature?: number } }

async function fromNws(spot: string[], start: string) {
  const p = await get<{ properties: { forecastHourly: string } }>(`https://api.weather.gov/points/${spot.join(",")}`, 30 * 86400); // the stadium's spot on their grid rarely moves
  return readHours((await get<{ properties: { periods: NwsHour[] } }>(p.properties.forecastHourly, 1800)).properties.periods, start);
}
const fromOpenMeteo = async (spot: string[], start: string) => readOpenMeteo(await get<OpenMeteo>(
  `https://api.open-meteo.com/v1/forecast?latitude=${spot[0]}&longitude=${spot[1]}&hourly=temperature_2m,wind_speed_10m,precipitation_probability,weather_code,is_day&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=GMT&forecast_days=8`, 1800), start);

/** Forecasts are kept 30 minutes. Never throws: a source that fails is left out. */
export async function kickoffWeather(home: string, start: string, v: EspnVenue): Promise<GameWeather> {
  if (v.indoor) return { place: "indoor", ...(!v.neutral && ROOF_OPENS.has(home) && { canOpen: true }) };
  const spot = v.neutral ? undefined : STADIUM[home]?.map(String); // a neutral site isn't the home team's stadium
  const safe = (f: Promise<Forecast | null>) => f.catch((e) => { console.warn(`weather ${home}`, e); return null; });
  const got = spot ? await Promise.all([safe(fromNws(spot, start)), safe(fromOpenMeteo(spot, start))]) : [];
  const espn: Forecast | null = v.weather ? { source: "ESPN", temp: v.weather.temperature, sky: skyOf(v.weather.displayValue) } : null;
  return { place: !v.neutral && SOFI.has(home) ? "roof" : "open", forecasts: [...got, espn].filter((f): f is Forecast => !!f) };
}

const SKY_LABEL: Record<Sky, string> = { clear: "Clear", partly: "Partly cloudy", cloudy: "Cloudy", fog: "Fog", rain: "Rain", snow: "Snow", storm: "Storms" };
export interface WeatherView { sky?: Sky; night: boolean; label?: string; temp?: string; wind?: string; rain?: string; cold: boolean; windy: boolean; wet: boolean; differ: boolean }

/** All the sources as one line: their average, or the range when they're too far apart to average (8 degrees, 8 mph, 30% rain). */
export function summarize(fs: Forecast[]): WeatherView {
  const join = (key: "temp" | "wind" | "rain", gap: number) => {
    const v = fs.flatMap((f) => f[key] ?? []);
    if (!v.length) return undefined;
    const lo = Math.min(...v), hi = Math.max(...v), avg = Math.round(v.reduce((a, b) => a + b) / v.length), apart = hi - lo >= gap;
    return { avg, hi, apart, text: apart ? `${lo}–${hi}` : `${avg}` };
  };
  const temp = join("temp", 8), wind = join("wind", 8), rain = join("rain", 30);
  const chance = rain?.avg ?? 0, wetSky = fs.map((f) => f.sky).find(isWet);
  const falls: Sky = fs.some((f) => f.snow) ? "snow" : wetSky ?? "rain";
  const dry = fs.map((f) => f.sky).find((k) => k && !isWet(k)) ?? (wetSky && "cloudy");
  const wet = rain ? chance >= 50 : !!wetSky;
  const sky = wet || chance >= 25 ? falls : dry;
  const from = fs.find((f) => f.wind && f.windFrom)?.windFrom;
  return {
    sky, night: fs.some((f) => f.night), wet, differ: !!(temp?.apart || wind?.apart || rain?.apart || (rain && chance < 25 && wetSky)),
    label: sky && SKY_LABEL[sky] + (!rain || !isWet(sky) ? "" : wet ? " likely" : " possible"),
    temp: temp && `${temp.text}°`, wind: wind && `${wind.text} mph${from && !wind.apart ? ` ${from}` : ""}`, rain: rain && `${rain.text}%`,
    cold: !!temp && temp.avg <= 20, windy: (wind?.hi ?? 0) >= 15,
  };
}
