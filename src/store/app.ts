"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_SIM_SETTINGS, defaultStatSettings, type SimSettings } from "@/lib/sim";
import type { BetLimits } from "@/lib/betLimits";
import { isHiddenMarket } from "@/lib/markets";
import type { OddsFormat } from "@/lib/odds";
import type { Sport } from "@/lib/types";

export interface ProjectionRow {
  playerId: string | null; // matched slate player
  name: string;
  team: string;
  opp?: string;
  pos?: string;
  values: Record<string, number>;
  sds: Record<string, number>;
  minutes?: number;
  matchScore?: number;
  /** player id from the source file (e.g. Unabated's id column) */
  srcId?: string;
}

export interface ProjectionSet {
  id: string;
  name: string;
  sport: Sport;
  createdAt: string;
  rows: ProjectionRow[];
  /** original file name, for the archive */
  fileName?: string;
  /** sample data (never archived) */
  sample?: boolean;
  /** saved to the site's projection archive */
  archived?: boolean;
  /** saved to the account, so it shows on every device (see lib/account) */
  synced?: boolean;
  /** if set, this is a blend of other sets */
  blend?: { setId: string; weight: number }[];
}

export interface MappingTemplate {
  name: string;
  mapping: Record<string, string>; // field -> source column
}

export type HitWindow = "l5" | "l10" | "l20" | "season" | "h2h";

export interface Filters {
  team: string;
  position: string;
  lineMin: string;
  lineMax: string;
  oddsMin: string;
  oddsMax: string;
  hitWindow: HitWindow;
  minHit: number; // 0..100
  dvpMin: string;
  dvpMax: string;
  minEdge: string; // percent
  books: string[]; // empty = all
  side: "auto" | "over" | "under";
  includeAlts: boolean;
  onlyProjected: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  team: "", position: "", lineMin: "", lineMax: "", oddsMin: "", oddsMax: "",
  hitWindow: "l10", minHit: 0, dvpMin: "", dvpMax: "", minEdge: "", books: [], side: "auto", includeAlts: false, onlyProjected: false,
};

export type FairSource = "proj" | "sharp" | "blend";

export interface Settings {
  sim: SimSettings;
  fairSource: FairSource;
  projWeight: number; // for blend, 0..1
  sharpBooks: string[];
  oddsFormat: OddsFormat;
  bankroll: number;
  kellyFraction: number; // e.g. 0.25
  /** books the user can actually bet at (edges page only counts these) */
  myBooks: string[];
  betState?: string; // two-letter state for BetMGM / BetRivers bet links, e.g. "nj"
  stakeMode: "flat" | "kelly";
  flatStakes: Record<Sport, number>;
  /** the most each book lets you bet, by sport; follows the account (see lib/account/limits) */
  betLimits?: BetLimits;
  /** site look: midnight (default), slate (trader screen), daylight (light) */
  theme?: Theme;
  hidePicks?: boolean; // owner only: the props table shows lines without the suggested side
  hideNews?: boolean; // hide the injury news ticker
}

export type Theme = "midnight" | "slate" | "daylight";

export interface SlipPick {
  playerId: string;
  propId: string;
  market: string;
  side: "over" | "under";
  line: number;
  book: string;
  odds: number;
  edge: number;
  stake: number;
  est?: boolean; // picked without projections: no edge is known
  sport: Sport;
  gameId: string;
  label: string; // e.g. "Luka Doncic U 41.5 Pts+Reb"
  link?: string; // opens the bet in the sportsbook's slip
}

export interface EdgePrefs {
  threshold: number; // percent
  minLiquidity: number; // $ — prediction markets / exchanges below this are ignored (Plays)
  atdThreshold: number; // percent: edge floor for Anytime TD "Yes"
  defThreshold: number; // percent: edge floor for NBA defense markets (steals, blocks, steals + blocks, turnovers)
}

export interface AltPrefs {
  threshold: number; // percent
  minOdds: number;
  maxOdds: number;
  minProb: number; // percent chance to hit
  requireAgree: boolean;
}

