/**
 * The web app's conversation when a game is opened signed in: the account's answers, then what only this device has
 * (audit B5, Dec 14 2026). An answer this device asked is "t…" here and "c-wt…-q" on the account; one it already
 * merged before is stored here under its account id. Both are the account's copy, so neither is kept twice (before,
 * every reopen added another copy of each account answer). A copy repeated by the old merge is dropped too.
 */
export function mergeTurns<T extends { id: string; at: number }>(fromCloud: T[], here: T[], clearedAt = 0, max = 40): T[] {
  const shown = new Set(fromCloud.map((x) => x.id));
  const onlyHere = here.filter((x) => !shown.has(x.id) && !shown.has(`c-w${x.id}-q`));
  const seen = new Set<string>();
  return [...fromCloud, ...onlyHere]
    .filter((x) => x.at > clearedAt && !seen.has(x.id) && (seen.add(x.id), true))
    .sort((a, b) => a.at - b.at)
    .slice(-max);
}
