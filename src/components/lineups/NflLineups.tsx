"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import FitRow from "@/components/FitRow";
import UnderdogPosts from "@/components/lineups/UnderdogPosts";
import WeatherLine from "@/components/lineups/WeatherLine";
import { InfoTip, TAB_BAR, tabCls } from "@/components/plays/common";
import { SportTitleLogo } from "@/components/shell/nav";
import { CHIP, GameMark, DepthBadge, TINTS, Headshot, StarMark, TeamLogo, TeamMark, cx, fmtDay, fmtTime } from "@/components/ui";
import type { NflBoard, NflGame, NflPlayer, NflTeamLineup } from "@/lib/data/nflLineups";
import type { UnitRank as Ranks } from "@/lib/data/unitRanks";
import type { UnderdogPost } from "@/lib/data/underdog";
import { injuryBadge, injuryText } from "@/lib/injury";
import { baseDefense, fieldSpots, PHONE_H, PHONE_LOS, WIDE_H, WIDE_LOS, twoTightEnds, type Placed } from "@/lib/nflField";
import { shortName } from "@/lib/names";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import { useNflLineups } from "@/store/lineups";

type View = "field" | "table";
/** Who is on the field: three receivers or two tight ends, five defensive backs or four. */
type Sets = { off: "11" | "12"; def: "nickel" | "base" };
const LINE = "text-[15px] font-bold tabular-nums text-strong";
const VIEW_KEY = "propsim-nfl-lineups-view";
const OUT = /^(Out|Injured Reserve|Suspension)$/;
const pct = (n?: number) => (n == null ? "" : `${Math.round(n * 100)}%`);
const about = (posts: UnderdogPost[], g: NflGame) => posts.filter((p) => p.teams.includes(g.away) || p.teams.includes(g.home));
const photo = (id: string) => `https://a.espncdn.com/i/headshots/nfl/players/full/${id}.png`;
const SNAPS_TIP = "Average share of his side's snaps, last 4 games he played";
const tipFor = (p: NflPlayer) => [p.name, p.string && ["starter", "2nd string", "3rd string or lower"][p.string - 1], p.status && injuryText({ ...p, status: p.status, date: "" }), p.snaps != null && `plays ${pct(p.snaps)} of snaps`].filter(Boolean).join(", ");

/** On the star list, or starred by you on Player Cards. */
function useStar() {
  const mine = useApp((s) => s.grid.pvStars);
  return (p?: NflPlayer) => !!p && (!!p.star || !!mine?.includes(`NFL-${p.id}`));
}

/** This week's NFL lineups on a field, one matchup at a time, or every injury in a table. */
export default function NflLineups() {
  const { board, at, failed, posts } = useNflLineups();
  const { slate } = useSportData("NFL"); // players with props link to their page
  const [view, setView] = useState<View>("field");
  const [picked, setPicked] = useState<string | null>(null);
  const [sets, setSets] = useState<Sets>({ off: "11", def: "nickel" }); // kept from game to game
  useEffect(() => { try { if (localStorage.getItem(VIEW_KEY) === "table") setView("table"); } catch { /* storage blocked */ } }, []);
  const pickView = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ } };
  const linked = useMemo(() => new Set(Object.keys(slate?.players ?? {})), [slate]);
  const games = board?.games ?? [];
  const chosen = games.find((g) => g.id === picked);
  const game = chosen ?? games.find((g) => g.state !== "post") ?? games[0];
  return (
    <div className="mx-auto max-w-[1200px] space-y-4 pb-6 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 max-sm:w-full">
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport="NFL" /> Lineups</h1>
          <FitRow className="mt-1 gap-2 whitespace-nowrap text-[14px] text-muted">
            <span>{!board ? (failed ? "Couldn't load lineups" : "Loading lineups…") : `${board.week} · Expected starters`}</span>
            {at && <span>· Updated {fmtTime(at)}</span>}
            {board && <span>· ESPN</span>}
            {board && failed && <span className="text-warn">· Can&apos;t refresh right now</span>}
          </FitRow>
        </div>
        <div role="tablist" aria-label="View" className={cx("flex", TAB_BAR)}>
          {(["field", "table"] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => pickView(v)} className={tabCls(view === v)}>{v === "field" ? "Field" : "Injury Table"}</button>)}
        </div>
      </div>
      {!board && failed && <div className="rounded-xl bg-panel p-10 text-center text-muted">Lineups aren&apos;t loading. Trying again every minute.</div>}
      {board && !games.length && <div className="rounded-xl bg-panel p-10 text-center text-muted">No NFL games this week.</div>}
      {board && game && <>
        <GamePicker board={board} all={view === "table"} on={view === "table" ? chosen?.id : game.id} onPick={setPicked} />
        {view === "field" ? <Matchup key={game.id} board={board} game={game} posts={posts} linked={linked} sets={sets} onSets={(s) => setSets({ ...sets, ...s })} /> : <InjuryTable board={board} games={chosen ? [chosen] : games} posts={posts} linked={linked} />}
      </>}
    </div>
  );
}