export interface GridPrefs {
  pvMinOdds?: number | null; // Player view odds range (null = no limit)
  pvMaxOdds?: number | null;
  pvBet?: import("@/lib/betFilters").BetFilters; // Player Cards and Ladders: hit rate, side, matchup, position
  pvLadderMin?: number; // Ladders to Target: rung edge floor, %
  pvStarMin?: number; // Star Plays: lowest main-line edge shown, %
  pvStars?: string[]; // players you've starred as stars
  pvCardTab?: "plays" | "stars" | "all"; // Player Cards: which players are listed
  pvUnverified?: boolean; // Player Cards (NFL): also list the markets outside isCardMarket
  pvShowFair?: boolean;
  pvAllBooks?: boolean; // ladder panel: every book under each line
  pvMode?: "cards" | "atd" | "parlays";
  pvAtdView?: "singles" | "parlays";
  pvParlay?: Partial<import("@/components/ParlayBoard").ParlayPrefs>; // ATD parlays
  pvLadParlay?: Partial<import("@/components/ParlayBoard").ParlayPrefs>; // ladder parlays
  pvMainParlay?: Partial<import("@/components/ParlayBoard").ParlayPrefs>; // main-line parlays
  pvBuildPicks?: string[]; // legs picked in the parlay builder (main, alt and ATD mixed)
  playsView?: "singles" | "parlays";
  pvLadView?: "list" | "parlays";
  pvLadStarsOnly?: boolean; // Ladders list: only your stars (default on) // Player view: cards or the Anytime TD allocation table
  /** books hidden on the Bet pages, per sport (pvHiddenBooks is the old shared list, used until a sport has its own) */
  pvHiddenBooksBy?: Partial<Record<Sport, string[]>>;
  /** Odds Grid book columns hidden, per sport (hiddenBooks is the old shared list) */
  hiddenBooksBy?: Partial<Record<Sport, string[]>>;
  pvHiddenBooks?: string[]; // books hidden on the Player view // ladder side panel: show fair odds // Player view: hide edges above this % (blank = no cap)
  pvAlts?: string; // retired: alt-line layout switch (Side Panel is the only layout)
  betTypes: string[]; // market keys; empty = all
  phase: "pregame" | "both" | "live";
  showEdge: boolean;
  hiddenBooks: string[];
  bookOrder: string[];
  collapsed: string[]; // market keys
  atdView?: "heat" | "photos" | "bars"; // TD Allocation: how the stake table looks
  compareClosed?: string[]; // Compare: markets with their book list collapsed
  compareFantasy?: boolean; // Compare: fantasy points, any RB, WR or TE together
  compareScoring?: "full" | "half"; // Compare, Fantasy: points per catch (full PPR unless picked)
  boardTab?: string; // Game Board and Build's board: the open tab ("games", "all" or a market key)
  buildView?: "board" | "list"; // how Build a Parlay lists its legs
  buildHideEdge?: boolean; // Build a Parlay's list: no edge column
  buildHideOu?: boolean; // Build a Parlay's list, owner only: lines without the o or u
  boardBook?: string; // Game Board: prices from this book only (blank = best of your books)
  oddsFull?: boolean; // Odds Grid density: Full instead of Compact
  playsAgree?: boolean; // Plays: only bets your projection is on the same side of
  parlaySource?: "main" | "plays" | "ladder" | "atd"; // Parlays page: where the legs come from
  playsAlts?: boolean; // Plays list: include alt lines
  ladClosed?: string[]; // Ladders: collapsed players, open by default ("player|game", so the next game starts open)
  playsOpen?: string[]; // Plays list: expanded market sections, all collapsed by default ("main:pass", "alt:rush")
  playsAltStars?: boolean; // Plays list (NFL and NBA): alt lines show only your star players, overs only
  playsAltMax?: number; // Plays list: highest alt price shown (American, e.g. 400)
  /** Plays tab market group (football): all, pass, rush, rec, td, other */
  playsGroup?: string;
  playsGroupBy?: "market" | "game" | "book" | "time"; // Plays list: what its sections are (markets unless picked)
  playsFair?: boolean; // Plays list: show fair odds instead of edge
  playsNegAtd?: boolean; // Plays list (football): also list Anytime TDs under the minimum edge, negative ones included
  freeStars?: boolean; // Parlays without projections: only your stars
  railClosed?: boolean; // Plays, Player Cards, Ladders: right-hand panel (player details, bet slip) hidden
  pvBetTypes?: string[]; // Player / Ladders tabs: markets shown (empty = all)
}

