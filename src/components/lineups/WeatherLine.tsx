import FitRow from "@/components/FitRow";
import { ICheck, IChevronDown } from "@/components/icons";
import { DomeIcon, DropIcon, SkyIcon, WindIcon } from "@/components/lineups/WeatherIcons";
import { cx } from "@/components/ui";
import { summarize, type Forecast, type GameWeather } from "@/lib/data/weather";

const SOURCE: Record<Forecast["source"], string> = { NWS: "National Weather Service", "Open-Meteo": "Open-Meteo", ESPN: "ESPN (AccuWeather)" };

/** An icon beside a big number, with what it is in small text under it. */
function Part({ icon, warn, warnBig = warn, label, big, small }: { icon?: React.ReactNode; warn?: boolean; warnBig?: boolean; label: string; big?: string; small?: string }) {
  return (
    <span title={label} className={cx("flex items-center gap-1 sm:gap-2", warn ? "text-warn" : "text-fg")}>
      {icon}<span className="sr-only">{label} </span>
      <span className="leading-tight">
        {big && <span className={cx("block text-[18px] font-bold sm:text-[20px]", warnBig ? "text-warn" : "text-fg")}>{big}</span>}{" "}
        {small && <span className={cx("block", big ? "text-[13px] sm:text-[14px]" : "text-[15px] font-semibold sm:text-[16px]", big && !warn && "text-muted")}>{small}</span>}
      </span>
    </span>
  );
}

/** The kickoff forecast in moving icons and a few words, yellow where it could matter. Opens to show what each source says. */
export default function WeatherLine({ w }: { w?: GameWeather }) {
  if (!w) return null;
  const row = "items-center gap-2.5 whitespace-nowrap py-2.5 sm:gap-7", box = "border-t border-line px-3 sm:px-4";
  const dome = <DomeIcon className="h-9 w-9 sm:h-10 sm:w-10" />;
  if (w.place === "indoor") return <div className={box}><FitRow className={row}><Part label="Weather" icon={dome} small={w.canOpen ? "Indoors, roof can open" : "Indoors"} /></FitRow></div>;
  const list = w.forecasts ?? [];
  if (!list.length) return <div className={box}><FitRow className={row}><span className="text-[15px] text-muted">No forecast yet</span></FitRow></div>;
  const v = summarize(list), covered = w.place === "roof";
  const [, wind, from] = v.wind?.match(/^(\S+) mph ?(.*)$/) ?? [];
  return (
    <details className={cx(box, "group")}>
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <FitRow className={row}>
          {covered && <span title="Covered stadium" className="flex items-center gap-2 text-[16px] font-semibold"><DomeIcon className="h-6 w-6 sm:h-10 sm:w-10" /><span className="max-sm:sr-only">Covered</span></span>}
          {(v.label || v.temp) && <Part label="Sky and temperature" warn={v.wet && !covered} warnBig={v.cold && !covered} icon={<SkyIcon sky={v.sky ?? "cloudy"} night={v.night} className="h-10 w-10 sm:h-12 sm:w-12" />} big={v.temp} small={v.label} />}
          {wind && <Part label="Wind" warn={v.windy && !covered} icon={<WindIcon className="h-6 w-6 sm:h-8 sm:w-8" />} big={wind} small={`mph${from ? ` ${from}` : ""}`} />}
          {v.rain && <Part label="Chance of rain or snow" warn={v.wet && !covered} icon={<DropIcon className="h-5 w-5 sm:h-7 sm:w-7" />} big={v.rain} small={list.some((f) => f.snow) ? "snow" : "rain"} />}
          <span title={v.differ ? "The forecasts are far apart. Open to compare them." : list.length > 1 ? "The forecasts agree. Open to compare them." : undefined} className={cx("ml-auto flex items-center gap-1 text-[12px] leading-tight sm:text-[13px]", v.differ ? "text-warn" : "text-muted")}>
            {v.differ ? <span>Sources <span className="max-sm:block">differ</span></span> : list.length > 1 ? <><ICheck className="h-4 w-4 text-up max-sm:hidden" /><span>{list.length} <span className="max-sm:block">sources</span></span></> : "1 source"}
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
