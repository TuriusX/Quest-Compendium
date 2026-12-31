/**
 * The desktop app opens straight in, as the Steam Deck does (owner, Dec 31 2026): a new player starts as a guest and
 * signs in when they want to, with the button at the top. Before, the first thing they saw was a sign-in window.
 *
 * Only on a PC no account has used: someone who signed out, or whose sign-in ended, still gets the sign-in window, so
 * they aren't dropped into an empty app without their games.
 */
type Store = Pick<Storage, 'getItem' | 'setItem' | 'key' | 'length'>;

const GUEST = 'quest_guest_session';
const SHARED = 'quest_compendium_tabs';

/** Whether an account has been signed in here: its games, whose the shared copy is, or its Premium note. */
export function accountWasHere(store: Omit<Store, 'setItem'>): boolean {
  if (store.getItem('quest_tabs_owner')) return true;
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i) || '';
    if (key.startsWith('quest_pro_') || (key.startsWith(`${SHARED}_`) && key !== `${SHARED}_backup`)) return true;
  }
  // Games saved before the copies were named after their account: somebody's.
  const shared = store.getItem(SHARED);
  return !!shared && shared !== '[]';
}

/** Starts a guest session when this is a new player's desktop app. Returns whether it did. Never throws. */
export function startAsGuest(store: Store, o: { desktop: boolean; companion: boolean }): boolean {
  try {
    if (!o.desktop || o.companion || store.getItem(GUEST) || accountWasHere(store)) return false;
    store.setItem(GUEST, 'guest_' + Math.random().toString(36).substring(2, 12));
    return true;
  } catch {
    return false; // no storage: the sign-in window, with its guest button
  }
}
