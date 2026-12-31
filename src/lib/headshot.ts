/** A player's ESPN photo from our id ("NBA-4431678"), for players who aren't in the current games. College ids are left out: few have photos. */
export function espnHeadshot(playerId: string): string | undefined {
  const m = /^(NBA|NFL)-(\d+)$/.exec(playerId);
  return m ? `https://a.espncdn.com/i/headshots/${m[1].toLowerCase()}/players/full/${m[2]}.png` : undefined;
}
