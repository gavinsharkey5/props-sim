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

/** Both sides of one game bet. a: away or over, b: home or under. aMoney/bMoney: dollars available, at exchanges that say. */
export interface LinePair { a: number | null; b: number | null; aMoney?: number; bMoney?: number }
/** One book's prices on a game. The spread's point is the home team's. */
export interface BookGameLine { book: string; updated?: string; ml?: LinePair; spread?: LinePair & { point: number }; total?: LinePair & { point: number } }

export interface Game {
  id: string;
  sport: Sport;
  homeId: string;
  awayId: string;
  start: string; // ISO
  spread: number | null; // home spread; null: no book has posted one
  total: number; // 0: no book has posted one
  status: "pregame" | "live" | "final";
  lines?: BookGameLine[]; // server only: the site gets these with the odds, which it asks for every minute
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
  minutes?: number; // minutes (NBA) or offensive snaps (NFL); blank when unknown
  stats: Record<string, number>;
  teamId?: string; // the team he played this game for
}

export interface BookPrice {
  book: string;
  line: number;
  over: number | null;
  under: number | null;
  overMoney?: number; // prediction markets/exchanges: USD available at the over price
  underMoney?: number;
  liquidity?: number; // one amount for both sides (sample data, and odds saved before 2026-12-30); read these with moneyOn
  overLink?: string; // deep link that adds the bet to the book's slip
  underLink?: string;
  updated?: string; // ISO time the odds feed last confirmed this market
  altFill?: boolean; // an alt-ladder price at the main line, from a book whose own main line is missing or at another number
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
  { key: "kalshi", name: "Kalshi", short: "KAL", type: "prediction", color: "#00D18F", logo: "https://www.google.com/s2/favicons?domain=kalshi.com&sz=64" },
  { key: "polymarket", name: "Polymarket", short: "POLY", type: "prediction", color: "#2E5CFF", logo: "https://www.google.com/s2/favicons?domain=polymarket.com&sz=64" },
  { key: "prophetx", name: "ProphetX", short: "PX", type: "exchange", color: "#7C3AED", logo: "https://www.google.com/s2/favicons?domain=prophetx.co&sz=64" },
  { key: "novig", name: "Novig", short: "NOV", type: "exchange", color: "#14B8A6", logo: "https://www.google.com/s2/favicons?domain=novig.us&sz=64" },
  { key: "pinnacle", name: "Pinnacle", short: "PIN", type: "sharp", color: "#F97316", logo: "https://www.google.com/s2/favicons?domain=pinnacle.com&sz=64" },
  { key: "fanduel", name: "FanDuel", short: "FD", type: "sportsbook", color: "#1493FF", logo: "https://www.google.com/s2/favicons?domain=fanduel.com&sz=64" },
  { key: "draftkings", name: "DraftKings", short: "DK", type: "sportsbook", color: "#53D337", logo: "https://www.google.com/s2/favicons?domain=draftkings.com&sz=64" },
  { key: "betmgm", name: "BetMGM", short: "MGM", type: "sportsbook", color: "#C5A55A", logo: "https://www.google.com/s2/favicons?domain=betmgm.com&sz=64" },
  { key: "caesars", name: "Caesars", short: "CZR", type: "sportsbook", color: "#B08D57", logo: "https://www.google.com/s2/favicons?domain=caesars.com&sz=64" },
  { key: "thescore", name: "theScore Bet", short: "SCR", type: "sportsbook", color: "#FF5A1F", logo: "https://www.google.com/s2/favicons?domain=thescore.bet&sz=64" },
  { key: "hardrock", name: "Hard Rock", short: "HR", type: "sportsbook", color: "#A855F7", logo: "https://www.google.com/s2/favicons?domain=hardrock.bet&sz=64" },
  { key: "betrivers", name: "BetRivers", short: "BR", type: "sportsbook", color: "#2563EB", logo: "https://www.google.com/s2/favicons?domain=betrivers.com&sz=64" },
  { key: "fanatics", name: "Fanatics", short: "FAN", type: "sportsbook", color: "#E11D48", logo: "https://www.google.com/s2/favicons?domain=sportsbook.fanatics.com&sz=64" },
  { key: "bet365", name: "bet365", short: "365", type: "sportsbook", color: "#0E7C4A", logo: "https://www.google.com/s2/favicons?domain=bet365.com&sz=64" },
];
export const BOOK_BY_KEY: Record<string, Book> = Object.fromEntries(BOOKS.map((b) => [b.key, b]));
