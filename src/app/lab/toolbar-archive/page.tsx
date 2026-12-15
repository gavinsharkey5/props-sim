"use client";
/* Design lab: five redesigns of the news ticker + Grid filter bar (static mockups). */
import { useSearchParams } from "next/navigation";
import { Suspense, createContext, useContext, useEffect, useRef, useState } from "react";
import { cx, TeamLogo } from "@/components/ui";
import type { Team } from "@/lib/types";

// ---------- sample data ----------
type Inj = { long?: string; name: string; team: string; status: "OUT" | "DOUBT" | "Q" | "PROB" | "DAY"; what: string; back?: string; game: string; ago: string };
const INJ: Inj[] = [
  { name: "Victor Wembanyama", team: "SAS", status: "PROB", what: "L calf tightness", game: "SAS@CLE", ago: "12m" },
  { name: "Donovan Mitchell", team: "CLE", status: "Q", what: "R hamstring", game: "SAS@CLE", ago: "40m" },
  { name: "Jamal Murray", team: "DEN", status: "Q", what: "L ankle sprain", game: "DEN@POR", ago: "1h" },
  { name: "Deni Avdija", team: "POR", status: "OUT", what: "back strain", back: "Dec 19", game: "DEN@POR", ago: "2h" },
  { name: "Jerami Grant", team: "POR", status: "DOUBT", what: "knee soreness", game: "DEN@POR", ago: "3h" },
  { name: "Collin Gillespie", team: "PHX", status: "DAY", what: "R ankle sprain", game: "", ago: "11h" },
  { name: "Jalen Johnson", team: "ATL", status: "OUT", what: "L ankle sprain", back: "Dec 26", game: "", ago: "11h" },
];
const LONG: Record<string, string> = {
  "Victor Wembanyama": "Wembanyama (calf) is listed as probable for Monday's game against Cleveland. (ESPN)",
  "Donovan Mitchell": "Mitchell (hamstring) is questionable for Monday's game against the Spurs after missing practice Sunday. (team site)",
  "Jamal Murray": "Murray (ankle) is questionable for Monday's game in Portland. (ESPN)",
  "Deni Avdija": "Avdija (back) has been ruled out for Monday's game and is expected back around Dec 19. (The Athletic)",
  "Jerami Grant": "Grant (knee) is doubtful for Monday's game against the Nuggets. (ESPN)",
  "Collin Gillespie": "Gillespie (ankle) is day-to-day after leaving Saturday's game. (ESPN)",
  "Jalen Johnson": "Johnson (ankle) is out and is expected to return around Dec 26. (ESPN)",
};
const logo = (abbr: string) => `https://a.espncdn.com/i/teamlogos/nba/500/${abbr.toLowerCase() === "sas" ? "sa" : abbr.toLowerCase()}.png`;
const team = (abbr: string): Team => ({ id: abbr, sport: "NBA", abbr, name: abbr, color: "#334", record: "", logo: logo(abbr) } as Team);
const ST: Record<Inj["status"], string> = {
  OUT: "bg-neg/20 text-down", DOUBT: "bg-orange-500/20 text-orange-300", Q: "bg-warn/20 text-warn", PROB: "bg-pos/15 text-up", DAY: "bg-sky-500/15 text-sky-300",
};
const Status = ({ s }: { s: Inj["status"] }) => <span className={cx("rounded px-1.5 py-px text-[10px] font-bold tracking-wide", ST[s])}>{s}</span>;
const Item = ({ i, team: showTeam = true }: { i: Inj; team?: boolean }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={LONG[i.name]}>
    <TeamLogo team={team(i.team)} size={14} />
    <span className="font-semibold text-fg">{i.name}</span>{showTeam && <span className="text-[11px] text-dim">{i.team}</span>}
    <Status s={i.status} /><span className="text-muted">{i.what}{i.back && <span className="text-dim"> · back ~{i.back}</span>}</span>
  </span>
);

