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

// ---- One PC, several accounts (audit, Dec 21 2026: the next account to sign in took over and uploaded the last one's
// games). The shared copy is the last account's, named by OWNER; an account only ever starts from its own. ----

const SHARED = 'quest_compendium_tabs';
const OWNER = 'quest_tabs_owner';
type Keys = Pick<Storage, 'getItem' | 'key' | 'length'>;

/** The other accounts that have kept games on this PC. */
export function otherAccounts(store: Keys, uid: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const id = /^quest_compendium_tabs_(.+)$/.exec(store.key(i) || '')?.[1];
    if (id && id !== 'backup' && id !== uid) out.push(id);
  }
  return out;
}

/** Whose games the shared copy holds (null: unknown, saved before accounts were kept apart). */
export function sharedOwner(store: Pick<Storage, 'getItem'>): string | null {
  try { return store.getItem(OWNER); } catch { return null; }
}

/**
 * This PC's copy of the account's games: its own, or the shared one when that can only be this account's (it says so, or
 * no other account has been here). Otherwise none: the account's games come from the cloud.
 */
export function accountTabs(store: Keys, uid: string): GameTab[] {
  const read = (key: string): GameTab[] | null => {
    try {
      const v = JSON.parse(store.getItem(key) || 'null');
      return Array.isArray(v) ? v.filter((t) => t && t.id !== 'guest-welcome-compendium' && t.name !== 'Welcome, Explorer') : null;
    } catch { return null; }
  };
  const own = read(`${SHARED}_${uid}`);
  if (own) return own;
  const owner = sharedOwner(store);
  const mine = owner ? owner === uid : !otherAccounts(store, uid).length;
  return (mine && read(SHARED)) || [];
}

/**
 * The games to show when this account signs in, or null when the ones on screen are its own already. `of`: whose are on
 * screen (an account's id, 'guest', or null: nobody's or unknown). Another account's are replaced by its own; a guest's
 * come along, since it's the guest who is signing in.
 */
export function tabsAtSignIn(store: Keys, uid: string, shown: { tabs: GameTab[]; of: string | null }): GameTab[] | null {
  if (shown.of === uid) return null;
  const own = accountTabs(store, uid);
  if (shown.of !== 'guest') return own;
  const have = new Set(own.map((t) => t.id));
  return [...own, ...shown.tabs.filter((t) => t && !have.has(t.id))];
}

/** The account that's signed in now: its games in both copies, then whose the shared one is (in that order, so a crash
 *  between the two never leaves another account's games under this one's name). */
export function claimLocalTabs(store: Store, uid: string, tabs: GameTab[]): void {
  saveLocalTabs(store, tabs, localTabKeys({ uid }));
  try { store.setItem(OWNER, uid); } catch { /* storage full: the next sign-in goes by the accounts' own copies */ }
}
