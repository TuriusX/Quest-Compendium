import type { Achievement, GameTab, SteamGameData } from '../types';

// Desktop receives the running game's id. A manually selected game's achievements
// still load on open, and stay live while the player has its drawer open.
export function shouldPollSteam(desktop: boolean, running: boolean, drawer: boolean) {
  return !desktop || running || drawer;
}

function sameRows<T>(a: T[], b: T[]) {
  return a === b || (a.length === b.length && a.every((item, i) =>
    item === b[i] || JSON.stringify(item) === JSON.stringify(b[i])));
}

export function refreshSteam(game: SteamGameData, incoming: Achievement[], news?: string[]): SteamGameData {
  const old = game.achievements ?? [];
  const unlocked = new Map(old.filter(a => a.unlocked).map(a => [a.apiname || a.name, a]));
  // Don't let a stale Steam response relock a previously unlocked achievement.
  const next = incoming.map(a => a.unlocked ? a : unlocked.get(a.apiname || a.name) ?? a);
  const achievements = game.achievements && sameRows(old, next) ? old : next;
  const patchNotes = news && !sameRows(game.patchNotes ?? [], news) ? news : game.patchNotes;
  if (achievements === game.achievements && patchNotes === game.patchNotes) return game;
  return { ...game, achievements, patchNotes };
}

export function refreshTabSteam(tabs: GameTab[], id: string, expected: SteamGameData, rows: Achievement[], news?: string[]) {
  const tab = tabs.find(t => t.id === id);
  if (!tab || tab.activeSteamGame?.appId !== expected.appId) return tabs;
  const next = refreshSteam(tab.activeSteamGame, rows, news);
  if (next === tab.activeSteamGame) return tabs;
  return tabs.map(t => t === tab ? { ...t, activeSteamGame: next } : t);
}
