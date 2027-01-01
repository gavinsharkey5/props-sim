"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { COMPARE_TYPE_LABEL, MAX_SIDE, FANTASY_TYPE_LABEL, SCORING_LABEL, bestOver, byFantasyPoints, comparablePlayers, compareFantasy, compareGroups, comparePlayers, compareType, fantasyType, mainProps, readSides, type CompareMarket, type FantasyTotal, type GroupMarket, type Quote, type Scoring } from "@/lib/compare";
import { formatOdds, type OddsFormat } from "@/lib/odds";
import type { Game, Player, Team } from "@/lib/types";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import DataStatus from "../DataStatus";
import FitRow from "../FitRow";
import { BookBadge, Liquidity, Headshot, TeamLogo, TeamMark, cx, fmtLine } from "../ui";
import { IChevronDown, ISearch, IX } from "../icons";
import { shortName } from "@/lib/names";
import { TAB_BAR, tabCls } from "../plays/common";
import PlayerPicker, { PhonePlayerPicker } from "./PlayerPicker";
import { SportTitleLogo } from "@/components/shell/nav";

type Side = "a" | "b";
const NONE: string[] = [];
const other = (s: Side): Side => (s === "a" ? "b" : "a");

/**
 * NFL players side by side: each market on the same row in both cards, then every book's line and over price.
 * With two or more players on a side, each market shows the side added up, then every player's line.
 */
export default function ComparePage() {
  const sport = useApp((s) => s.sport);
  if (sport !== "NFL") return <div className="mx-auto max-w-[1100px] rounded-xl bg-panel p-10 text-center text-muted">Compare is for NFL. Switch sport to compare players.</div>;
  return <Compare />;
}

