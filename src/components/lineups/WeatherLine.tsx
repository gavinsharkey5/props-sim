import FitRow from "@/components/FitRow";
import { IChevronDown } from "@/components/icons";
import { DomeIcon, DropIcon, FlakeIcon, SkyIcon, WindIcon } from "@/components/lineups/WeatherIcons";
import { cx } from "@/components/ui";
import { summarize, type Forecast, type GameWeather } from "@/lib/data/weather";

const SOURCE: Record<Forecast["source"], string> = { NWS: "National Weather Service", "Open-Meteo": "Open-Meteo", ESPN: "ESPN (AccuWeather)" };

/** An icon beside a value, with what it is in small text under it. Every part is the same size, and as wide from game to game, so they line up. */
function Part({ icon, warn, warnSmall, label, big, small, className }: { icon: React.ReactNode; warn?: boolean; warnSmall?: boolean; label: string; big?: string; small?: string; className?: string }) {
  return (
    <span title={label} className={cx("flex shrink-0 items-center gap-1.5 sm:gap-2.5", warn ? "text-warn" : "text-fg", className)}>
      {icon}<span className="sr-only">{label} </span>
      <span>
        <span className="block text-[16px] font-bold leading-5">{big ?? small}</span>
        {big && small && <span className={cx("block text-[12px] leading-4 sm:text-[13px]", warnSmall ? "text-warn" : "text-muted")}>{small}</span>}
      </span>
    </span>
  );
}

/** The kickoff forecast in moving icons and a few words, yellow where it could matter. Opens to show what each source says. */
export default function WeatherLine({ w }: { w?: GameWeather }) {
  if (!w) return null;
  const row = "min-h-14 items-center gap-2 whitespace-nowrap py-2 sm:gap-6", box = "border-t border-line px-3 sm:px-4", icon = "h-8 w-8 sm:h-9 sm:w-9";
  if (w.place === "dome") return <div className={box}><FitRow className={row}><Part label="Stadium" icon={<DomeIcon className={icon} />} big="Dome" /></FitRow></div>;
  const list = w.forecasts ?? [];
  if (!list.length) return <div className={box}><FitRow className={row}><span className="text-[15px] text-muted">No forecast yet</span></FitRow></div>;
  const v = summarize(list);
  const [, wind, from] = v.wind?.match(/^(\S+ mph) ?(.*)$/) ?? [];
  const snow = list.some((f) => f.snow), Fall = snow ? FlakeIcon : DropIcon;
  return (
    <details className={cx(box, "group")}>
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <FitRow className={row}>
          {(v.label || v.temp) && <Part label="Sky and temperature" warn={v.cold} warnSmall={v.wet} icon={<SkyIcon sky={v.sky ?? "cloudy"} night={v.night} className={icon} />} big={v.temp} small={v.label} className="min-w-[118px] sm:min-w-44" />}
          {wind && <Part label="Wind" warn={v.windy} icon={<WindIcon className="h-6 w-6 sm:h-7 sm:w-7" />} big={wind} small={`Wind${from ? ` ${from}` : ""}`} className="min-w-[100px] sm:min-w-36" />}
          {v.rain && <Part label="Chance of rain or snow" warn={v.wet} icon={<Fall className="h-6 w-6 sm:h-7 sm:w-7" />} big={v.rain} small={snow ? "Snow" : "Rain"} className="min-w-[84px]" />}
          <span title={v.differ ? "The forecasts are far apart. Open to compare them." : list.length > 1 ? "The forecasts agree. Open to compare them." : undefined} className={cx("ml-auto flex shrink-0 items-center gap-1 text-[13px]", v.differ ? "text-warn" : "text-muted")}>
            <span className="max-sm:sr-only">{v.differ ? "Sources differ" : `${list.length} source${list.length > 1 ? "s" : ""}`}</span>
            <IChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
          </span>
        </FitRow>
      </summary>
      <ul className="space-y-1 pb-2.5">
        {list.map((f) => {
          const s = summarize([f]);
          return (
            <li key={f.source} className="flex whitespace-nowrap text-[12px] text-muted sm:text-[14px]">
              <span className="w-[148px] shrink-0 sm:w-52">{f.source === "Open-Meteo" ? <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="hover:text-strong">{SOURCE[f.source]}</a> : SOURCE[f.source]}</span>
              <span className="text-fg">{[s.temp, s.wind && `Wind ${s.wind}`, s.rain ? `${f.snow ? "Snow" : "Rain"} ${s.rain}` : s.label].filter(Boolean).join(" · ")}</span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
