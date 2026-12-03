/**
 * What the achievement researchers ask and how their replies are read: the achievement guide builder
 * (scripts/guides/achievements.ts) and the on-demand help for any game (achievementHelp.ts) use the same rules, so a
 * tip means the same thing wherever it came from.
 */

/** Labels an achievement can carry (the page shows and filters on them; missable is its own field). */
export const LABELS = ['collectible', 'cumulative', 'difficulty', 'online', 'buggy'];

/** What counts as missable, the same for every game. */
export const MISSABLE =
  'Missable means only this: the achievement becomes permanently impossible in that playthrough after a specific point ' +
  'in the story (a quest that closes, an area you can never return to, a one-time choice). These are NOT missable: ' +
  'difficulty requirements, collectibles or tasks you can still finish later, and anything you can still get in the ' +
  'post-game or in New Game+. When in doubt, answer no. ';

/** The reply's line format (the area part's wording differs: a guide's area names, or the game's own place names). */
export const achLineFormat = (areaPart: string) =>
  'Reply with one line per achievement, exactly:\n' +
  `ACH: achievement name | missable: yes or no | ${areaPart} | labels: any of collectible (find or collect all of something), cumulative (do something many times), difficulty (needs a difficulty setting or a no-death run), online (needs online or co-op play), buggy (known to sometimes not unlock), separated by commas, or none | how to unlock it, in one or two short sentences\n`;

export type AchLine = { name: string; missable: boolean; area: string; labels: string[]; how: string };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const sameAchName = (a: string, b: string) => !!norm(a) && norm(a) === norm(b);

/** One reply line, or null. Labels sit between the area and the how-to (older replies without them still read). */
export function parseAchLine(line: string): AchLine | null {
  const m = line.match(/^\s*[-*]?\s*ACH:\s*(.+?)\s*\|\s*missable:\s*(yes|no)\s*\|\s*([^|]*?)\s*\|\s*(?:labels?:\s*([^|]*?)\s*\|\s*)?(.+)$/i);
  if (!m) return null;
  const labels = String(m[4] || '').toLowerCase().split(/\s*,\s*/).filter((l) => LABELS.includes(l));
  return { name: m[1].trim(), missable: /yes/i.test(m[2]), area: m[3].trim(), labels, how: m[5].trim().slice(0, 400) };
}