// ---------- small primitives (interactive) ----------
const MenuCtx = createContext<{ open: string | null; setOpen: (k: string | null) => void }>({ open: null, setOpen: () => {} });
function useMenu(key: string) {
  const { open, setOpen } = useContext(MenuCtx);
  return { isOpen: open === key, toggle: () => setOpen(open === key ? null : key), close: () => setOpen(null) };
}
let menuSeq = 0;
function useKey() { const r = useRef<string>(""); if (!r.current) r.current = `m${++menuSeq}`; return r.current; }

const Seg = ({ items, on }: { items: string[]; on: string }) => {
  const [v, setV] = useState(on);
  return (
    <div className="flex h-9 shrink-0 items-center rounded-lg border border-line bg-panel p-0.5 text-[13px]">
      {items.map((x) => <button key={x} onClick={() => setV(x)} className={cx("flex h-full items-center rounded-md px-3 transition-colors", x === v ? "bg-pos/15 font-semibold text-pos" : "text-muted hover:text-fg")}>{x}</button>)}
    </div>
  );
};
const OPTS: Record<string, string[]> = {
  NBA: ["NBA", "NFL", "CFB"],
  "All markets": ["All markets", "Points", "Rebounds", "Assists", "Threes", "Pts+Reb+Ast", "Pts+Reb", "Pts+Ast", "Reb+Ast", "Double-Double"],
  "22.5%+": ["10%+", "15%+", "20%+", "22.5%+", "25%+", "30%+"],
  "22.5%": ["10%", "15%", "20%", "22.5%", "25%", "30%"],
  Any: ["Any", "-200", "-150", "+100", "+200", "+300", "+500"],
  "10/11": ["11/11", "10/11"],
  "10 of 11": ["11 of 11", "10 of 11"],
  "13 of 13": ["13 of 13", "Main only", "Combos only"],
  "1 of 2": ["2 of 2", "1 of 2"],
  "SAS @ CLE": ["All games", "SAS @ CLE", "DEN @ POR"],
  "25%": ["15%", "20%", "25%", "30%"],
  "20% hit": ["10% hit", "15% hit", "20% hit", "25% hit"],
  "20%": ["10%", "15%", "20%", "25%"],
};
const Dd = ({ label, value, accent, w }: { label?: string; value: string; accent?: boolean; w?: string }) => {
  const [v, setV] = useState(value);
  const m = useMenu(useKey());
  const opts = OPTS[value] ?? [value];
  return (
    <span className={cx("relative shrink-0", w?.includes("w-full") && "min-w-0 flex-1")}>
      <button onClick={m.toggle} className={cx("flex h-9 w-full items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-left text-[13px] transition-colors hover:border-muted/50", accent ? "border-pos/50 bg-pos/10" : "border-line bg-panel", w)}>
        {label && <span className={accent ? "font-semibold text-pos" : "text-dim"}>{label}</span>}
        <span className="font-semibold text-fg">{v}</span><span className="ml-auto pl-1 text-[10px] text-dim">▾</span>
      </button>
      {m.isOpen && (
        <div className="absolute left-0 top-10 z-50 min-w-full rounded-lg border border-line bg-panel-2 p-1 shadow-2xl">
          {opts.map((o) => <button key={o} onClick={() => { setV(o); m.close(); }} className={cx("block w-full whitespace-nowrap rounded-md px-3 py-1.5 text-left text-[13px] hover:bg-panel", o === v ? "font-semibold text-pos" : "text-fg")}>{o}</button>)}
        </div>
      )}
    </span>
  );
};
const Btn = ({ children, primary, ghost, onClick }: { children: React.ReactNode; primary?: boolean; ghost?: boolean; onClick?: () => void }) => (
  <button onClick={onClick} className={cx("flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition-colors",
    primary ? "bg-pos text-black hover:bg-up" : ghost ? "text-muted hover:text-fg" : "border border-line bg-panel text-fg hover:border-muted/50")}>{children}</button>
);
const MoreMenu = () => {
  const m = useMenu(useKey());
  return (
    <span className="relative">
      <Btn onClick={m.toggle}>⋯</Btn>
      {m.isOpen && (
        <div className="absolute right-0 top-10 z-50 w-48 rounded-lg border border-line bg-panel-2 p-1 shadow-2xl">
          {["Export CSV", "Export XLSX", "Columns…", "Clear updates (30)", "Odds: American", "Show Edge % in cells"].map((o) => <button key={o} onClick={m.close} className="block w-full rounded-md px-3 py-1.5 text-left text-[13px] text-fg hover:bg-panel">{o}</button>)}
        </div>
      )}
    </span>
  );
};
const Search = ({ w = "w-64" }: { w?: string }) => <input placeholder="⌕  Search players, teams…" className={cx("h-9 shrink-0 rounded-lg border border-line bg-panel px-3 text-[13px] text-fg outline-none placeholder:text-dim focus:border-pos/60", w)} />;
const Chip = ({ children, x = true, opts }: { children: React.ReactNode; x?: boolean; opts?: string[] }) => {
  const [gone, setGone] = useState(false);
  const m = useMenu(useKey());
  if (gone) return null;
  return (
    <span className="relative">
      <button onClick={opts ? m.toggle : undefined} className="flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-panel-2 px-3 text-[12px] text-fg transition-colors hover:border-muted/50">
        {children}{x && <span onClick={(e) => { e.stopPropagation(); setGone(true); }} className="text-dim hover:text-fg">✕</span>}
      </button>
      {opts && m.isOpen && (
        <div className="absolute left-0 top-8 z-50 min-w-[160px] rounded-lg border border-line bg-panel-2 p-1 shadow-2xl">
          {opts.map((o) => <button key={o} onClick={m.close} className="block w-full whitespace-nowrap rounded-md px-3 py-1.5 text-left text-[12px] text-fg hover:bg-panel">{o}</button>)}
        </div>
      )}
    </span>
  );
};
const Label = ({ children }: { children: React.ReactNode }) => <div className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-dim">{children}</div>;
const Games = () => {
  const [sel, setSel] = useState<string[]>(["SAS@CLE"]);
  const tog = (g: string) => setSel((s) => (s.includes(g) ? s.filter((x) => x !== g) : [...s, g]));
  const G = ({ id, a, h, t }: { id: string; a: string; h: string; t: string }) => (
    <button onClick={() => tog(id)} className={cx("flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-1.5 text-[12px] transition-colors", sel.includes(id) ? "border-pos/60 bg-pos/10" : "border-line bg-panel hover:border-muted/50")}>
      <TeamLogo team={team(a)} size={18} /><b className="text-fg">{a}</b><span className="text-dim">@</span><TeamLogo team={team(h)} size={18} /><b className="text-fg">{h}</b><span className="text-dim">{t}</span>
    </button>
  );
  return (
    <div className="flex items-center gap-2">
      <button onClick={() => setSel([])} className={cx("shrink-0 rounded-lg border px-3 py-1.5 text-[12px]", sel.length ? "border-line bg-panel" : "border-pos/60 bg-pos/10")}><b className="text-fg">Today</b> <span className="text-dim">· 2 games</span></button>
      <G id="SAS@CLE" a="SAS" h="CLE" t="8:11 PM" /><G id="DEN@POR" a="DEN" h="POR" t="11:10 PM" />
    </div>
  );
};
const Odds = () => <span className="flex h-9 shrink-0 items-center gap-2 whitespace-nowrap text-[12px] text-muted"><span className="h-2 w-2 rounded-full bg-pos" /> Live · prices 11:27 AM · <span className="text-dim">44,246 credits</span> <Btn>↻ Refresh</Btn></span>;
const Marquee = ({ children }: { children: React.ReactNode }) => (
  <div className="news-ticker relative min-w-0 flex-1 overflow-hidden">
    <div className="news-track flex w-max gap-8" style={{ animationDuration: "40s" }}><div className="flex gap-8">{children}</div><div className="flex gap-8" aria-hidden>{children}</div></div>
  </div>
);

