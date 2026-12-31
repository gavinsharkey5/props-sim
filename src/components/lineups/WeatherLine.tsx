import FitRow from "@/components/FitRow";
import { ICheck, IChevronDown, ICloud, ICloudSun, IDrop, IFog, IMoon, IRain, IRoof, ISnow, IStorm, ISun, IWind } from "@/components/icons";
import { cx } from "@/components/ui";
import { summarize, type Forecast, type GameWeather, type Sky } from "@/lib/data/weather";

const ICON = { clear: ISun, partly: ICloudSun, cloudy: ICloud, fog: IFog, rain: IRain, snow: ISnow, storm: IStorm } satisfies Record<Sky, unknown>;
const SOURCE: Record<Forecast["source"], string> = { NWS: "National Weather Service", "Open-Meteo": "Open-Meteo", ESPN: "ESPN (AccuWeather)" };

function Part({ icon, warn, label, children }: { icon?: React.ReactNode; warn?: boolean; label: string; children: React.ReactNode }) {
  return <span title={label} className={cx("flex items-center gap-1", warn ? "font-semibold text-warn" : "text-fg")}>{icon}<span className="sr-only">{label} </span>{children}</span>;
}

/** The kickoff forecast in icons and a few words, yellow where it could matter. Opens to show what each source says. */
export default function WeatherLine({ w }: { w?: GameWeather }) {
  if (!w) return null;
  const row = "items-center gap-3 whitespace-nowrap py-2 text-[13px]", box = "border-t border-line px-3 sm:px-4";
  if (w.place === "indoor") return <div className={box}><FitRow className={row}><Part label="Weather" icon={<IRoof />}>{w.canOpen ? "Indoors, roof can open" : "Indoors"}</Part></FitRow></div>;
  const list = w.forecasts ?? [];
  if (!list.length) return <div className={box}><FitRow className={row}><span className="text-muted">No forecast yet</span></FitRow></div>;
  const v = summarize(list), covered = w.place === "roof";
  const Icon = v.sky === "clear" && v.night ? IMoon : ICON[v.sky ?? "cloudy"];
  return (
    <details className={cx(box, "group")}>
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <FitRow className={row}>
          {covered && <Part label="Stadium" icon={<IRoof />}>Covered</Part>}
          {v.label && <Part label="Sky" warn={v.wet && !covered} icon={<Icon className="h-[18px] w-[18px]" />}>{v.label}</Part>}
          {v.temp && <Part label="Temperature" warn={v.cold && !covered}>{v.temp}</Part>}
          {v.wind && <Part label="Wind" warn={v.windy && !covered} icon={<IWind />}>{v.wind}</Part>}
          {v.rain && <Part label="Chance of rain or snow" warn={v.wet && !covered} icon={<IDrop className="h-3.5 w-3.5" />}>{v.rain}</Part>}
          <span title={v.differ ? "The forecasts are far apart. Open to compare them." : list.length > 1 ? "The forecasts agree. Open to compare them." : undefined} className={cx("ml-auto flex items-center gap-1 text-[12px]", v.differ ? "text-warn" : "text-muted")}>
            {v.differ ? "Sources differ" : list.length > 1 ? <><ICheck className="h-3.5 w-3.5 text-up" />{list.length} sources</> : "1 source"}
            <IChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
          </span>
        </FitRow>
      </summary>
      <ul className="space-y-1 pb-2.5">
        {list.map((f) => {
          const s = summarize([f]);
          return (
            <li key={f.source} className="flex whitespace-nowrap text-[11px] text-muted sm:text-[12px]">
              <span className="w-[140px] shrink-0 sm:w-44">{f.source === "Open-Meteo" ? <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="hover:text-strong">{SOURCE[f.source]}</a> : SOURCE[f.source]}</span>
              <span className="text-fg">{[s.temp, s.wind && `Wind ${s.wind}`, s.rain ? `${f.snow ? "Snow" : "Rain"} ${s.rain}` : s.label].filter(Boolean).join(" · ")}</span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