export interface AppState {
  sport: Sport;
  market: string; // "all" or market key
  selectedGames: string[];
  filters: Filters;
  projectionSets: ProjectionSet[];
  activeSet: Partial<Record<Sport, string | null>>;
  activeAt?: Partial<Record<Sport, string>>; // the account's newest choice of file applied here (see lib/account)
  syncedAs?: string; // the account these files follow (a code, not the email)
  limitsSync?: { user?: string; unsaved?: boolean }; // whose bet limits these are (a code, not the email), and whether a change still has to be saved
  overrides: Record<string, number>; // `${playerId}:${market}` -> mean
  templates: MappingTemplate[];
  aliases: Record<string, string>; // normalized "name|team" -> playerId (manual fixes)
  watchlist: string[]; // `${playerId}:${market}`
  saved: string[]; // prop ids
  settings: Settings;
  grid: GridPrefs;
  slip: Record<string, SlipPick>; // playerId -> pick (one bet per player)
  placed?: Record<string, number>; // bets marked as placed: "propId|side|line" -> when
  edgePrefs: EdgePrefs;
  altPrefs: AltPrefs;

  set: (p: Partial<AppState>) => void;
  setSport: (s: Sport) => void;
  setFilters: (p: Partial<Filters>) => void;
  resetFilters: () => void;
  toggleGame: (id: string) => void;
  toggleWatch: (key: string) => void;
  toggleSaved: (id: string) => void;
  setSettings: (p: Partial<Settings>) => void;
  setGrid: (p: Partial<GridPrefs>) => void;
  upsertSet: (s: ProjectionSet) => void;
  deleteSet: (id: string) => void;
  setOverride: (key: string, v: number | null) => void;
  pick: (p: SlipPick) => void;
  unpick: (playerId: string) => void;
  togglePlaced: (key: string) => void;
  setEdgePrefs: (p: Partial<EdgePrefs>) => void;
  setAltPrefs: (p: Partial<AltPrefs>) => void;
}

