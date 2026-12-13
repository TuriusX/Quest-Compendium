/**
 * One question tab (owner, Dec 13 2026: "having 1 question tab instead of a full and quick tab would be a more
 * streamlined experience if done right"): Ask is the only question tab. The player no longer picks Quick or Full; the
 * server picks per question (server.ts oneTab: small talk the quick reply, free of the day's questions; the rest a real
 * answer, light or medium by type; spoken questions written out first so they're routed the same way). Talk's view
 * stays only for Live (owner-only). Off (false) brings back the Full and Quick tabs as they were.
 */
export const ONE_TAB = true;