function GamePicker({ board, all, on, onPick }: { board: NflBoard; all: boolean; on?: string; onPick: (id: string | null) => void }) {
  const cls = (active: boolean) => cx("flex h-12 shrink-0 flex-col items-center justify-center whitespace-nowrap rounded-lg border px-3 text-[11px]", active ? "border-line-2 bg-line-2 text-strong" : "border-line bg-panel text-muted hover:bg-panel-2");
  return (
    <div role="group" aria-label="Game" className="no-scrollbar flex gap-1.5 overflow-x-auto">
      {all && <button aria-pressed={!on} onClick={() => onPick(null)} className={cx(cls(!on), "text-[13px] font-semibold")}>All Games</button>}
      {board.games.map((g) => {
        const [a, h] = [board.teams[g.away]?.team, board.teams[g.home]?.team];
        return (
          <button key={g.id} aria-pressed={on === g.id} aria-label={`${a?.name ?? g.away} at ${h?.name ?? g.home}`} onClick={() => onPick(g.id)} className={cls(on === g.id)}>
            <GameMark away={a} home={h} size={20} />
            <span>{g.state === "in" ? <b className="text-up">Live</b> : g.state === "post" ? "Final" : `${fmtDay(g.start)} ${fmtTime(g.start)}`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A two-line dropdown like PFF's. The phone's own picker opens on top of it. */
function Pick({ label, value, options, onPick }: { label: string; value: string; options: { key: string; text: string; off?: boolean }[]; onPick: (key: string) => void }) {
  return (
    <label className="relative block min-w-0 cursor-pointer rounded-lg border border-line-2 bg-panel-2 py-1.5 pl-2 pr-4 focus-within:ring-2 focus-within:ring-accent hover:border-dim sm:min-w-[136px] sm:pl-2.5 sm:pr-6">
      <span className="block whitespace-nowrap text-[min(10px,2.3vw)] font-bold uppercase leading-[13px] text-dim sm:tracking-wide">{label}</span>
      <span aria-hidden className="block whitespace-nowrap text-[min(13px,3.2vw)] font-semibold leading-[18px] text-strong sm:text-[14px]">{options.find((o) => o.key === value)?.text}</span>
      <svg aria-hidden viewBox="0 0 10 6" className="absolute right-1.5 top-1/2 h-1.5 w-2 sm:right-2 sm:w-2.5 -translate-y-1/2 fill-current text-muted"><path d="M0 0h10L5 6z" /></svg>
      <select value={value} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer text-[16px] opacity-0">
        {options.map((o) => <option key={o.key} value={o.key} disabled={o.off} className="bg-panel text-fg">{o.text}</option>)}
      </select>
    </label>
  );
}

/** A big value with what it is in small text centered under it. */
function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="block shrink-0 text-center">
      <span className="block text-[17px] font-bold leading-6 tabular-nums text-strong sm:text-[18px]">{children}</span>
      <span className="block text-[12px] font-normal leading-4 text-muted sm:text-[13px]">{label}</span>
    </span>
  );
}

/** A rank of 32, green for the best and red for the worst. Same cutoffs as the Model page. */
const RankOf32 = ({ n }: { n: number }) => <span className={cx(CHIP, "leading-5 tabular-nums", n <= 6 ? TINTS[0] : n <= 12 ? TINTS[1] : n <= 20 ? "bg-panel-2 text-fg" : n <= 26 ? TINTS[3] : TINTS[4])}>#{n}</span>;

/** A unit's overall rank. Hover or tap shows how it ranks on passes and on runs. */
function UnitRank({ t, unit, r }: { t: NflTeamLineup; unit: "Offense" | "Defense"; r?: Ranks }) {
  if (!r) return null;
  const rows: [string, number][] = [[unit === "Offense" ? "Passing" : "Against the Pass", r.pass], [unit === "Offense" ? "Running" : "Against the Run", r.run], ["Overall", r.all]];
  return (
    <InfoTip room={180} label={`${t.team.name} ${unit.toLowerCase()}, ranked ${r.all} of 32`}
      icon={<Stat label={unit}><span className="flex items-center justify-center gap-1.5"><TeamMark team={t.team} size={20} /><RankOf32 n={r.all} /></span></Stat>}
      text={<>
        <span className="mb-1.5 flex items-center gap-1.5 text-[13.5px] font-bold text-strong"><TeamMark team={t.team} size={18} />{t.team.abbr} {unit}</span>
        {rows.map(([name, n]) => <span key={name} className="flex items-center justify-between py-0.5 text-[13.5px]">{name}<RankOf32 n={n} /></span>)}
        <span className="mt-1.5 block text-[11.5px] text-muted">1 = best of 32, by expected points per play this season</span>
      </>} />
  );
}

function Matchup({ board, game, posts, linked, sets, onSets }: { board: NflBoard; game: NflGame; posts: UnderdogPost[]; linked: Set<string>; sets: Sets; onSets: (s: Partial<Sets>) => void }) {
  const [ball, setBall] = useState<"away" | "home">("away");
  const teams = [board.teams[game.away], board.teams[game.home]];
  const [off, def] = ball === "away" ? teams : [teams[1], teams[0]];
  if (!off || !def) return <div className="rounded-xl bg-panel p-10 text-center text-muted">ESPN&apos;s depth chart for this game isn&apos;t loading. Trying again every minute.</div>;
  const two = sets.off === "12" && !!off.te2, hasNickel = def.defense.some((s) => s.slot === "nb"), four = !hasNickel || (sets.def === "base" && !!def.base);
  return (
    <div className="space-y-4">
      <section aria-label={`${off.team.name} offense against ${def.team.name} defense`} className="overflow-hidden rounded-xl bg-panel">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 sm:px-4">
          <div className="grid grid-cols-[5fr_6fr_6fr] gap-1.5 max-sm:w-full sm:flex">
            <Pick label={`${teams[0].team.abbr} Unit`} value={ball === "away" ? "offense" : "defense"} options={[{ key: "offense", text: "Offense" }, { key: "defense", text: "Defense" }]} onPick={(k) => setBall(k === "offense" ? "away" : "home")} />
            {teams.map((t) => (t === off
              ? <Pick key={t.team.abbr} label={`${t.team.abbr} Personnel`} value={two ? "12" : "11"} options={[{ key: "11", text: "11 (3 WR)" }, { key: "12", text: "12 (2 TE)", off: !off.te2 }]} onPick={(k) => onSets({ off: k as Sets["off"] })} />
              : <Pick key={t.team.abbr} label={`${t.team.abbr} Personnel`} value={four ? "base" : "nickel"} options={[{ key: "nickel", text: "Nickel (5 DB)", off: !hasNickel }, { key: "base", text: "Base (4 DB)", off: hasNickel && !def.base }]} onPick={(k) => onSets({ def: k as Sets["def"] })} />))}
          </div>
          <FitRow className="grow items-center justify-between gap-4 whitespace-nowrap max-sm:w-full sm:gap-6">
            <div className="flex shrink-0 gap-4 empty:hidden sm:gap-8 lg:mx-auto">
              <UnitRank t={off} unit="Offense" r={board.ranks?.[off.team.abbr]?.off} />
              <UnitRank t={def} unit="Defense" r={board.ranks?.[def.team.abbr]?.def} />
            </div>
            <div className="flex shrink-0 gap-4 empty:hidden sm:gap-6">
              {game.line && <Stat label="Spread">{game.line}</Stat>}
              {game.total && <Stat label="Over/Under">{game.total}</Stat>}
            </div>
          </FitRow>
        </div>
        <WeatherLine w={game.weather} />
        <Field off={two ? { ...off, offense: twoTightEnds(off) } : off} def={four ? { ...def, defense: baseDefense(def) } : def} linked={linked} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-[12px] text-muted sm:px-4">
          <span><b className="text-fg">%</b> Snaps played, last 4 games</span>
          <span className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-full border-2 border-neg sm:hidden" /><span className="h-3 w-5 rounded bg-neg/40 max-sm:hidden" />Out at that spot</span>
          <span className="flex items-center gap-1.5"><StarMark small />Your stars</span>
          <span className="flex items-center gap-1.5"><DepthBadge n={1} small />Starter</span>
          <span className="flex items-center gap-1.5"><DepthBadge n={2} small />2nd string</span>
          <span className="flex items-center gap-1.5"><DepthBadge n={3} small />3rd string or lower</span>
          {board.ranks?.[off.team.abbr] && <span><b className="text-fg">#</b> Overall rank of 32, by expected points per play (nflverse)</span>}
          <span>WR and CB spots are estimates</span>
          {two && <span>2 TE lineup is an estimate from snap counts</span>}
        </div>
      </section>
      <div className="overflow-hidden rounded-xl bg-panel empty:hidden [&>div]:border-t-0"><UnderdogPosts sport="NFL" days posts={about(posts, game)} sides={[game.away, game.home]} teams={teams.map((t) => t.team)} max={8} /></div>
      <section aria-label="Injuries" className="grid grid-cols-2 divide-x divide-line overflow-hidden rounded-xl bg-panel">
        {teams.map((t) => <InjuryList key={t.team.abbr} t={t} linked={linked} />)}
      </section>
    </div>
  );
}

function Field({ off, def, linked }: { off: NflTeamLineup; def: NflTeamLineup; linked: Set<string> }) {
  const placed = fieldSpots(off.offense, def.defense);
  const names = placed.flatMap((p) => [p.spot.player, ...p.spot.missing]).flatMap((p) => (p ? [p.name] : []));
  return (
    <div className="@container/field border-t border-line">
      <div className="relative h-[var(--ph)] overflow-hidden @[820px]:h-[var(--wh)]" style={{ "--ph": `${PHONE_H}px`, "--wh": `${WIDE_H}px`, backgroundImage: "repeating-linear-gradient(to bottom, transparent 0 57px, color-mix(in srgb, var(--color-line) 55%, transparent) 57px 58px)" } as React.CSSProperties}>
        {[def, off].map((t, n) => (
          <div key={t.team.abbr} aria-hidden className={cx("pointer-events-none absolute inset-x-0 flex h-1/2 items-center justify-center opacity-[0.07]", n ? "bottom-0" : "top-0")}><TeamLogo team={t.team} size={230} /></div>
        ))}
        <div aria-hidden className="absolute inset-x-0 top-[var(--p)] h-[3px] bg-sky-500/70 @[820px]:top-[var(--w)]" style={{ "--p": `${PHONE_LOS}px`, "--w": `${WIDE_LOS}px` } as React.CSSProperties} />
        <span className="absolute left-2 top-2 flex items-center gap-1 text-[11px] font-bold text-muted @[820px]:left-4 @[820px]:text-[13px]"><TeamLogo team={def.team} size={18} /><span className="hidden @[820px]:inline">Defense</span></span>
        <span className="absolute bottom-2 left-2 flex items-center gap-1 text-[11px] font-bold text-muted @[820px]:left-4 @[820px]:text-[13px]"><TeamLogo team={off.team} size={18} /><span className="hidden @[820px]:inline">Offense</span></span>
        {placed.map((p) => <Spot key={`${p.spot.slot}`} p={p} names={names} linked={linked} />)}
      </div>
    </div>
  );
}

/** The longest name still fits on one line: text shrinks with the length, inside a card that is its own container. */
const size = (text: string, max: number, room = 94, taken = 0) => `min(${max}px, calc((${room}cqw - ${taken}px) / ${Math.max(1, text.length * 0.64).toFixed(2)}))`;

/** Phones: from each letter's own width (Inter semibold), so long last names stay as big as they can. */
const ems = (text: string) => [...text].reduce((n, c) => n + (/[ilIj.'’ ]/.test(c) ? 0.3 : /[rtf-]/.test(c) ? 0.43 : /[mwMW]/.test(c) ? 0.96 : /[A-Z]/.test(c) ? 0.75 : 0.62), 0);
const slim = (text: string, max: number, room = 91) => `min(${max}px, calc(${room}cqw / ${Math.max(1, ems(text)).toFixed(2)}))`;
const lastName = (name: string) => name.replace(/^\S+\s+/, "").replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/, "");

function Spot({ p: { spot, wide, phone }, names, linked }: { p: Placed; names: string[]; linked: Set<string> }) {
  const { player, missing } = spot, star = useStar();
  const [badge, cls] = player?.status ? injuryBadge(player.status) : ["", ""];
  const tag = badge === "DOUBT" ? "D" : badge; // short, so it fits: beside the name on computers, on the photo on phones
  const lost = missing[0];
  const name = player ? shortName(player.name, names) : "None listed";
  const phoneName = player ? lastName(player.name) : name;
  const lostText = lost ? `${lastName(lost.name)} ${injuryBadge(lost.status!)[0]}` : "";
  const id = player && `NFL-${player.id}`;
  const tip = [player ? tipFor(player) : "", ...missing.map((m) => `Missing: ${tipFor(m)}`), spot.next && `Next up: ${spot.next.name}`].filter(Boolean).join("\n");
  const body = (
    <>
      <span className={cx("relative rounded-full [zoom:1.2] @[820px]/field:[zoom:1] @[820px]/field:ring-0", badge ? "ring-2 ring-warn" : lost && "ring-2 ring-neg")}>
        {player ? <Headshot name={player.name} size={38} src={photo(player.id)} /> : <span className="block h-[38px] w-[38px] rounded-full bg-line" />}
        {badge && <span className="absolute -top-0.5 left-full -ml-3.5 rounded bg-panel @[820px]/field:hidden"><span className={cx("block rounded px-1 text-[10px] font-extrabold leading-[15px]", cls)}>{tag}</span></span>}
        {player?.string && <span className="absolute -left-1.5 -top-0.5 rounded-full ring-2 ring-panel"><DepthBadge n={player.string} /></span>}
        {star(player) && <span className="absolute -bottom-0.5 -left-1.5 rounded-full bg-panel p-px"><StarMark /></span>}
      </span>
      <span className="mt-0.5 flex w-full items-center justify-center gap-1 overflow-hidden whitespace-nowrap font-semibold leading-[15px] text-strong">
        <span className="text-[length:var(--f)] @[820px]/field:text-[length:var(--fw)]" style={{ "--f": slim(phoneName, 13), "--fw": size(name, 13, 94, tag ? tag.length * 6 + 14 : 0) } as React.CSSProperties}><span className="@[820px]/field:hidden">{phoneName}</span><span className="hidden @[820px]/field:inline">{name}</span></span>
        {tag && <span className={cx("hidden rounded px-1 text-[9px] font-extrabold leading-[13px] @[820px]/field:block", cls)}>{tag}</span>}
      </span>
      <span className="block whitespace-nowrap text-[length:min(10.5px,18.5cqw)] leading-[13px] text-muted"><b className="text-dim">{spot.pos}</b> {pct(player?.snaps)}</span>
    </>
  );
  // phones: no box, a colored ring around the photo instead
  const box = cx("flex w-full flex-col items-center rounded-lg border border-transparent py-1 text-center @[820px]/field:bg-panel @[820px]/field:px-0.5", badge ? "@[820px]/field:border-warn/60" : lost ? "@[820px]/field:border-neg/50" : "@[820px]/field:border-line");
  return (
    <div title={tip} data-slot={spot.slot} className="@container absolute left-[var(--px)] top-[var(--py)] max-w-[92px] -translate-x-1/2 @[820px]:left-[var(--wx)] @[820px]:top-[var(--wy)] @[820px]:w-[9.4%] @[820px]:max-w-[112px] w-[16%]"
      style={{ "--px": `${phone.x}%`, "--py": `${phone.y}px`, "--wx": `${wide.x}%`, "--wy": `${wide.y}px` } as React.CSSProperties}>
      {id && linked.has(id) ? <Link href={`/player/${id}`} className={cx(box, "hover:bg-panel-2")}>{body}</Link> : <div className={box}>{body}</div>}
      {lost && (
        <div className="-mt-[3px] flex items-center justify-center gap-[3px] @[820px]/field:mt-[5px] @[820px]/field:bg-neg/15 overflow-hidden whitespace-nowrap rounded-md px-0.5 py-px font-semibold leading-[16px] text-down">
          {/* phones: the name gets the badge's room, except a star's */}
          <span className="text-[length:var(--f)] @[820px]/field:text-[length:var(--fw)]" style={{ "--f": slim(lostText, 11, star(lost) ? 68 : 91), "--fw": size(lostText, 11, 74) } as React.CSSProperties}>{lostText}</span>
          {star(lost) ? <StarMark small /> : <span className="hidden @[820px]/field:contents"><DepthBadge n={lost.string} small /></span>}
        </div>
      )}
    </div>
  );
}

const ORDER = ["QB", "RB", "FB", "WR", "TE", "K", "LT", "LG", "C", "RG", "RT"];
const rank = (pos: string) => { const i = ORDER.indexOf(pos); return i < 0 ? ORDER.length : i; };
type Hurt = NflTeamLineup["injured"][number];
/** Skill positions first, then whoever plays the most. */
const sorted = (list: Hurt[]) => [...list].sort((a, b) => rank(a.pos) - rank(b.pos) || (b.snaps ?? 0) - (a.snaps ?? 0));
const regular = (p: Hurt) => !!p.usual || p.string === 1 || !!p.star || (p.snaps ?? 0) >= 0.5 || p.pos === "K";

function InjuryList({ t, linked }: { t: NflTeamLineup; linked: Set<string> }) {
  const [all, setAll] = useState(false), star = useStar();
  const list = sorted(t.injured), shown = all ? list : list.filter(regular), names = list.map((p) => p.name);
  const group = (title: string, cls: string, rows: Hurt[]) => rows.length > 0 && (
    <><h3 className={cx("mt-3 text-[11px] font-bold uppercase tracking-wider", cls)}>{title}</h3>
      <ul>{rows.map((p) => {
        const [badge, tag] = p.status === "Out" || p.status === "Questionable" ? ["", ""] : injuryBadge(p.status!); // the heading already says it
        const text = <><span className="sm:hidden">{shortName(p.name, names)}</span><span className="max-sm:hidden">{p.name}</span></>;
        return (
          <li key={p.id} title={tipFor(p)}>
            <FitRow className="items-center gap-2 whitespace-nowrap py-[3px] text-[14px]">
              <span className="w-7 shrink-0 text-[11px] font-bold text-dim">{p.pos}</span>
              {linked.has(`NFL-${p.id}`) ? <Link href={`/player/NFL-${p.id}`} className="font-medium text-strong hover:underline">{text}</Link> : <span className="font-medium text-fg">{text}</span>}{star(p) && <StarMark />}<DepthBadge n={p.string} />
              {badge && <span className={cx("rounded px-1.5 text-[10px] font-extrabold leading-[16px]", tag)}>{badge}</span>}
              {p.injury && <span className="min-w-0 truncate text-[12px] text-muted max-sm:hidden">{p.injury}</span>}
            </FitRow>
          </li>
        );
      })}</ul></>
  );
  return (
    <div className="min-w-0 px-3 py-3 sm:px-4">
      <FitRow className="items-center gap-2 whitespace-nowrap"><TeamMark team={t.team} size={24} /><span className="text-[16px] font-bold text-strong">{t.team.abbr}</span><span className="text-[12px] text-muted">{t.team.record}</span></FitRow>
      {group("Questionable", "text-warn", shown.filter((p) => !OUT.test(p.status!)))}
      {group("Out", "text-down", shown.filter((p) => OUT.test(p.status!)))}
      {!shown.length && <p className="mt-2 text-[13px] text-muted">No regulars hurt.</p>}
      {list.some((p) => !regular(p)) && <button onClick={() => setAll(!all)} className="mt-2 text-[12px] font-semibold text-muted underline hover:text-fg">{all ? "Regulars only" : `Show ${list.filter((p) => !regular(p)).length} backups`}</button>}
    </div>
  );
}

function InjuryTable({ board, games, posts, linked }: { board: NflBoard; games: NflGame[]; posts: UnderdogPost[]; linked: Set<string> }) {
  const [backups, setBackups] = useState(false), [skill, setSkill] = useState(false), star = useStar();
  const rows = (abbr: string) => sorted(board.teams[abbr]?.injured ?? []).filter((p) => (backups || regular(p)) && (!skill || rank(p.pos) <= 5));
  const check = (label: string, on: boolean, set: (v: boolean) => void) => <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent)]" />{label}</label>;
  const th = "px-2 py-2 font-semibold";
  return (
    <div className="space-y-3">
      <div className="flex gap-5 text-[13px] text-fg">{check("QB, RB, WR, TE, K only", skill, setSkill)}{check("Show backups", backups, setBackups)}</div>
      {games.map((g) => {
        const [a, h] = [board.teams[g.away]?.team, board.teams[g.home]?.team];
        const list = [g.away, g.home].flatMap((t) => rows(t).map((p) => ({ p, team: board.teams[t].team })));
        const names = list.map((r) => r.p.name);
        return (
          <section key={g.id} aria-label={`${a?.name ?? g.away} at ${h?.name ?? g.home}`} className="overflow-hidden rounded-xl bg-panel">
            <FitRow className="mx-3 items-center gap-3 whitespace-nowrap py-2.5 text-[13px] text-muted sm:mx-4">
              <GameMark away={a} home={h} size={24} roomy /><span className="font-semibold text-fg">{g.state === "post" ? "Final" : `${fmtDay(g.start)} ${fmtTime(g.start)}`}</span>
              {g.line && <span className={LINE}>{g.line}</span>}{g.total && <span className={LINE}><span className="font-medium text-muted">O/U</span> {g.total}</span>}
            </FitRow>
            <WeatherLine w={g.weather} />
            {!list.length ? <p className="border-t border-line px-4 py-3 text-[13px] text-muted">Nobody to show.</p> : (
              <table className="w-full table-fixed border-t border-line text-left text-[13.5px]">
                <thead className="text-[12px] text-muted"><tr>
                  <th className={cx(th, "w-[46%] pl-3 sm:w-[27%] sm:pl-4")}>Player</th><th className={cx(th, "w-[17%] sm:w-[9%]")}>Status</th>
                  <th className={cx(th, "max-sm:hidden")}>Injury</th><th className={cx(th, "w-[10%] max-sm:hidden")}>Back</th>
                  <th title={SNAPS_TIP} className={cx(th, "w-[14%] text-right sm:w-[9%]")}>Snaps</th><th className={cx(th, "pr-3 sm:w-[21%] sm:pl-6")}>Next Up</th>
                </tr></thead>
                <tbody>{list.map(({ p, team }) => {
                  const [badge, tag] = injuryBadge(p.status!);
                  const text = <><span className="sm:hidden">{shortName(p.name, names)}</span><span className="max-sm:hidden">{p.name}</span></>;
                  return (
                    <tr key={p.id} title={tipFor(p)} className="border-t border-line">
                      <td className="py-1.5 pl-3 pr-2 sm:pl-4"><FitRow className="items-center gap-2 whitespace-nowrap"><TeamMark team={team} size={20} /><span className="w-7 shrink-0 text-[11px] font-bold text-dim">{p.pos}</span>
                        {linked.has(`NFL-${p.id}`) ? <Link href={`/player/NFL-${p.id}`} className="font-medium text-strong hover:underline">{text}</Link> : <span className="font-medium text-strong">{text}</span>}{star(p) && <StarMark />}<DepthBadge n={p.string} /></FitRow></td>
                      <td className="px-2"><span className={cx("inline-block rounded px-1.5 text-[10px] font-extrabold leading-[16px]", tag)}>{badge}</span></td>
                      <td className="truncate px-2 text-muted max-sm:hidden">{p.injury}</td>
                      <td className="whitespace-nowrap px-2 text-muted max-sm:hidden">{OUT.test(p.status!) && p.back}</td>
                      <td className="px-2 text-right tabular-nums">{pct(p.snaps)}</td>
                      <td className="pl-2 pr-3 sm:pl-6"><FitRow className="items-center gap-1.5 whitespace-nowrap text-muted"><span className="sm:hidden">{p.fill && shortName(p.fill)}</span><span className="max-sm:hidden">{p.fill}</span><DepthBadge n={p.fillString} /></FitRow></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            )}
            <UnderdogPosts sport="NFL" days posts={about(posts, g)} sides={[g.away, g.home]} teams={[board.teams[g.away]?.team, board.teams[g.home]?.team]} max={3} />
          </section>
        );
      })}
    </div>
  );
}
