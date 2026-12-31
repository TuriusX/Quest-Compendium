// Run: npx tsx tests/guestStart.test.ts   (the desktop app opens straight in as a guest, owner Dec 31 2026)
import assert from 'node:assert/strict';
import { startAsGuest } from '../src/utils/guestStart';
import { claimLocalTabs } from '../src/utils/localTabs';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
};
const desktop = { desktop: true, companion: false };
const guest = (s: ReturnType<typeof store>) => s.getItem('quest_guest_session');

// A new player: a guest right away, and the same one the next time.
{
  const s = store();
  assert.equal(startAsGuest(s, desktop), true);
  const id = guest(s);
  assert.match(id!, /^guest_[a-z0-9]{5,10}$/);
  assert.equal(startAsGuest(s, desktop), false);
  assert.equal(guest(s), id);
}
// They saw the old sign-in window and closed the app: settings and an empty list of games aren't an account.
assert.equal(startAsGuest(store({ quest_compendium_settings: '{}', quest_compendium_tabs: '[]', quest_compendium_tabs_backup: '[]' }), desktop), true);
// Signed out, or the sign-in ended: the sign-in window, as before.
{
  const s = store();
  claimLocalTabs(s, 'uid1', []);
  assert.equal(startAsGuest(s, desktop), false);
  assert.equal(guest(s), null);
}
for (const had of [{ quest_tabs_owner: 'uid1' }, { quest_compendium_tabs_uid1: '[]' }, { quest_pro_uid1: 'true' }, { quest_compendium_tabs: '[{"id":"a"}]' }])
  assert.equal(startAsGuest(store(had as any), desktop), false, JSON.stringify(had));
// Never on the web or in the companion window (which signs in with a code), and storage that fails doesn't stop the app.
assert.equal(startAsGuest(store(), { desktop: false, companion: false }), false);
assert.equal(startAsGuest(store(), { desktop: true, companion: true }), false);
assert.equal(startAsGuest({ ...store(), getItem: () => { throw new Error('no storage'); } } as any, desktop), false);
console.log('guest start: all passed');
