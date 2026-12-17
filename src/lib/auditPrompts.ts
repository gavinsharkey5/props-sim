import { AUDIT_HEADER } from "./audit";

const MARKETS = {
  NFL: ["Passing Yards", "Passing Completions", "Rushing Yards", "Rushing Attempts", "Receiving Yards", "Receptions", "Anytime Touchdown Scorer (include the 2+ TD line if shown)"],
  NBA: ["Points", "Rebounds", "Assists", "Three Pointers Made", "Blocks", "Steals", "Turnovers", "Points Assists", "Points Rebounds", "Points Rebounds Assists", "Rebounds Assists", "Double Double", "Triple Double"],
};

const PROJ_HINT = {
  NFL: `- proj_1 / proj_2 / proj_3: every number in the PROJECTIONS cell with its label as shown, e.g. "Yds" 64.9 and "Rec" 3.9, or "Yds" 277.6 and "Comp" 22.1, or "Anytime TDS" 0.49.`,
  NBA: `- proj_1 / proj_2 / proj_3: every number in the PROJECTIONS cell with its label as shown, e.g. "Points" 24.1. For combo markets, record each component shown (Points, Rebounds, Assists). For Double Double and Triple Double, record the player's Points, Rebounds and Assists projections (look them up in the Points / Rebounds / Assists markets if the cell doesn't show them).
- minutes: the player's projected minutes if shown, otherwise leave blank.`,
};

/** The repeatable per-slate prompt for Claude in Chrome. Read-only on Unabated. */
export function auditPrompt(sport: "NFL" | "NBA"): string {
  return `You are helping me check that my props site prices player props the same way Unabated does. I'm logged in to Unabated (tools.unabated.com) in this browser.

Rules: only read what is on screen. Don't change any settings or filters, don't place bets, and don't call or copy Unabated's API. If a game, market or filter needs to be switched on to be visible, stop and ask me first.

Go to the ${sport} player props page with Fair Odds turned on. My own projections should already be uploaded and today's games selected; if the PROJECTIONS column is empty, stop and tell me.

For each market below, expand it fully (every market group and every player, including alt lines where a fair number is shown):
${MARKETS[sport].map((m) => `- ${m}`).join("\n")}

Record every player in ONE CSV file with exactly this header (same columns, same order):

${AUDIT_HEADER}

- sport: ${sport}
- market: the market name exactly as Unabated shows it.
- position and team: exactly as shown next to the name.
${PROJ_HINT[sport]}
- line, fair_over, fair_under: the small number to the left of each book's price is the fair odds for that line. Top = over / Yes, bottom = under / No. Write American odds with the sign, e.g. -170 or +215.
- book, book_over, book_under: one row per book column that shows a price, so every line / fair pair is captured.
- edge_over_pct, edge_under_pct: the % edges in the BEST LINE column, as shown.
- Leave a cell blank if nothing is shown. Don't summarize or skip players.

Save the file as unabated_${sport}_<date>_<games>.csv (for example unabated_${sport}_2026-12-17_SF-LAC.csv) and give it to me. Then list any market from the list above that you couldn't find, and anything that looks like a setting I've changed from Unabated's defaults.`;
}
