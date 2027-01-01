import { afterEach, describe, expect, it, vi } from "vitest";
import { kickoffWeather, readHours, readOpenMeteo, skyOf, summarize, type NwsHour } from "@/lib/data/weather";

const hour = (h: number, o: Partial<NwsHour> = {}): NwsHour => ({ startTime: `2027-01-03T${h}:00:00-05:00`, endTime: `2027-01-03T${h + 1}:00:00-05:00`, temperature: 30, windSpeed: "5 mph", windDirection: "N", shortForecast: "Clear", probabilityOfPrecipitation: { value: 0 }, ...o });
const start = "2027-01-03T18:25Z"; // 1:25 PM ET
const hours = [hour(12, { windSpeed: "40 mph" }), hour(13, { temperature: 28 }), hour(14, { windSpeed: "10 to 20 mph", windDirection: "NW" }), hour(15, { probabilityOfPrecipitation: { value: 60 }, shortForecast: "Snow Showers" }), hour(16), hour(17, { windSpeed: "50 mph" })];
const meteo = { hourly: { time: ["17", "18", "19", "20", "21", "22"].map((h) => `2027-01-03T${h}:00`), temperature_2m: [50, 29.6, 30, 30, 30, 30], wind_speed_10m: [60, 5, 17.6, 5, 5, 60], precipitation_probability: [0, 0, 55, 10, 0, 99], weather_code: [0, 3, 73, 3, 3, 95], is_day: [1, 1, 1, 1, 1, 0] } };
afterEach(() => vi.unstubAllGlobals());

describe("kickoff weather", () => {
  it("reads temperature at kickoff and the worst wind and rain of the game only, from both sources", () => {
    expect(readHours(hours, start)).toMatchObject({ temp: 28, sky: "clear", wind: 20, windFrom: "NW", rain: 60, snow: true });
    expect(readOpenMeteo(meteo, start)).toMatchObject({ temp: 30, sky: "cloudy", wind: 18, rain: 55, snow: true });
    expect(readHours(hours, "2027-01-09T18:00Z")).toBeNull();
    expect(readOpenMeteo(meteo, "2027-01-09T18:00Z")).toBeNull();
  });
  it("averages sources that agree", () => {
    expect(summarize([readHours(hours, start)!, readOpenMeteo(meteo, start)!])).toMatchObject({ label: "Snow likely", temp: "29°", wind: "19 mph NW", rain: "58%", windy: true, wet: true, differ: false });
  });
  it("shows the range when they don't", () => {
    const v = summarize([{ source: "NWS", temp: 56, sky: "rain", wind: 18, windFrom: "S", rain: 40 }, { source: "Open-Meteo", temp: 55, sky: "cloudy", wind: 4, rain: 5 }]);
    expect(v).toMatchObject({ temp: "56°", wind: "4–18 mph", rain: "5–40%", differ: true, wet: false });
    expect(summarize([{ source: "NWS", sky: "clear", rain: 0 }, { source: "ESPN", sky: "rain" }])).toMatchObject({ label: "Clear", differ: true });
  });
  it("puts forecast wording into a few skies", () => {
    expect(["Mostly Clear", "Intermittent clouds", "Mostly cloudy", "Chance Light Rain", "Showers", "Sunny", "Patchy Fog", undefined].map(skyOf)).toEqual(["partly", "partly", "cloudy", "rain", "rain", "clear", "fog", undefined]);
  });
  it("asks for no forecast in a dome or away from the home stadium, and skips sources that fail", async () => {
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    const f = vi.fn(async () => new Response("", { status: 500 })); vi.stubGlobal("fetch", f);
    const espn = { weather: { displayValue: "Cloudy", temperature: 43 } }, only = [{ source: "ESPN", temp: 43, sky: "cloudy" }];
    expect(await kickoffWeather("DAL", start, { indoor: true })).toEqual({ place: "dome" });
    expect(await kickoffWeather("DET", start, { indoor: true })).toEqual({ place: "dome" });
    expect(await kickoffWeather("CHI", start, { ...espn, neutral: true })).toEqual({ place: "open", forecasts: only });
    expect(await kickoffWeather("LAC", start, espn)).toEqual({ place: "dome" }); // SoFi has a roof, though ESPN doesn't call it indoors
    expect(f).not.toHaveBeenCalled();
    expect(await kickoffWeather("BUF", start, espn)).toEqual({ place: "open", forecasts: only });
    expect(f).toHaveBeenCalledTimes(2);
    quiet.mockRestore();
  });
});
