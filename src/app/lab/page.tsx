"use client";
/* Design lab: five redesigns of the news ticker + Grid filter bar (static mockups). */
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { cx } from "@/components/ui";

// ---------- sample data ----------
type Inj = { name: string; team: string; status: "OUT" | "DOUBT" | "Q" | "PROB" | "DAY"; what: string; back?: string; game: string; ago: string };
const INJ: Inj[] = [
  { name: "Victor Wembanyama", team: "SAS", status: "PROB", what: "L calf tightness", game: "SAS@CLE", ago: "12m" },
  { name: "Donovan Mitchell", team: "CLE", status: "Q", what: "R hamstring", game: "SAS@CLE", ago: "40m" },
  { name: "Jamal Murray", team: "DEN", status: "Q", what: "L ankle sprain", game: "DEN@POR", ago: "1h" },
  { name: "Deni Avdija", team: "POR", status: "OUT", what: "back strain", back: "Dec 19", game: "DEN@POR", ago: "2h" },
  { name: "Jerami Grant", team: "POR", status: "DOUBT", what: "knee soreness", game: "DEN@POR", ago: "3h" },
  { name: "Collin Gillespie", team: "PHX", status: "DAY", what: "R ankle sprain", game: "", ago: "11h" },
  { name: "Jalen Johnson", team: "ATL", status: "OUT", what: "L ankle sprain", back: "Dec 26", game: "", ago: "11h" },
];
const ST: Record<Inj["status"], string> = {
  OUT: "bg-neg/20 text-down", DOUBT: "bg-orange-500/20 text-orange-300", Q: "bg-warn/20 text-warn", PROB: "bg-pos/15 text-up", DAY: "bg-sky-500/15 text-sky-300",
};
const Status = ({ s }: { s: Inj["status"] }) => <span className={cx("rounded px-1.5 py-px text-[10px] font-bold tracking-wide", ST[s])}>{s}</span>;
const Item = ({ i, team = true }: { i: Inj; team?: boolean }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
    <span className="font-semibold text-fg">{i.name}</span>{team && <span className="text-[11px] text-dim">{i.team}</span>}
    <Status s={i.status} /><span className="text-muted">{i.what}{i.back && <span className="text-dim"> · back ~{i.back}</span>}</span>
  </span>
);

// ---------- small primitives ----------
const Seg = ({ items, on }: { items: string[]; on: string }) => (
  <div className="flex h-9 items-center rounded-lg border border-line bg-panel p-0.5 text-[13px]">
    {items.map((x) => <span key={x} className={cx("flex h-full items-center rounded-md px-3", x === on ? "bg-pos/15 font-semibold text-pos" : "text-muted")}>{x}</span>)}
  </div>
);
const Dd = ({ label, value, accent, w }: { label?: string; value: string; accent?: boolean; w?: string }) => (
  <span className={cx("flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-[13px]", accent ? "border-pos/50 bg-pos/10" : "border-line bg-panel", w)}>
    {label && <span className={accent ? "font-semibold text-pos" : "text-dim"}>{label}</span>}
    <span className="font-semibold text-fg">{value}</span><span className="ml-auto pl-1 text-[10px] text-dim">▾</span>
  </span>
);
const Btn = ({ children, primary, ghost }: { children: React.ReactNode; primary?: boolean; ghost?: boolean }) => (
  <span className={cx("flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold",
    primary ? "bg-pos text-black" : ghost ? "text-muted" : "border border-line bg-panel text-fg")}>{children}</span>
);
const Search = ({ w = "w-64" }: { w?: string }) => <span className={cx("flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-[13px] text-dim", w)}>⌕ Search players, teams…</span>;
const Chip = ({ children, x = true }: { children: React.ReactNode; x?: boolean }) => (
  <span className="flex h-7 items-center gap-1.5 rounded-full border border-line bg-panel-2 px-3 text-[12px] text-fg">{children}{x && <span className="text-dim">✕</span>}</span>
);
const Label = ({ children }: { children: React.ReactNode }) => <div className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-dim">{children}</div>;
const Games = () => (
  <div className="flex items-center gap-2">
    <span className="rounded-lg border border-line bg-panel px-3 py-1.5 text-[12px]"><b className="text-fg">Today</b> <span className="text-dim">· 2 games</span></span>
    <span className="rounded-lg border border-pos/60 bg-pos/10 px-3 py-1.5 text-[12px]"><b className="text-fg">SAS @ CLE</b> <span className="text-dim">8:11 PM</span></span>
    <span className="rounded-lg border border-line bg-panel px-3 py-1.5 text-[12px]"><b className="text-fg">DEN @ POR</b> <span className="text-dim">11:10 PM</span></span>
  </div>
);
const Odds = () => <span className="flex h-9 items-center gap-2 text-[12px] text-muted"><span className="h-2 w-2 rounded-full bg-pos" /> Live · prices 11:27 AM · <span className="text-dim">44,246 credits</span> <span className="ml-1 rounded-md border border-line px-2 py-1 text-fg">↻ Refresh</span></span>;