// ---------- 1. Command bar + filter chips ----------
function V1() {
  return (
    <div className="flex flex-col">
      <div className="flex h-9 items-center gap-6 border-y border-line bg-panel/60 px-6 text-[12px]">
        <span className="shrink-0 font-bold uppercase tracking-wider text-warn">Injuries</span>
        <Marquee>{INJ.map((i) => <span key={i.name} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap"><Item i={i} /><span className="text-dim">· {i.ago}</span></span>)}</Marquee>
      </div>
      <div className="flex flex-col gap-3 px-6 py-4">
        <div className="flex items-center justify-between"><Games /><Odds /></div>
        <div className="flex items-center gap-3">
          <Dd value="NBA" w="w-24" />
          <Seg items={["Player", "Ladders", "Compact", "Full"]} on="Player" />
          <Dd label="Market" value="All markets" accent w="w-56" />
          <div className="ml-auto flex items-center gap-2"><Search /><Btn primary>↑ Upload projections</Btn><MoreMenu /></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-dim">Filters</span>
          <Chip x={false} opts={["All markets", "Main", "Combos", "Defense", "Specials", "1st Quarter"]}>Bet types <b>13/13</b> ▾</Chip><Chip x={false} opts={["All games", "SAS @ CLE", "DEN @ POR"]}>Games <b>1 of 2</b> ▾</Chip><Chip x={false} opts={["Pregame", "Both", "Live"]}>Pregame ▾</Chip>
          <Chip>Edge <b>22.5%+</b></Chip><Chip x={false}>ATD floor <b>1%</b></Chip><Chip x={false} opts={["Any", "-200 to +300", "+100 to +500"]}>Odds <b>Any</b></Chip><Chip x={false} opts={["DraftKings ✓", "FanDuel ✓", "BetMGM ✓", "Caesars ✓", "Kalshi ✓", "Polymarket ✓", "Pinnacle"]}>Books <b>10/11</b> ▾</Chip><Chip x={false} opts={["Min edge 25%", "Min hit 20%", "Projection agrees ✓"]}>Alt lines <b>25% · 20% hit</b> ▾</Chip>
          <span className="ml-2 text-[12px] text-dim">Reset</span>
        </div>
      </div>
    </div>
  );
}

// ---------- 2. Grouped panel ----------
function V2() {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2 border-y border-line bg-panel/60 px-6 py-2 text-[12px]">
        <span className="shrink-0 rounded-md bg-panel-2 px-2 py-1 font-bold uppercase tracking-wider text-muted">Tonight</span>
        <V2Strip />
      </div>
      <div className="px-6 py-4">
        <div className="mb-3 flex items-center justify-between"><Games /><Odds /></div>
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4 rounded-xl border border-line bg-panel px-5 py-4">
          <div><Label>View</Label><div className="flex gap-2"><Dd value="NBA" w="w-24" /><Seg items={["Player", "Ladders", "Compact", "Full"]} on="Player" /></div></div>
          <div><Label>Markets</Label><div className="flex gap-2"><Dd value="All markets" accent w="w-44" /><Dd value="13 of 13" /></div></div>
          <div><Label>Games</Label><div className="flex gap-2"><Dd value="1 of 2" /><Seg items={["Pre", "All", "Live"]} on="Pre" /></div></div>
          <div><Label>Edge &amp; odds</Label><div className="flex gap-2"><Dd label="Edge" value="22.5%+" /><Dd label="Odds" value="Any" /><Dd label="Books" value="10/11" /></div></div>
          <div className="ml-auto flex gap-2"><Search w="w-52" /><Btn primary>↑ Upload</Btn><Btn>CSV</Btn></div>
        </div>
      </div>
    </div>
  );
}

function V2Strip() {
  const ref = useRef<HTMLDivElement>(null);
  const go = (d: number) => ref.current?.scrollBy({ left: d * 400, behavior: "smooth" });
  return (
    <>
      <div ref={ref} className="flex flex-1 gap-2 overflow-x-auto [scrollbar-width:none] [&>span]:shrink-0 [&>span]:whitespace-nowrap">
        {INJ.filter((i) => i.game).map((i) => <span key={i.name} className="rounded-md border border-line bg-panel px-2.5 py-1"><Item i={i} /></span>)}
      </div>
      <button onClick={() => go(-1)} className="rounded-md border border-line px-2 text-muted hover:text-fg">‹</button>
      <button onClick={() => go(1)} className="rounded-md border border-line px-2 text-muted hover:text-fg">›</button>
    </>
  );
}

// ---------- 3. Left filter rail ----------
function V3() {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-4 border-y border-line bg-panel/60 px-6 py-2 text-[12px]">
        <InjuryReport />
        <span className="text-muted">Latest: <Item i={INJ[0]} /> · {INJ[0].ago}</span>
      </div>
      <div className="flex gap-5 px-6 py-4">
        <aside className="w-64 shrink-0 space-y-4 rounded-xl border border-line bg-panel p-4">
          <div className="flex items-center justify-between"><b className="text-[13px] text-strong">Filters</b><span className="text-[12px] text-dim">Reset</span></div>
          <div><Label>Market</Label><Dd value="All markets" accent w="w-full" /></div>
          <div><Label>Bet types</Label><Dd value="13 of 13" w="w-full" /></div>
          <div><Label>Games</Label><Dd value="SAS @ CLE" w="w-full" /><div className="mt-2"><Seg items={["Pregame", "Both", "Live"]} on="Pregame" /></div></div>
          <div><Label>Edge</Label><div className="flex gap-2"><Dd value="22.5%" w="w-full" /><Dd value="Any" w="w-full" /></div></div>
          <div><Label>Odds</Label><div className="flex gap-2"><Dd value="Any" w="w-full" /><Dd value="Any" w="w-full" /></div></div>
          <div><Label>Books</Label><Dd value="10 of 11" w="w-full" /></div>
          <div><Label>Alt lines</Label><div className="flex gap-2"><Dd value="25%" w="w-full" /><Dd value="20% hit" w="w-full" /></div></div>
        </aside>
        <div className="flex flex-1 flex-col gap-3">
          <div className="flex items-center gap-3"><Dd value="NBA" w="w-24" /><Seg items={["Player", "Ladders", "Compact", "Full"]} on="Player" /><div className="ml-auto flex gap-2"><Search /><Btn primary>↑ Upload projections</Btn><MoreMenu /></div></div>
          <div className="flex items-center justify-between"><Games /><Odds /></div>
          <div className="h-40 rounded-xl border border-dashed border-line text-center text-[12px] leading-[10rem] text-dim">Player cards…</div>
        </div>
      </div>
    </div>
  );
}