export const DEFAULT_SETTINGS: Settings = {
  sim: DEFAULT_SIM_SETTINGS,
  fairSource: "proj",
  projWeight: 0.5,
  sharpBooks: ["pinnacle", "novig", "prophetx"],
  oddsFormat: "american",
  bankroll: 1000,
  kellyFraction: 0.25,
  myBooks: ["kalshi", "polymarket", "novig", "prophetx", "fanduel", "draftkings", "betmgm", "caesars", "thescore", "hardrock", "betrivers", "fanatics", "bet365"],
  stakeMode: "flat",
  flatStakes: { NBA: 20, NFL: 30, CFB: 30 },
  theme: "midnight",
};

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      sport: "NBA",
      market: "all",
      selectedGames: [],
      filters: DEFAULT_FILTERS,
      projectionSets: [],
      activeSet: {},
      overrides: {},
      templates: [],
      aliases: {},
      watchlist: [],
      saved: [],
      settings: DEFAULT_SETTINGS,
      grid: { betTypes: [], phase: "pregame", showEdge: false, hiddenBooks: [], bookOrder: [], collapsed: [] },
      slip: {},
      altPrefs: { threshold: 25, minOdds: -400, maxOdds: 600, minProb: 20, requireAgree: false },
      edgePrefs: { threshold: 25, minLiquidity: 10, atdThreshold: 0.5, defThreshold: 20 },

      set: (p) => set(p),
      setSport: (sport) => set({ sport, market: "all", selectedGames: [], grid: { ...get().grid, betTypes: [] }, filters: { ...get().filters, team: "", position: "" } }),
      setFilters: (p) => set({ filters: { ...get().filters, ...p } }),
      resetFilters: () => set({ filters: DEFAULT_FILTERS }),
      toggleGame: (id) => {
        const s = get().selectedGames;
        set({ selectedGames: s.includes(id) ? s.filter((x) => x !== id) : [...s, id] });
      },
      toggleWatch: (k) => {
        const w = get().watchlist;
        set({ watchlist: w.includes(k) ? w.filter((x) => x !== k) : [...w, k] });
      },
      toggleSaved: (k) => {
        const w = get().saved;
        set({ saved: w.includes(k) ? w.filter((x) => x !== k) : [...w, k] });
      },
      setSettings: (p) => set({ settings: { ...get().settings, ...p } }),
      setGrid: (p) => set({ grid: { ...get().grid, ...p } }),
      upsertSet: (s) => {
        const sets = get().projectionSets.filter((x) => x.id !== s.id);
        set({ projectionSets: [...sets, s] });
      },
      deleteSet: (id) => {
        const active = { ...get().activeSet };
        for (const k of Object.keys(active) as Sport[]) if (active[k] === id) active[k] = null;
        set({ projectionSets: get().projectionSets.filter((x) => x.id !== id), activeSet: active });
      },
      pick: (p) => set({ slip: { ...get().slip, [p.playerId]: p } }),
      togglePlaced: (key) => {
        const now = Date.now();
        const cur = Object.fromEntries(Object.entries(get().placed ?? {}).filter(([, t]) => now - t < 36 * 3600e3)); // marks last ~a day
        if (cur[key]) delete cur[key]; else cur[key] = now;
        set({ placed: cur });
      },
      unpick: (id) => {
        const s = { ...get().slip };
        delete s[id];
        set({ slip: s });
      },
      setEdgePrefs: (p) => set({ edgePrefs: { ...get().edgePrefs, ...p } }),
      setAltPrefs: (p) => set({ altPrefs: { ...get().altPrefs, ...p } }),
      setOverride: (key, v) => {
        const o = { ...get().overrides };
        if (v == null || !isFinite(v)) delete o[key];
        else o[key] = v;
        set({ overrides: o });
      },
    }),
    {
      name: "propsim-v1",
      version: 15,
      migrate: (persisted, version) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        if (version < 2 && p.settings) {
          // new books + flat staking defaults
          const mb = p.settings.myBooks ?? DEFAULT_SETTINGS.myBooks;
          p.settings = { ...p.settings, myBooks: Array.from(new Set([...mb, "fanatics", "bet365"])), stakeMode: "flat", flatStakes: DEFAULT_SETTINGS.flatStakes };
        }
        if (version < 5 && p.settings?.sim) {
          // simulator spreads recalibrated to Unabated fair odds + real NBA game logs (Dec 2026)
          p.settings = { ...p.settings, sim: { ...p.settings.sim, stats: defaultStatSettings() } };
        }
        if (version < 8 && p.edgePrefs) p.edgePrefs = { ...p.edgePrefs, threshold: 22.5 }; // new edge floor
        if (version < 10 && p.settings?.sim?.stats) {
          // NFL/CFB spreads fitted to Unabated fair odds (Dec 2026)
          const fresh = defaultStatSettings();
          const stats = { ...p.settings.sim.stats };
          for (const k of Object.keys(fresh)) if (k.startsWith("NFL:") || k.startsWith("CFB:")) stats[k] = fresh[k];
          p.settings = { ...p.settings, sim: { ...p.settings.sim, stats } };
        }
        if (version < 11 && p.settings?.sim) p.settings = { ...p.settings, sim: { ...DEFAULT_SIM_SETTINGS, stats: defaultStatSettings(), custom: false } }; // Unabated shapes are the standard
        if (version < 12 && p.settings) p.settings = { ...p.settings, myBooks: Array.from(new Set([...(p.settings.myBooks ?? DEFAULT_SETTINGS.myBooks), "novig", "prophetx"])) }; // new exchanges
        if (version < 13) {
          // drop saved picks of markets that are now hidden, so no page opens on an empty list
          const shown = (k: string) => !(p.sport && isHiddenMarket(p.sport, k));
          if (p.market && !shown(p.market)) p.market = "all";
          if (p.grid) p.grid = { ...p.grid, betTypes: (p.grid.betTypes ?? []).filter(shown), pvBetTypes: (p.grid.pvBetTypes ?? []).filter(shown) };
        }
        if (version < 14 && p.edgePrefs?.atdThreshold === 1) p.edgePrefs = { ...p.edgePrefs, atdThreshold: 0.5 }; // new Anytime TD floor, unless it was changed
        if (version < 15 && p.edgePrefs?.threshold === 22.5) p.edgePrefs = { ...p.edgePrefs, threshold: 25 }; // new edge floor, unless it was changed; defense markets start at 20
        return p as AppState;
      },
      merge: (persisted, current) => {
        const p = persisted as Partial<AppState>;
        return {
          ...current,
          ...p,
          filters: { ...DEFAULT_FILTERS, ...(p.filters ?? {}) },
          settings: {
            ...DEFAULT_SETTINGS,
            ...(p.settings ?? {}),
            // the Unabated-matched shapes are always used unless the user has customized them in Settings
            sim: p.settings?.sim?.custom
              ? { ...DEFAULT_SIM_SETTINGS, ...p.settings.sim, stats: { ...defaultStatSettings(), ...(p.settings.sim.stats ?? {}) } }
              : { ...DEFAULT_SIM_SETTINGS, stats: defaultStatSettings(), custom: false },
          },
          grid: { ...current.grid, ...(p.grid ?? {}) },
          edgePrefs: { ...current.edgePrefs, ...(p.edgePrefs ?? {}) },
          altPrefs: { ...current.altPrefs, ...(p.altPrefs ?? {}) },
        };
      },
    },
  ),
);
