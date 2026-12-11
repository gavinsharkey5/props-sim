export type Sport = "NBA" | "NFL" | "CFB";
export const SPORTS: Sport[] = ["NFL", "NBA", "CFB"];

export interface Team {
  id: string;
  sport: Sport;
  abbr: string;
  name: string;
  color: string;
  record: string;
  conference?: string;
  confRank?: number;
  recent?: ("W" | "L")[];
  logo?: string;
}

export interface Game {
  id: string;
  sport: Sport;
  homeId: string;
  awayId: string;
  start: string; // ISO
  spread: number; // home spread
  total: number;
  status: "pregame" | "live" | "final";
}

export interface Player {
  id: string;
  sport: Sport;
  name: string;
  teamId: string;
  pos: string;
  headshot?: string;
}

export interface GameLog {
  date: string;
  season: number;
  oppId: string;
  home: boolean;
  minutes: number; // minutes (NBA) or snaps (NFL/CFB)
  stats: Record<string, number>;
  without?: string[]; // teammate player ids who did not play
}

export interface BookPrice {
  book: string;
  line: number;
  over: number | null;
  under: number | null;
  liquidity?: number; // prediction markets/exchanges, USD
  overLink?: string; // deep link that adds the bet to the book's slip
  underLink?: string;
  updated?: string; // ISO time the book last changed this market
}

export interface Prop {
  id: string; // playerId:market:line
  playerId: string;
  gameId: string;
  market: string;
  line: number;
  alt: boolean;
  books: BookPrice[];
}

export interface Slate {
  sport: Sport;
  updatedAt: string;
  teams: Record<string, Team>;
  games: Game[];
  players: Record<string, Player>;
  logs: Record<string, GameLog[]>;
  props: Prop[];
  /** dvp[teamId][pos][statKey] = rank (1 = toughest, N = softest) */
  dvp: Record<string, Record<string, Record<string, number>>>;
  /** allowed[teamId][pos][statKey] = avg allowed per game to that position */
  allowed: Record<string, Record<string, Record<string, number>>>;
  dvpTeams: number;
  currentSeason: number;
}

export interface Book {
  key: string;
  name: string;
  short: string;
  type: "sportsbook" | "sharp" | "exchange" | "prediction";
  color: string; // brand color for the badge
  /** optional logo image (e.g. /books/fanduel.svg in /public, or a provider URL) */
  logo?: string;
}

export const BOOKS: Book[] = [
  { key: "kalshi", name: "Kalshi", short: "KAL", type: "prediction", color: "#00D18F" },
  { key: "polymarket", name: "Polymarket", short: "POLY", type: "prediction", color: "#2E5CFF" },
  { key: "prophetx", name: "ProphetX", short: "PX", type: "exchange", color: "#7C3AED" },
  { key: "novig", name: "Novig", short: "NOV", type: "exchange", color: "#14B8A6" },
  { key: "pinnacle", name: "Pinnacle", short: "PIN", type: "sharp", color: "#F97316" },
  { key: "fanduel", name: "FanDuel", short: "FD", type: "sportsbook", color: "#1493FF" },
  { key: "draftkings", name: "DraftKings", short: "DK", type: "sportsbook", color: "#53D337" },
  { key: "betmgm", name: "BetMGM", short: "MGM", type: "sportsbook", color: "#C5A55A" },
  { key: "caesars", name: "Caesars", short: "CZR", type: "sportsbook", color: "#B08D57" },
  { key: "thescore", name: "theScore Bet", short: "SCR", type: "sportsbook", color: "#FF5A1F" },
  { key: "hardrock", name: "Hard Rock", short: "HR", type: "sportsbook", color: "#A855F7" },
  { key: "betrivers", name: "BetRivers", short: "BR", type: "sportsbook", color: "#2563EB" },
  { key: "fanatics", name: "Fanatics", short: "FAN", type: "sportsbook", color: "#E11D48" },
  { key: "bet365", name: "bet365", short: "365", type: "sportsbook", color: "#0E7C4A" },
];
export const BOOK_BY_KEY: Record<string, Book> = Object.fromEntries(BOOKS.map((b) => [b.key, b]));