function InjuryReport() {
  const m = useMenu(useKey());
  const teams = [...new Set(INJ.map((i) => i.team))];
  return (
    <span className="relative">
      <button onClick={m.toggle} className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-1 hover:border-muted/50"><b className="text-fg">Injury report</b> <span className="text-down">2 OUT</span> <span className="text-orange-300">1 DOUBT</span> <span className="text-warn">2 Q</span> ▾</button>
      {m.isOpen && (
        <div className="absolute left-0 top-9 z-50 w-[460px] space-y-3 rounded-xl border border-line bg-panel-2 p-4 shadow-2xl">
          {teams.map((t) => (
            <div key={t}>
              <div className="mb-1 flex items-center gap-2 text-[11px] font-bold text-muted"><TeamLogo team={team(t)} size={16} />{t}</div>
              {INJ.filter((i) => i.team === t).map((i) => <div key={i.name} className="flex items-center justify-between py-0.5"><Item i={i} team={false} /><span className="text-dim">{i.ago}</span></div>)}
            </div>
          ))}
        </div>
      )}
    </span>
  );
}

// ---------- 4. One line + Filters slide-over ----------
function V4() {
  const [open, setOpen] = useState(true);
  return (
    <div className="flex flex-col">
      <div className="flex h-9 items-center gap-5 overflow-hidden border-y border-line bg-panel/60 px-6 text-[12px]">
        {["SAS@CLE", "DEN@POR"].map((g) => (
          <span key={g} className="flex shrink-0 items-center gap-3 whitespace-nowrap"><b className="rounded bg-panel-2 px-2 py-0.5 text-[11px] text-muted">{g}</b>
            {INJ.filter((i) => i.game === g).map((i) => <span key={i.name} className="flex items-center gap-1.5"><span className="font-semibold text-fg">{i.name.split(" ").slice(-1)}</span><Status s={i.status} /><span className="text-muted">{i.what}</span></span>)}
          </span>
        ))}
      </div>
      <div className="relative flex gap-5 px-6 py-4">
        <div className="flex flex-1 flex-col gap-3">
          <div className="flex items-center justify-between"><Games /><Odds /></div>
          <div className="flex items-center gap-3">
            <Dd value="NBA" w="w-24" /><Seg items={["Player", "Ladders", "Compact", "Full"]} on="Player" />
            <Dd label="Market" value="All markets" accent w="w-52" />
            <button onClick={() => setOpen(!open)} className={cx("flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-pos/50 px-3 text-[13px] font-semibold text-pos", open && "bg-pos/10")}>☰ Filters <span className="rounded-full bg-pos px-1.5 text-[11px] text-black">3</span></button>
            <div className="ml-auto flex gap-2"><Search /><Btn primary>↑ Upload</Btn><MoreMenu /></div>
          </div>
          <div className="flex items-center gap-2"><Chip>Edge 22.5%+</Chip><Chip>Books 10 of 11</Chip><Chip>SAS @ CLE</Chip><span className="text-[12px] text-dim">Clear all</span></div>
        </div>
        {open && <aside className="w-80 shrink-0 space-y-4 rounded-xl border border-line bg-panel-2 p-5 shadow-2xl">
          <div className="flex items-center justify-between"><b className="text-[14px] text-strong">Filters</b><button onClick={() => setOpen(false)} className="text-dim hover:text-fg">✕</button></div>
          <div><Label>Bet types</Label><div className="flex flex-wrap gap-1.5">{["Main", "Combos", "Defense", "Specials", "1st Qtr"].map((x, i) => <Toggle key={x} on={i < 3}>{x}</Toggle>)}</div></div>
          <div><Label>Edge range</Label><div className="flex gap-2"><Dd value="22.5%" w="w-full" /><Dd value="Any" w="w-full" /></div></div>
          <div><Label>Odds range</Label><div className="flex gap-2"><Dd value="Any" w="w-full" /><Dd value="Any" w="w-full" /></div></div>
          <div><Label>Books</Label><div className="flex flex-wrap gap-1.5">{["DK", "FD", "MGM", "CZR", "BR", "FAN", "ESPN", "HR", "Kalshi", "Poly", "Pinnacle"].map((x) => <Toggle key={x} on={x !== "Pinnacle"}>{x}</Toggle>)}</div></div>
          <div><Label>Alt lines</Label><div className="flex gap-2"><Dd label="Edge" value="25%" w="w-full" /><Dd label="Hit" value="20%" w="w-full" /></div></div>
          <Btn primary onClick={() => setOpen(false)}>Apply</Btn>
        </aside>}
      </div>
    </div>
  );
}