function Compare() {
  const { slate, odds } = useSportData("NFL");
  const fmt = useApp((s) => s.settings.oddsFormat);
  const closed = useApp((s) => s.grid.compareClosed) ?? NONE; // by market, so both cards open and close together
  const fantasy = useApp((s) => s.grid.compareFantasy) ?? false;
  const scoring = useApp((s) => s.grid.compareScoring) ?? "full";
  const otherScoring: Scoring = scoring === "full" ? "half" : "full";
  const setGrid = useApp((s) => s.setGrid);
  const toggle = (key: string) => setGrid({ compareClosed: closed.includes(key) ? closed.filter((k) => k !== key) : [...closed, key] });
  const router = useRouter();
  const params = useSearchParams(); // each side's players live in the address, separated by commas, so a refresh or the back button keeps them
  const [editing, setEditing] = useState<Side | null>(null); // changing the only player on this side
  const [adding, setAdding] = useState<Side | null>(null); // "Add Player" opened into a search box
  const [phone, setPhone] = useState<{ side: Side; replace: boolean } | null>(null); // the full-screen search on phones
  const phoneInput = useRef<HTMLInputElement>(null);
  /** iPhones only raise the keyboard when the box is focused during the tap itself. */
  const openPhone = (side: Side, replace = false) => { flushSync(() => setPhone({ side, replace })); phoneInput.current?.focus(); };
  const onPhone = () => window.matchMedia("(max-width: 639px)").matches;
  const change = (side: Side) => (onPhone() ? openPhone(side, true) : setEditing(side));
  const add = (side: Side) => (onPhone() ? openPhone(side) : setAdding(side));

  const main = useMemo(() => mainProps([...(odds?.props ?? []), ...(odds?.hiddenProps ?? [])]), [odds]);
  const pool = useMemo(() => {
    const all = slate ? comparablePlayers(slate.players, main) : [];
    return fantasy ? byFantasyPoints(all, main, scoring) : all;
  }, [slate, main, fantasy, scoring]);
  const typeOf = fantasy ? fantasyType : compareType;

  const inA = params.get("a"), inB = params.get("b");
  const sides = useMemo(() => readSides(inA, inB, pool, typeOf), [inA, inB, pool, typeOf]);
  const everyone = [...sides.a, ...sides.b], group = sides.a.length > 1 || sides.b.length > 1;
  const slots = Math.max(1, sides.a.length, sides.b.length); // both cards keep the same number of player rows, so the markets line up
  const a = sides.a[0] as Player | undefined, b = sides.b[0] as Player | undefined;
  const type = compareType(a ?? b);
  const ppr = useMemo(() => (fantasy && !group ? compareFantasy(main, a, b, scoring) : null), [fantasy, group, main, a, b, scoring]);
  const otherPpr = useMemo(() => (fantasy && !group ? compareFantasy(main, a, b, otherScoring) : null), [fantasy, group, main, a, b, otherScoring]);
  const lines = useMemo(() => (type && !fantasy && !group ? comparePlayers(main, type, a?.id, b?.id) : []), [fantasy, group, main, type, a?.id, b?.id]);
  const rows: (CompareMarket & { points?: { a: number | null; b: number | null } })[] = ppr?.rows ?? lines;
  const groups = useMemo(() => (group ? compareGroups(main, sides.a, sides.b, fantasy ? scoring : undefined) : null), [group, main, sides, fantasy, scoring]);
  const otherGroups = useMemo(() => (group && fantasy ? compareGroups(main, sides.a, sides.b, otherScoring) : null), [group, main, sides, fantasy, otherScoring]);

  const go = (next: Record<Side, Player[]>) => {
    setEditing(null);
    setAdding(null);
    setPhone(null);
    const q = (["a", "b"] as const).filter((s) => next[s].length).map((s) => `${s}=${next[s].map((p) => encodeURIComponent(p.id)).join(",")}`).join("&");
    router.replace(q ? `/compare?${q}` : "/compare", { scroll: false });
  };
  const pick = (side: Side, id: string, replace = false) => {
    const p = pool.find((x) => x.id === id);
    if (p) go({ ...sides, [side]: replace ? [p] : [...sides[side], p] });
  };
  const remove = (side: Side, id: string) => go({ ...sides, [side]: sides[side].filter((p) => p.id !== id) });

  if (!slate || !odds) return <div className="p-8 text-muted">Loading…</div>;

  /** Who can go on this side: nobody already picked, and only the same type as the players who stay. */
  const choicesFor = (side: Side, replace = false) => {
    const stay = replace ? sides[other(side)] : everyone, theirType = typeOf(stay[0]);
    const labels: Record<string, string> = fantasy ? FANTASY_TYPE_LABEL : COMPARE_TYPE_LABEL;
    return {
      choices: pool.filter((p) => !stay.includes(p) && (!theirType || typeOf(p) === theirType)),
      label: theirType ? `Search ${labels[theirType]}` : "Search players",
    };
  };

  const card = (side: Side) => {
    const mine = sides[side], me = mine[0] as Player | undefined, filled = mine.length === slots;
    const gameOf = (p: Player) => slate.games.find((g) => g.homeId === p.teamId || g.awayId === p.teamId);
    const search = (replace = false, onCancel?: () => void) => {
      const { choices, label } = choicesFor(side, replace);
      return <PlayerPicker key={`${side}-${label}-${mine.length}`} label={label} players={choices} teams={slate.teams} autoFocus={!!onCancel} onPick={(id) => pick(side, id, replace)} onCancel={onCancel} />;
    };
    const empty = <>
      <button type="button" onClick={() => openPhone(side)} aria-label={choicesFor(side).label} className="flex h-11 w-full items-center gap-2 rounded-lg border border-line-2 bg-bg px-3 text-left text-[14px] text-muted sm:hidden">
        <ISearch className="h-4 w-4 shrink-0" /><span className="truncate">Add player</span>
      </button>
      <div className="hidden w-full sm:block">{search()}</div>
    </>;
    return (
      <section aria-label={mine.map((p) => p.name).join(", ") || (side === "a" ? "First side" : "Second side")} className="min-w-0 rounded-xl bg-panel">
        {group
          ? <div className="py-1.5">{Array.from({ length: slots }, (_, i) => (
              <div key={mine[i]?.id ?? `empty-${i}`} className="flex h-14 items-center px-3 sm:h-[60px] sm:px-5">
                {mine[i] ? <PlayerRow p={mine[i]} names={everyone.map((p) => p.name)} teams={slate.teams} game={gameOf(mine[i])} onRemove={() => remove(side, mine[i].id)} /> : i === mine.length && empty}
              </div>
            ))}</div>
          : <div className="flex h-[92px] items-center px-3 sm:h-[104px] sm:px-5">
              {me && editing !== side
                ? <PlayerHead p={me} team={slate.teams[me.teamId]} teams={slate.teams} game={gameOf(me)} onChange={() => change(side)} />
                : me ? <div className="w-full">{search(true, () => setEditing(null))}</div> : empty}
            </div>}
        {me && slots < MAX_SIDE && (
          <div className="flex h-14 items-start px-3 sm:px-5">
            {filled && (adding === side
              ? search(false, () => setAdding(null))
              : <button type="button" onClick={() => add(side)} className="h-10 w-full whitespace-nowrap rounded-lg border border-dashed border-line-2 text-[13px] font-semibold text-muted hover:border-muted hover:text-fg">+ Add Player</button>)}
          </div>
        )}
        {me && ppr?.[side] && <FantasyHead total={ppr[side]} scoring={scoring} also={type === "QB" ? `Same in ${SCORING_LABEL[otherScoring]}` : `${SCORING_LABEL[otherScoring]}: ${otherPpr?.[side]?.points.toFixed(1)}`} up={ppr.higher === side} down={ppr.higher === other(side)} />}
        {me && rows.map((r) => <MarketBlock key={r.market.key} r={r} side={side} fmt={fmt} open={!closed.includes(r.market.key)} onToggle={() => toggle(r.market.key)} />)}
        {me && groups?.totals && <FantasyHead total={groups.totals[side]} scoring={scoring} also={type === "QB" ? `Same in ${SCORING_LABEL[otherScoring]}` : `${SCORING_LABEL[otherScoring]}: ${otherGroups?.totals?.[side].points.toFixed(1)}`} up={groups.higher === side} down={groups.higher === other(side)} />}
        {me && groups?.rows.map((r) => <GroupBlock key={r.market.key} r={r} side={side} slots={slots} players={everyone} fantasy={fantasy} fmt={fmt} open={!closed.includes(r.market.key)} onToggle={() => toggle(r.market.key)} />)}
      </section>
    );
  };
  const phonePicker = ({ side, replace }: { side: Side; replace: boolean }) => { const { choices, label } = choicesFor(side, replace); return { players: choices, label }; };
  const uneven = group && sides.a.length !== sides.b.length;

  return (
    <div className="mx-auto max-w-[1100px] pb-6 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport="NFL" /> Compare</h1>
          <p className="mt-1 text-[14px] text-muted">{fantasy ? `${SCORING_LABEL[scoring]} points from the books' lines` : "Players' lines, side by side"}</p>
        </div>
        <DataStatus sport="NFL" />
      </div>
      {!pool.length
        ? <div className="mt-5 rounded-xl bg-panel p-10 text-center text-muted">No NFL player lines are posted right now.</div>
        : <>
            <FitRow className="mt-4 items-center gap-2">
              <div role="radiogroup" aria-label="Compare by" className={cx("flex shrink-0", TAB_BAR)}>
                {([[false, "Lines"], [true, "Fantasy"]] as const).map(([on, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={fantasy === on} onClick={() => { setEditing(null); setGrid({ compareFantasy: on }); }} className={tabCls(fantasy === on)}>{label}</button>
                ))}
              </div>
              {fantasy && <div role="radiogroup" aria-label="Scoring" className={cx("flex shrink-0", TAB_BAR)}>
                {(["full", "half"] as const).map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={scoring === s} onClick={() => setGrid({ compareScoring: s })} className={tabCls(scoring === s)}>{SCORING_LABEL[s]}</button>
                ))}
              </div>}
            </FitRow>
            {sides.left > 0 && <p className="mt-3 text-[13px] text-muted">{sides.left} {sides.left === 1 ? "player is" : "players are"} hidden because Lines compares one position at a time. Switch to Fantasy to see everyone.</p>}
            {uneven && <p className="mt-3 text-[13px] text-muted">{sides.a.length} against {sides.b.length}. Even the sides to see who is higher.</p>}
            <div className="mt-3 grid grid-cols-2 items-start gap-2 sm:gap-4">{card("a")}{card("b")}</div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[12px] text-dim">
              {fantasy
                ? <p>{SCORING_LABEL[scoring]}: {scoring === "half" ? "0.5" : "1"} per catch, 0.1 per rushing or receiving yard, 6 per rushing or receiving TD. QBs: 0.04 per passing yard, 4 per passing TD, -2 per interception. Yards use the line. Catches, TDs and interceptions use the average the price points to, so 4.5 catches at -130 is worth more than 4.5 at +110. A stat with no line counts as 0.{group && " Each side is its players added up."}</p>
                : group
                ? <p>Each side is its players&apos; lines added up, and the higher total wins. Touchdowns are the average number the odds point to, added up. Under each total: each player&apos;s most common line, with its over price (FanDuel first). Compare one against one to see every book.</p>
                : <p>The higher line wins; on the same line, the over price decides. Top number: the line most books have, with its over price (FanDuel first, and the same book for both players when possible). Below: each book&apos;s line and over price. Collapsed: the best over price at that line.</p>}
              {(a || b) && <button onClick={() => go({ a: [], b: [] })} className="font-semibold text-muted hover:text-fg hover:underline">{group ? "Clear All" : "Clear Both"}</button>}
            </div>
          </>}
      {phone && <PhonePlayerPicker {...phonePicker(phone)} teams={slate.teams} inputRef={phoneInput} onPick={(id) => pick(phone.side, id, phone.replace)} onDone={() => setPhone(null)} />}
    </div>
  );
}

