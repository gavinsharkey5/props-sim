/**
 * Saves the betting lines for finished NFL games (costs Odds API credits).
 *
 *   npx vite-node scripts/backfill-nfl-lines.ts                     dry run: games and estimated credits
 *   npx vite-node scripts/backfill-nfl-lines.ts --run --game <id>   one game (ESPN event id)
 *   npx vite-node scripts/backfill-nfl-lines.ts --run --all         every game not saved yet
 *   --cap <credits>   stop before total spending passes this (default 40000, counting earlier runs)
 *
 * Reads ODDS_API_KEY and BLOB_READ_WRITE_TOKEN from .env.backfill (never committed).
 */
import fs from "node:fs";
import { list } from "@vercel/blob";
import { completedNflEvents } from "../src/lib/data/nflDefense";
import { MAX_GAME_COST, linesPath, readGameLines, saveGameLines } from "../src/lib/data/nflLines";
import { espnTeams, pool } from "../src/lib/data/espn";

for (const l of fs.readFileSync(".env.backfill", "utf8").split(/\r?\n/)) {
  const m = l.match(/^(ODDS_API_KEY|BLOB_READ_WRITE_TOKEN)=(.+)$/);
  if (m) process.env[m[1]] = m[2].trim();
}
const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
const CAP = Number(opt("--cap") ?? 40000);
const SEASON = Number(opt("--season") ?? 2026);
if (!isFinite(CAP)) throw new Error("--cap must be a number");

async function main() {
  const ids = await completedNflEvents((await espnTeams("NFL")).map((t) => t.id));
  const dir = linesPath(SEASON, "").replace(/\.json$/, "");
  const saved = new Set((await list({ prefix: dir, limit: 1000 })).blobs.map((b) => b.pathname.slice(dir.length).replace(/\.json$/, "")));
  let spent = (await pool([...saved], 12, (id) => readGameLines(SEASON, id))).reduce((a, g) => a + (g?.cost ?? 0), 0);
  const one = opt("--game");
  if (args.includes("--game") && (!one || !ids.includes(one))) throw new Error("--game needs a completed game's ESPN event id");
  const todo = (one ? [one] : ids).filter((id) => !saved.has(id));
  console.log(`${ids.length} finished games, ${saved.size} saved (${spent} credits so far), ${todo.length} to fetch, at most ${todo.length * (MAX_GAME_COST + 1)} credits`);
  if (!args.includes("--run")) return console.log("Dry run: nothing fetched.");
  if (!one && !args.includes("--all")) throw new Error("--run needs --game <id> or --all");

  let reserved = 0, failed = 0, stopped = false;
  await pool(todo, 4, async (id) => {
    if (stopped || spent + reserved + MAX_GAME_COST + 1 > CAP) { if (!stopped) console.log(`Stopped at the ${CAP} credit cap.`); stopped = true; return; }
    reserved += MAX_GAME_COST + 1;
    try {
      const g = await saveGameLines(id);
      spent += g.cost;
      console.log(`${g.date} ${id}: ${g.cost} credits, ${Object.keys(g.players).length} players, snapshot ${g.snapshot}, account used ${g.used}${g.fuzzy.length ? `, close spellings: ${g.fuzzy.join("; ")}` : ""}${g.misses.length ? `, not in box score: ${g.misses.join(", ")}` : ""}`);
      if (g.cost > MAX_GAME_COST + 1) { stopped = true; console.log("Cost more than expected: stopping."); }
    } catch (e) {
      failed++;
      spent += MAX_GAME_COST + 1; // unknown whether it was charged: assume it was
      console.log(`${id}: ${String(e)}`);
      if (failed >= 5) { stopped = true; console.log("Five failures: stopping."); }
    } finally { reserved -= MAX_GAME_COST + 1; }
  });
  console.log(`Done. Total credits ${spent}, failed ${failed}.`);
}
main().catch((e) => { console.error(String(e)); process.exit(1); });