function Toggle({ on, children }: { on: boolean; children: React.ReactNode }) {
  const [v, setV] = useState(on);
  return <button onClick={() => setV(!v)} className={cx("flex h-7 items-center gap-1 rounded-full border px-3 text-[12px]", v ? "border-pos/50 bg-pos/10 text-pos" : "border-line bg-panel-2 text-muted")}>{v && "✓ "}{children}</button>;
}

// ---------- 5. Compact header + single headline ticker ----------
function V5() {
  const [all, setAll] = useState(false);
  const [more, setMore] = useState(false);
  const [idx, setIdx] = useState(1);
  useEffect(() => { const t = setInterval(() => setIdx((i) => (i + 1) % INJ.length), 4000); return () => clearInterval(t); }, []);
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-4 border-y border-line bg-panel/60 px-6 py-2 text-[12px]">
        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-warn" />
        <Item i={INJ[idx]} /><span className="text-dim">· {INJ[idx].ago}</span>
        <button onClick={() => setAll(!all)} className="ml-auto rounded-md border border-line px-2 py-0.5 text-muted hover:text-fg">{all ? "Hide updates ▾" : "7 updates ▸"}</button>
      </div>
      {all && <div className="grid grid-cols-2 gap-x-8 gap-y-1.5 border-b border-line bg-panel/40 px-6 py-3 text-[12px]">{INJ.map((i) => <div key={i.name} className="flex items-center justify-between"><Item i={i} /><span className="text-dim">{i.ago}</span></div>)}</div>}
      <div className="flex flex-col gap-3 px-6 py-4">
        <div className="flex items-center gap-4 rounded-xl border border-line bg-panel px-4 py-3">
          <Dd value="NBA" w="w-24" /><Games /><div className="ml-auto"><Odds /></div>
        </div>
        <div className="flex items-center gap-2">
          <Seg items={["Player", "Ladders", "Compact", "Full"]} on="Player" />
          <span className="mx-2 h-6 w-px bg-line" />
          <Dd label="Market" value="All markets" accent w="w-48" /><Dd label="Edge" value="22.5%+" /><Dd label="Books" value="10/11" /><Btn ghost onClick={() => setMore(!more)}>{more ? "− Fewer filters" : "+ More filters"}</Btn>
          <div className="ml-auto flex items-center gap-2"><Search w="w-56" /><Btn primary>↑ Upload</Btn><MoreMenu /></div>
        </div>
        {more && <div className="flex flex-wrap items-center gap-2"><Dd label="Bet types" value="13 of 13" /><Dd label="Games" value="1 of 2" /><Seg items={["Pregame", "Both", "Live"]} on="Pregame" /><Dd label="Odds" value="Any" /><Dd label="ATD floor" value="20%" /><Dd label="Alt edge" value="25%" /><Dd label="Alt hit" value="20% hit" /></div>}
      </div>
    </div>
  );
}