function PlayerHead({ p, team, teams, game, onChange }: { p: Player; team: Team; teams: Record<string, Team>; game?: Game; onChange: () => void }) {
  const home = game?.homeId === p.teamId;
  return (
    <div className="flex w-full min-w-0 items-center gap-3 sm:gap-4">
      <span className="relative flex shrink-0 rounded-full p-0.5" style={{ boxShadow: `0 0 0 2px ${team.color}` }}>
        <span className="sm:hidden"><Headshot name={p.name} color={team.color} size={44} src={p.headshot} /></span>
        <span className="hidden sm:block"><Headshot name={p.name} color={team.color} size={64} src={p.headshot} /></span>
        <span className="absolute -bottom-1 -right-1.5 flex rounded-full bg-panel p-0.5"><TeamLogo team={team} size={18} /></span>
      </span>
      <div className="min-w-0 flex-1">
        <Link href={`/player/${p.id}`} className="line-clamp-2 text-[15px] font-bold leading-tight tracking-[-0.01em] text-strong hover:underline sm:text-[20px]">{p.name}</Link>
        <div className="mt-0.5 truncate text-[12px] text-muted sm:text-[13px]">
          {p.pos}{game && <> · {home ? "vs" : "@"} <TeamMark team={teams[home ? game.awayId : game.homeId]} size={16} /></>}
        </div>
        <button onClick={onChange} aria-label={`Change ${p.name}`} className="mt-1 rounded-md border border-neg/50 bg-neg/10 px-2 text-[12px] font-semibold leading-5 text-down hover:bg-neg/20">Change</button>
      </div>
    </div>
  );
}