// ---------- 1. Command bar + filter chips ----------
function V1() {
  return (
    <div className="flex flex-col">
      <div className="flex h-9 items-center gap-6 overflow-hidden border-y border-line bg-panel/60 px-6 text-[12px]">
        <span className="shrink-0 font-bold uppercase tracking-wider text-warn">Injuries</span>
        {INJ.slice(0, 5).map((i) => <span key={i.name} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap"><Item i={i} /><span className="text-dim">· {i.ago}</span></span>)}
      </div>
      <div className="flex flex-col gap-3 px-6 py-4">
        <div className="flex items-center justify-between"><Games /><Odds /></div>
        <div className="flex items-center gap-3">
          <Dd value="NBA" w="w-24" />
          <Seg items={["Player", "Ladders", "Compact", "Full"]} on="Player" />
          <Dd label="Market" value="All markets" accent w="w-56" />
          <div className="ml-auto flex items-center gap-2"><Search /><Btn primary>↑ Upload projections</Btn><Btn>⋯</Btn></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-dim">Filters</span>
          <Chip x={false}>Bet types <b>13/13</b> ▾</Chip><Chip x={false}>Games <b>1 of 2</b> ▾</Chip><Chip x={false}>Pregame ▾</Chip>
          <Chip>Edge <b>22.5%+</b></Chip><Chip x={false}>ATD floor <b>1%</b></Chip><Chip x={false}>Odds <b>Any</b></Chip><Chip x={false}>Books <b>10/11</b> ▾</Chip><Chip x={false}>Alt lines <b>25% · 20% hit</b> ▾</Chip>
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
        <div className="flex flex-1 gap-2 overflow-hidden [&>span]:shrink-0 [&>span]:whitespace-nowrap">
          {INJ.filter((i) => i.game).map((i) => <span key={i.name} className="rounded-md border border-line bg-panel px-2.5 py-1"><Item i={i} /></span>)}
        </div>
        <span className="text-dim">‹ ›</span>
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

// ---------- 3. Left filter rail ----------
function V3() {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-4 border-y border-line bg-panel/60 px-6 py-2 text-[12px]">
        <span className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-1"><b className="text-fg">Injury report</b> <span className="text-down">2 OUT</span> <span className="text-orange-300">1 DOUBT</span> <span className="text-warn">2 Q</span> ▾</span>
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
          <div className="flex items-center gap-3"><Dd value="NBA" w="w-24" /><Seg items={["Player", "Ladders", "Compact", "Full"]} on="Player" /><div className="ml-auto flex gap-2"><Search /><Btn primary>↑ Upload projections</Btn><Btn>⋯</Btn></div></div>
          <div className="flex items-center justify-between"><Games /><Odds /></div>
          <div className="h-40 rounded-xl border border-dashed border-line text-center text-[12px] leading-[10rem] text-dim">Player cards…</div>
        </div>
      </div>
    </div>
  );
}

// ---------- 4. One line + Filters slide-over ----------
function V4() {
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
            <span className="flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-pos/50 px-3 text-[13px] font-semibold text-pos">☰ Filters <span className="rounded-full bg-pos px-1.5 text-[11px] text-black">3</span></span>
            <div className="ml-auto flex gap-2"><Search /><Btn primary>↑ Upload</Btn><Btn>⋯</Btn></div>
          </div>
          <div className="flex items-center gap-2"><Chip>Edge 22.5%+</Chip><Chip>Books 10 of 11</Chip><Chip>SAS @ CLE</Chip><span className="text-[12px] text-dim">Clear all</span></div>
        </div>
        <aside className="w-80 shrink-0 space-y-4 rounded-xl border border-line bg-panel-2 p-5 shadow-2xl">
          <div className="flex items-center justify-between"><b className="text-[14px] text-strong">Filters</b><span className="text-dim">✕</span></div>
          <div><Label>Bet types</Label><div className="flex flex-wrap gap-1.5">{["Main", "Combos", "Defense", "Specials", "1st Qtr"].map((x, i) => <Chip key={x} x={false}>{i < 3 ? "✓ " : ""}{x}</Chip>)}</div></div>
          <div><Label>Edge range</Label><div className="flex gap-2"><Dd value="22.5%" w="w-full" /><Dd value="Any" w="w-full" /></div></div>
          <div><Label>Odds range</Label><div className="flex gap-2"><Dd value="Any" w="w-full" /><Dd value="Any" w="w-full" /></div></div>
          <div><Label>Books</Label><div className="flex flex-wrap gap-1.5">{["DK", "FD", "MGM", "CZR", "BR", "FAN", "ESPN", "HR", "Kalshi", "Poly"].map((x) => <Chip key={x} x={false}>{x}</Chip>)}</div></div>
          <div><Label>Alt lines</Label><div className="flex gap-2"><Dd label="Edge" value="25%" w="w-full" /><Dd label="Hit" value="20%" w="w-full" /></div></div>
          <Btn primary>Apply</Btn>
        </aside>
      </div>
    </div>
  );
}

// ---------- 5. Compact header + single headline ticker ----------
function V5() {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-4 border-y border-line bg-panel/60 px-6 py-2 text-[12px]">
        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-warn" />
        <Item i={INJ[1]} /><span className="text-dim">· {INJ[1].ago}</span>
        <span className="ml-auto rounded-md border border-line px-2 py-0.5 text-muted">7 updates ▸</span>
      </div>
      <div className="flex flex-col gap-3 px-6 py-4">
        <div className="flex items-center gap-4 rounded-xl border border-line bg-panel px-4 py-3">
          <Dd value="NBA" w="w-24" /><Games /><div className="ml-auto"><Odds /></div>
        </div>
        <div className="flex items-center gap-2">
          <Seg items={["Player", "Ladders", "Compact", "Full"]} on="Player" />
          <span className="mx-2 h-6 w-px bg-line" />
          <Dd label="Market" value="All markets" accent w="w-48" /><Dd label="Edge" value="22.5%+" /><Dd label="Books" value="10/11" /><Btn ghost>+ More filters</Btn>
          <div className="ml-auto flex items-center gap-2"><Search w="w-56" /><Btn primary>↑ Upload</Btn><Btn>⤓</Btn><Btn>⚙</Btn></div>
        </div>
      </div>
    </div>
  );
}

const NAMES = ["Command bar + filter chips", "Grouped panel", "Left filter rail", "One line + Filters slide-over", "Compact header + headline ticker"];
function Lab() {
  const v = Number(useSearchParams().get("v") ?? 0);
  const all = [V1, V2, V3, V4, V5];
  const list = v ? [all[v - 1]] : all;
  return (
    <div className="min-h-screen bg-bg pb-10">
      {list.map((C, i) => {
        const n = v || i + 1;
        return (
          <section key={n} className="border-b border-line pb-4">
            <h2 className="px-6 pb-2 pt-5 text-[15px] font-bold text-strong">{n}. {NAMES[n - 1]}</h2>
            <C />
          </section>
        );
      })}
    </div>
  );
}
export default function Page() { return <Suspense><Lab /></Suspense>; }
