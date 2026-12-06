/**
 * Delete this playthrough (owner, Dec 6 2026: "a way to easily delete playthroughs that erase it everywhere but with an
 * are you sure you want to delete this playthrough warning"). Each app asks first, takes it off the device, then asks
 * the server (POST /api/account/erase-game) to take it off the account: the game's space, its playthrough record, its
 * story and its progress, recorded as erased so the player's other devices drop what they still have from before.
 * Offline, the request waits on this device and is sent the next time the app runs signed in (`at` keeps the time the
 * player deleted it, so nothing played since on another device is erased).
 */
export type EraseConn = { apiBase: string; token: () => Promise<string | null>; app?: string };
type Erase = { game: { name: string; appId?: number }; tabId?: string; names?: string[]; at: number };

/** True when the account no longer has it. */
async function send(c: EraseConn, tok: string, e: Erase): Promise<boolean> {
  try {
    const res = await fetch(`${c.apiBase}/api/account/erase-game`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, ...(c.app ? { 'X-QC-App': c.app } : {}) },
      body: JSON.stringify({ game: { name: e.game.name, appId: e.game.appId || 0 }, ...(e.tabId ? { tabId: e.tabId } : {}), names: (e.names || []).filter(Boolean).slice(0, 4), at: e.at }),
    });
    // 400: nothing to erase by that name; not worth trying again.
    return res.ok || res.status === 400;
  } catch {
    return false;
  }
}

const QUEUE = (uid: string) => `qc_erase_queue:${uid}`;
const readQueue = (uid: string): Erase[] => {
  try {
    const v = JSON.parse(localStorage.getItem(QUEUE(uid)) || '[]');
    return Array.isArray(v) ? v.filter((e) => e && e.game?.name && Number(e.at) > 0) : [];
  } catch {
    return [];
  }
};
const writeQueue = (uid: string, q: Erase[]) => {
  try {
    if (q.length) localStorage.setItem(QUEUE(uid), JSON.stringify(q.slice(-20)));
    else localStorage.removeItem(QUEUE(uid));
  } catch {
    /* not kept: tried again only while the app is open */
  }
};

let flushing: Promise<void> | null = null;
/** Sends what's waiting for this account (deleted while offline). */
export function flushErases(c: EraseConn, uid: string): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    try {
      const waiting = readQueue(uid);
      if (!waiting.length) return;
      const tok = await c.token().catch(() => null);
      if (!tok) return;
      const left: Erase[] = [];
      for (const e of waiting) if (!(await send(c, tok, e))) left.push(e);
      // Deleted again meanwhile: the queue may have grown; keep what's new.
      const now = readQueue(uid).filter((e) => !waiting.some((w) => w.at === e.at && w.game.name === e.game.name));
      writeQueue(uid, [...left, ...now]);
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** Takes the playthrough off the account (signed in only; a guest's is on this device only). Never throws. */
export async function eraseOnAccount(c: EraseConn, uid: string, game: { name: string; appId?: number }, o: { tabId?: string; names?: string[] } = {}): Promise<boolean> {
  const e: Erase = { game: { name: game.name, ...(game.appId ? { appId: game.appId } : {}) }, ...(o.tabId ? { tabId: o.tabId } : {}), names: o.names || [], at: Date.now() };
  const tok = await c.token().catch(() => null);
  if (tok && (await send(c, tok, e))) return true;
  writeQueue(uid, [...readQueue(uid), e]);
  return false;
}