/** One player of a side with several: smaller, and removed instead of changed. */
function PlayerRow({ p, names, teams, game, onRemove }: { p: Player; names: string[]; teams: Record<string, Team>; game?: Game; onRemove: () => void }) {
  const home = game?.homeId === p.teamId, team = teams[p.teamId];
  return (
    <div className="flex w-full min-w-0 items-center gap-2 sm:gap-3">
      <span className="relative flex shrink-0 rounded-full p-0.5" style={{ boxShadow: `0 0 0 2px ${team.color}` }}>
        <Headshot name={p.name} color={team.color} size={34} src={p.headshot} />
        <span className="absolute -bottom-1 -right-1.5 flex rounded-full bg-panel p-0.5"><TeamLogo team={team} size={14} /></span>
      </span>
      <div className="min-w-0 flex-1">
        <FitRow><Link href={`/player/${p.id}`} className="whitespace-nowrap text-[14px] font-bold leading-tight text-strong hover:underline sm:truncate sm:text-[16px]"><span className="sm:hidden">{shortName(p.name, names)}</span><span className="max-sm:hidden">{p.name}</span></Link></FitRow>
        <div className="mt-0.5 truncate text-[12px] text-muted">{p.pos}{game && <> · {home ? "vs" : "@"} <TeamMark team={teams[home ? game.awayId : game.homeId]} size={14} /></>}</div>
      </div>
      <button type="button" onClick={onRemove} aria-label={`Remove ${p.name}`} title="Remove" className="-mr-2 flex h-9 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-panel-2 hover:text-fg"><IX className="h-4 w-4" /></button>
    </div>
  );
}

