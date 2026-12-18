import type { GameTab } from '../types';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

// Chromium can store an ASCII value in one byte per character. A single non-Latin
// character in an otherwise base64-heavy history can double the whole value.
// Ordinary JSON escapes keep older readers working, including surrogate pairs.
// Bound the work and expansion for large histories written primarily in non-Latin scripts.
export function compactLocalJson(json: string): string {
  if (json.length < 512 * 1024) return json;
  const wide = /[^\x00-\x7f]/g;
  const limit = Math.min(32768, Math.floor(json.length / 50));
  const parts: string[] = [];
  let from = 0;
  for (let match; (match = wide.exec(json));) {
    if (parts.length >= limit * 2) return json;
    parts.push(json.slice(from, match.index), '\\u' + json.charCodeAt(match.index).toString(16).padStart(4, '0'));
    from = match.index + 1;
  }
  if (!from) return json;
  parts.push(json.slice(from));
  return parts.join('');
}

// Account, shared fallback and sync backup remain independent. Compare the actual
// stored value on each write, since a different window or a cloud merge can change it.
export function saveLocalTabs(store: Store, tabs: GameTab[], keys: string[]) {
  const json = JSON.stringify(tabs);
  let compact: string | undefined;
  for (const key of keys) {
    let previous: string | null = null;
    try { previous = store.getItem(key); } catch { /* still try the write */ }
    if (previous === json) continue;
    compact ??= compactLocalJson(json);
    if (previous === compact) continue;
    try {
      store.setItem(key, compact);
    } catch {
      // A quota measured in characters may still fit the unescaped form.
      if (compact !== json) {
        try { store.setItem(key, json); } catch { /* other copies may still fit */ }
      }
    }
  }
}

export function localTabKeys(user: { uid: string; isGuest?: boolean } | null, guestSession = false) {
  if (user ? user.isGuest : guestSession) return ['quest_guest_tabs'];
  return user ? [`quest_compendium_tabs_${user.uid}`, 'quest_compendium_tabs'] : ['quest_compendium_tabs'];
}
