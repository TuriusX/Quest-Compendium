import type { SteamGameData } from '../types';

// These shortcuts are used before Steam has identified a player. Keep personal progress
// and patch notes out of the picker, even when Steam is unavailable.
type StarterGame = Pick<SteamGameData, 'name' | 'appId' | 'genre' | 'developer'>;
export const POPULAR_STEAM_GAMES: SteamGameData[] = [
  { name: 'Elden Ring', appId: 1245620, genre: 'Action RPG / Soulslike', developer: 'FromSoftware Inc.' },
  { name: "Baldur's Gate 3", appId: 1086940, genre: 'CRPG / Turn-Based D&D', developer: 'Larian Studios' },
  { name: 'Cyberpunk 2077', appId: 1091500, genre: 'Action RPG / Cyberpunk', developer: 'CD PROJEKT RED' },
  { name: 'Hollow Knight', appId: 367520, genre: 'Metroidvania / Soulslike', developer: 'Team Cherry' },
] satisfies StarterGame[];