/** Fantasy mode: the player's total, with the other scoring's total under it. With a needed line missing it is marked partial, and nobody wins. */
function FantasyHead({ total, scoring, also, up, down }: { total: FantasyTotal; scoring: Scoring; also: string; up: boolean; down: boolean }) {
  const partial = total.missing.length > 0;
  return (
    <div className="border-t border-line px-3 py-3 sm:px-5">
      <div className="flex h-5 items-center justify-between gap-2">
        <h2 className="truncate text-[13px] font-medium text-muted">{SCORING_LABEL[scoring]} Points</h2>
        {up && <span className="shrink-0 rounded-full bg-strong px-2 text-[11px] font-bold leading-[18px] text-bg" title="Higher"><span aria-hidden className="sm:hidden">▲</span><span className="sr-only sm:not-sr-only">Higher</span></span>}
      </div>
      <div className={cx("flex h-12 items-baseline gap-2 tabular-nums", down || partial ? "text-muted" : "text-strong")}>
        <span className="text-[34px] font-bold tracking-[-0.02em] sm:text-[40px]">{total.points.toFixed(1)}</span>
        {partial && <span className="text-[13px] font-semibold">Partial</span>}
      </div>
      <p className="h-5 truncate text-[12px] text-dim" title={partial ? `No line: ${total.missing.join(", ")}` : undefined}>{partial ? `No line: ${total.missing.join(", ")}` : also}</p>
    </div>
  );
}

/** One market in one card. Heights are fixed and both cards list the same books, so rows line up across the two. */
function MarketBlock({ r, side, fmt, open, onToggle }: { r: CompareMarket & { points?: { a: number | null; b: number | null } }; side: Side; fmt: OddsFormat; open: boolean; onToggle: () => void }) {
  const best = open ? null : bestOver(r, side);
  const pts = r.points?.[side], word = r.points ? "Better" : "Higher";
  const q = r[side], up = r.higher === side, down = r.higher === other(side), yesNo = !!r.market.binary;
  return (
    <div className="border-t border-line px-3 py-3 sm:px-5">
      <div className="flex h-5 items-center justify-between gap-2">
        <h2 className="min-w-0 text-[13px] font-medium text-muted">
          <button onClick={onToggle} aria-expanded={open} title={open ? "Hide books" : "Show every book"} className="-my-1 flex max-w-full items-center gap-1 py-1 hover:text-fg">
            <span className="truncate">{r.market.label}</span><IChevronDown className={cx("h-3.5 w-3.5 shrink-0 transition-transform", !open && "-rotate-90")} />
          </button>
        </h2>
        {up && <span className="shrink-0 rounded-full bg-strong px-2 text-[11px] font-bold leading-[18px] text-bg" title={word}><span aria-hidden className="sm:hidden">▲</span><span className="sr-only sm:not-sr-only">{word}</span></span>}
      </div>
      <div className={cx("h-10 tabular-nums", q ? (down ? "text-muted" : "text-strong") : "text-dim")}><FitRow className="items-baseline gap-2">
        {q
          ? <><span className="text-[26px] font-bold tracking-[-0.02em] sm:text-[30px]">{yesNo ? formatOdds(q.over, fmt) : fmtLine(q.line)}</span>{!yesNo && <span className="text-[14px] font-semibold sm:text-[15px]">{formatOdds(q.over, fmt)}</span>}</>
          : <span className="text-[14px]">No line</span>}
        {pts != null && <span className="ml-auto shrink-0 text-[14px] font-semibold sm:text-[15px]">{pts.toFixed(1)}<span className="font-medium text-muted"> pts</span></span>}
      </FitRow></div>
      {!open && (
        <FitRow className="mt-1 h-7 items-center justify-between gap-2 text-[13px] text-muted">
          {best
            ? <>
                <span className="flex shrink-0 items-center gap-1.5 sm:min-w-0 sm:shrink">Best<span className="flex sm:hidden"><BookBadge book={best.book} iconOnly /></span><span className="hidden min-w-0 sm:flex"><BookBadge book={best.book} /></span></span>
                <BookQuote q={best} yesNo={yesNo} up fmt={fmt} />
              </>
            : <span className="text-dim">—</span>}
        </FitRow>
      )}
      {open && <ul className="mt-1">
        {r.books.map((x) => (
          <li key={x.book}><FitRow className="h-7 items-center justify-between gap-2 text-[13px]">
            <span className="flex min-w-0 items-center gap-1.5 text-muted max-sm:shrink-0"><span className="flex sm:hidden"><BookBadge book={x.book} iconOnly /></span><span className="hidden sm:flex"><BookBadge book={x.book} /></span></span>
            <BookQuote q={x[side]} yesNo={yesNo} up={x.higher === side} fmt={fmt} />
          </FitRow></li>
        ))}
      </ul>}
    </div>
  );
}