const NAMES = ["Command bar + filter chips", "Grouped panel", "Left filter rail", "One line + Filters slide-over", "Compact header + headline ticker"];
function Lab() {
  const q = Number(useSearchParams().get("v") ?? 0);
  const [v, setV] = useState(q || 1);
  const [open, setOpen] = useState<string | null>(null);
  const all = [V1, V2, V3, V4, V5];
  const C = all[v - 1];
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("button,input")) setOpen(null); };
    document.addEventListener("click", h);
    return () => document.removeEventListener("click", h);
  }, []);
  return (
    <MenuCtx.Provider value={{ open, setOpen }}>
      <div className="min-h-screen bg-bg pb-10">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-6 py-3">
          <span className="mr-2 text-[11px] font-bold uppercase tracking-wider text-dim">Archived toolbar mockups · 5 is live on Grid</span>
          {NAMES.map((n, i) => (
            <button key={n} onClick={() => { setV(i + 1); setOpen(null); }} className={cx("rounded-lg border px-3 py-1.5 text-[13px]", v === i + 1 ? "border-pos/60 bg-pos/10 font-semibold text-pos" : "border-line text-muted hover:text-fg")}>{i + 1}. {n}</button>
          ))}
        </div>
        <section className="pb-4" key={v}>
          <h2 className="px-6 pb-2 pt-5 text-[15px] font-bold text-strong">{v}. {NAMES[v - 1]}</h2>
          <C />
          <p className="px-6 pt-6 text-[12px] text-dim">Sample data. Click the tabs, dropdowns, chips and buttons; hover an injury for the full note. Nothing here changes your real filters.</p>
        </section>
      </div>
    </MenuCtx.Provider>
  );
}
export default function Page() { return <Suspense><Lab /></Suspense>; }
