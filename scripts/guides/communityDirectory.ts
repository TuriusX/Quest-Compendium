import sites from './communityDirectory.json';

// Pinned offline candidates. A host match alone proves neither edition nor article identity.
// Only expose a lookup to discovery after per-game approval. Never persist these as a
// discovered wiki, so disabling a site takes effect without a cache migration.
const singleGames = new Set(['baldur-s-gate-3','starfield','undertale']);

export function directoryCandidate(key:string) {
  const entry=sites.find(s=>s.keys.includes(key));
  if(!entry) return;
  const {host,path,prefix}=entry;
  if(!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host) || !['/','/wiki/','/w/'].includes(path) ||
     (prefix && !/^[A-Za-z]+:$/.test(prefix))) return;
  return {
    id:entry.id, needsEditionCheck:!singleGames.has(key),
    wiki:{site:host.replace(/^www\./,''),page:'https://'+host+path+prefix},
  };
}

export function configuredWiki(key:string, allowed:string) {
  if(!allowed.split(',').map(s=>s.trim()).includes(key)) return;
  const entry=directoryCandidate(key);
  return entry && !entry.needsEditionCheck ? entry.wiki : undefined;
}
