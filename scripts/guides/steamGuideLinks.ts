// Static links for player-configured launchers. No account, query logging,
// library upload or live call to the answer service. Only ship published guides.
export type SteamGuide = {key: string; game: string; published: number; appId?: number};

export function steamGuideLinks(games: readonly SteamGuide[]) {
  const groups = new Map<number, Map<string, string>>();
  for (const {appId, key, game, published} of games) {
    if (!appId || !Number.isSafeInteger(appId) || appId <= 0 || appId > 0x7fffffff ||
        !Number.isInteger(published) || published < 1 || !game?.trim() || !/^[a-z0-9][a-z0-9-]*$/.test(key)) continue;
    if (!groups.has(appId)) groups.set(appId, new Map());
    groups.get(appId)!.set(key, game);
  }
  const redirects: string[] = [];
  const collections = new Map<number, {key:string; game:string}[]>();
  for (const appId of [...groups.keys()].sort((a,b) => a-b)) {
    const matches = [...groups.get(appId)!].map(([key, game]) => ({key, game}))
      .sort((a,b) => a.game.localeCompare(b.game,'en',{numeric:true}));
    if (matches.length === 1) {
      // A collection may gain another game next month. Never cache a permanent redirect.
      redirects.push(`/go/steam/${appId} /guides/${matches[0].key}/ 302`);
    } else {
      collections.set(appId, matches);
    }
  }
  return {redirects, collections};
}
