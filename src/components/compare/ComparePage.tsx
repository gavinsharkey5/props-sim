"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { COMPARE_TYPE_LABEL, bestOver, comparablePlayers, comparePlayers, compareType, mainProps, type CompareMarket, type Quote } from "@/lib/compare";
import { formatOdds, type OddsFormat } from "@/lib/odds";
import type { Game, Player, Team } from "@/lib/types";
import { useApp } from "@/store/app";
import { useSportData } from "@/store/data";
import DataStatus from "../DataStatus";
import { when } from "../plays/common";
import { BookBadge, Headshot, TeamLogo, TeamMark, cx, fmtLine } from "../ui";
import { IChevronDown, ISearch } from "../icons";
import PlayerPicker, { PhonePlayerPicker } from "./PlayerPicker";
import { SportTitleLogo } from "@/components/shell/nav";

type Side = "a" | "b";
const NONE: string[] = [];
const other = (s: Side): Side => (s === "a" ? "b" : "a");

/** Two NFL players side by side: each market on the same row in both cards, then every book's line and over price. */
export default function ComparePage() {
  const sport = useApp((s) => s.sport);
  if (sport !== "NFL") return <div className="mx-auto max-w-[1100px] rounded-xl bg-panel p-10 text-center text-muted">Compare is for NFL. Switch sport to compare players.</div>;
  return <Compare />;
}

function Compare() {
  const { slate, odds } = useSportData("NFL");
  const fmt = useApp((s) => s.settings.oddsFormat);
  const closed = useApp((s) => s.grid.compareClosed) ?? NONE; // by market, so both cards open and close together
  const setGrid = useApp((s) => s.setGrid);
  const toggle = (key: string) => setGrid({ compareClosed: closed.includes(key) ? closed.filter((k) => k !== key) : [...closed, key] });
  const router = useRouter();
  const params = useSearchParams(); // the two players live in the address, so a refresh or the back button keeps them
  const [editing, setEditing] = useState<Side | null>(null);
  const [phoneSide, setPhoneSide] = useState<Side | null>(null); // whose full-screen search is open on phones
  const phoneInput = useRef<HTMLInputElement>(null);
  /** iPhones only raise the keyboard when the box is focused during the tap itself. */
  const openPhone = (side: Side) => { flushSync(() => setPhoneSide(side)); phoneInput.current?.focus(); };
  const change = (side: Side) => (window.matchMedia("(max-width: 639px)").matches ? openPhone(side) : setEditing(side));

  const main = useMemo(() => mainProps([...(odds?.props ?? []), ...(odds?.hiddenProps ?? [])]), [odds]);
  const pool = useMemo(() => (slate ? comparablePlayers(slate.players, main) : []), [slate, main]);

  const a = pool.find((p) => p.id === params.get("a"));
  const second = pool.find((p) => p.id === params.get("b"));
  const b = second && second.id !== a?.id && (!a || compareType(a) === compareType(second)) ? second : undefined;
  const picked = { a, b };
  const type = compareType(a ?? b);
  const rows = useMemo(() => (type ? comparePlayers(main, type, a?.id, b?.id) : []), [main, type, a?.id, b?.id]);

  const pick = (side: Side, id: string) => {
    const keep = picked[other(side)];
    const next = { [side]: id, ...(keep && { [other(side)]: keep.id }) };
    setEditing(null);
    setPhoneSide(null);
    router.replace(`/compare?${new URLSearchParams(next)}`, { scroll: false });
  };
  const clear = () => { setEditing(null); router.replace("/compare", { scroll: false }); };

  if (!slate || !odds) return <div className="p-8 text-muted">Loading…</div>;

  /** Who can go on this side: not the other player, and only the same type. */
  const choicesFor = (side: Side) => {
    const them = picked[other(side)], theirType = compareType(them);
    return {
      choices: pool.filter((p) => p.id !== them?.id && (!theirType || compareType(p) === theirType)),
      label: theirType ? `Search ${COMPARE_TYPE_LABEL[theirType]}` : "Search players",
    };
  };

  const card = (side: Side) => {
    const me = picked[side];
    const { choices, label } = choicesFor(side);
    return (
      <section aria-label={me?.name ?? (side === "a" ? "First player" : "Second player")} className="min-w-0 rounded-xl bg-panel">
        <div className="flex h-[92px] items-center px-3 sm:h-[104px] sm:px-5">
          {me && editing !== side
            ? <PlayerHead p={me} team={slate.teams[me.teamId]} teams={slate.teams} game={slate.games.find((g) => g.homeId === me.teamId || g.awayId === me.teamId)} onChange={() => change(side)} />
            : <>
                <button type="button" onClick={() => openPhone(side)} aria-label={label} className="flex h-11 w-full items-center gap-2 rounded-lg border border-line-2 bg-bg px-3 text-left text-[14px] text-muted sm:hidden">
                  <ISearch className="h-4 w-4 shrink-0" /><span className="truncate">Add player</span>
                </button>
                <div className="hidden w-full sm:block"><PlayerPicker key={`${side}-${label}`} label={label} players={choices} teams={slate.teams} autoFocus={editing === side} onPick={(id) => pick(side, id)} onCancel={me ? () => setEditing(null) : undefined} /></div>
              </>}
        </div>
        {me && rows.map((r) => <MarketBlock key={r.market.key} r={r} side={side} fmt={fmt} open={!closed.includes(r.market.key)} onToggle={() => toggle(r.market.key)} />)}
      </section>
    );
  };

  return (
    <div className="mx-auto max-w-[1100px] pb-6 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-strong sm:text-[32px]"><SportTitleLogo sport="NFL" /> Compare</h1>
          <p className="mt-1 text-[14px] text-muted">Two players&apos; lines, side by side</p>
        </div>
        <DataStatus sport="NFL" />
      </div>
      {!pool.length
        ? <div className="mt-5 rounded-xl bg-panel p-10 text-center text-muted">No NFL player lines are posted right now.</div>
        : <>
            <div className="mt-5 grid grid-cols-2 items-start gap-2 sm:gap-4">{card("a")}{card("b")}</div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[12px] text-dim">
              <p>The higher line wins; on the same line, the over price decides. Top number: the line most books have, with its over price (FanDuel first, and the same book for both players when possible). Below: each book&apos;s line and over price. Collapsed: the best over price at that line.</p>
              {(a || b) && <button onClick={clear} className="font-semibold text-muted hover:text-fg hover:underline">Clear Both</button>}
            </div>
          </>}
      {phoneSide && <PhonePlayerPicker label={choicesFor(phoneSide).label} players={choicesFor(phoneSide).choices} teams={slate.teams} inputRef={phoneInput} onPick={(id) => pick(phoneSide, id)} onDone={() => setPhoneSide(null)} />}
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
          {p.pos}{game && <> · {home ? "vs" : "@"} <TeamMark team={teams[home ? game.awayId : game.homeId]} size={16} /><span className="hidden sm:inline"> · {when(game.start)}</span></>}
        </div>
        <button onClick={onChange} aria-label={`Change ${p.name}`} className="mt-1 rounded-md border border-neg/50 bg-neg/10 px-2 text-[12px] font-semibold leading-5 text-down hover:bg-neg/20">Change</button>
      </div>
    </div>
  );
}