/** One market for a side with several players: the side added up, then each player's line. */
function GroupBlock({ r, side, slots, players, fantasy, fmt, open, onToggle }: { r: GroupMarket; side: Side; slots: number; players: Player[]; fantasy: boolean; fmt: OddsFormat; open: boolean; onToggle: () => void }) {
  const me = r[side], up = r.higher === side, down = r.higher === other(side), yesNo = !!r.market.binary, word = fantasy ? "Better" : "Higher";
  const names = players.map((p) => p.name);
  return (
    <div className="border-t border-line px-3 py-3 sm:px-5">
      <div className="flex h-5 items-center justify-between gap-2">
        <h2 className="min-w-0 text-[13px] font-medium text-muted">
          <button onClick={onToggle} aria-expanded={open} title={open ? "Hide players" : "Show each player"} className="-my-1 flex max-w-full items-center gap-1 py-1 hover:text-fg">
            <span className="truncate">{r.market.label}</span><IChevronDown className={cx("h-3.5 w-3.5 shrink-0 transition-transform", !open && "-rotate-90")} />
          </button>
        </h2>
        {up && <span className="shrink-0 rounded-full bg-strong px-2 text-[11px] font-bold leading-[18px] text-bg" title={word}><span aria-hidden className="sm:hidden">▲</span><span className="sr-only sm:not-sr-only">{word}</span></span>}
      </div>
      <div className={cx("h-10 tabular-nums", me.total == null ? "text-dim" : down || me.partial ? "text-muted" : "text-strong")}><FitRow className="items-baseline gap-2 whitespace-nowrap">
        {me.total == null
          ? <span className="text-[14px]">No line</span>
          : <><span className="text-[26px] font-bold tracking-[-0.02em] sm:text-[30px]">{fantasy ? me.total.toFixed(1) : yesNo ? me.total.toFixed(2) : fmtLine(me.total)}</span>{(fantasy || yesNo) && <span className="text-[13px] font-medium text-muted">{fantasy ? "pts" : "expected"}</span>}{me.partial && <span className="text-[13px] font-semibold">Partial</span>}</>}
      </FitRow></div>
      {open && <ul className="mt-1" style={{ minHeight: slots * 28 }}>
        {me.lines.map((l) => {
          const name = players.find((p) => p.id === l.id)!.name;
          return (
            <li key={l.id}><FitRow className="h-7 items-center justify-between gap-2 whitespace-nowrap text-[13px]">
              <span className="text-muted max-sm:shrink-0 sm:min-w-0 sm:truncate"><span className="sm:hidden">{shortName(name, names)}</span><span className="max-sm:hidden">{name}</span></span>
              {l.q
                ? <span className="flex shrink-0 items-baseline tabular-nums text-fg">
                    {!yesNo && <span className="text-right sm:w-16">{fmtLine(l.q.line)}</span>}
                    <span className="ml-2 text-right text-muted sm:ml-0 sm:w-14">{formatOdds(l.q.over, fmt)}</span>
                    {fantasy && <span className="ml-2 text-right font-semibold sm:ml-0 sm:w-12">{l.points?.toFixed(1) ?? "—"}</span>}
                  </span>
                : <span className="text-dim">—</span>}
            </FitRow></li>
          );
        })}
      </ul>}
    </div>
  );
}

function BookQuote({ q, yesNo, up, fmt }: { q: Quote | null; yesNo: boolean; up: boolean; fmt: OddsFormat }) {
  if (!q) return <span className="text-dim">—</span>;
  return (
    <span className={cx("flex shrink-0 items-baseline tabular-nums", up ? "font-bold text-strong" : "text-muted")}>
      <Liquidity money={q.money} className="text-[12px]!" />
      {!yesNo && <span className="ml-2 text-right sm:ml-0 sm:w-16">{fmtLine(q.line)}</span>}
      <span className="w-11 text-right sm:w-14">{formatOdds(q.over, fmt)}</span>
    </span>
  );
}