/** One market in one card. Heights are fixed and both cards list the same books, so rows line up across the two. */
function MarketBlock({ r, side, fmt, open, onToggle }: { r: CompareMarket; side: Side; fmt: OddsFormat; open: boolean; onToggle: () => void }) {
  const best = open ? null : bestOver(r, side);
  const q = r[side], up = r.higher === side, down = r.higher === other(side), yesNo = !!r.market.binary;
  return (
    <div className="border-t border-line px-3 py-3 sm:px-5">
      <div className="flex h-5 items-center justify-between gap-2">
        <h2 className="min-w-0 text-[13px] font-medium text-muted">
          <button onClick={onToggle} aria-expanded={open} title={open ? "Hide books" : "Show every book"} className="-my-1 flex max-w-full items-center gap-1 py-1 hover:text-fg">
            <span className="truncate">{r.market.label}</span><IChevronDown className={cx("h-3.5 w-3.5 shrink-0 transition-transform", !open && "-rotate-90")} />
          </button>
        </h2>
        {up && <span className="shrink-0 rounded-full bg-strong px-2 text-[11px] font-bold leading-[18px] text-bg" title="Higher"><span aria-hidden className="sm:hidden">▲</span><span className="sr-only sm:not-sr-only">Higher</span></span>}
      </div>
      <div className={cx("flex h-10 items-baseline gap-2 tabular-nums", q ? (down ? "text-muted" : "text-strong") : "text-dim")}>
        {q
          ? <><span className="text-[26px] font-bold tracking-[-0.02em] sm:text-[30px]">{yesNo ? formatOdds(q.over, fmt) : fmtLine(q.line)}</span>{!yesNo && <span className="text-[14px] font-semibold sm:text-[15px]">{formatOdds(q.over, fmt)}</span>}</>
          : <span className="text-[14px]">No line</span>}
      </div>
      {!open && (
        <div className="mt-1 flex h-7 items-center justify-between gap-2 text-[13px] text-muted">
          {best
            ? <>
                <span className="flex min-w-0 items-center gap-1.5">Best<span className="flex sm:hidden"><BookBadge book={best.book} iconOnly /></span><span className="hidden min-w-0 sm:flex"><BookBadge book={best.book} /></span></span>
                <BookQuote q={best} yesNo={yesNo} up fmt={fmt} />
              </>
            : <span className="text-dim">—</span>}
        </div>
      )}
      {open && <ul className="mt-1">
        {r.books.map((x) => (
          <li key={x.book} className="flex h-7 items-center justify-between gap-2 text-[13px]">
            <span className="flex min-w-0 items-center text-muted"><span className="flex sm:hidden"><BookBadge book={x.book} iconOnly /></span><span className="hidden sm:flex"><BookBadge book={x.book} /></span></span>
            <BookQuote q={x[side]} yesNo={yesNo} up={x.higher === side} fmt={fmt} />
          </li>
        ))}
      </ul>}
    </div>
  );
}

function BookQuote({ q, yesNo, up, fmt }: { q: Quote | null; yesNo: boolean; up: boolean; fmt: OddsFormat }) {
  if (!q) return <span className="text-dim">—</span>;
  return (
    <span className={cx("flex shrink-0 tabular-nums", up ? "font-bold text-strong" : "text-muted")}>
      {!yesNo && <span>{fmtLine(q.line)}</span>}
      <span className="w-14 text-right">{formatOdds(q.over, fmt)}</span>
    </span>
  );
}
