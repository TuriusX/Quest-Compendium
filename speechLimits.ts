/**
 * What may be read aloud by /api/tts (audit, Dec 21 2026): text only, one answer at a time, and an amount a day.
 *
 * The limits are far above real use, so they stop scripts and not players: the longest answer read aloud so far was
 * about 6,000 characters, and a day's allowance is about fifty full answers. Past them the apps do what they already do
 * when the server's voice is unavailable: the device's own voice reads the answer, whole.
 */
export const SPEECH_MAX_CHARS = 12_000;
/** A signed-in account's day. (Guests and callers without an account have the smaller limits of guestGuard.ts.) */
export const SPEECH_ACCOUNT_CHARS = 150_000;
/** And its requests a minute: a spoken reply asks once per sentence. */
export const SPEECH_ACCOUNT_PER_MIN = 240;

/** The request's text, or why it's refused. */
export function speechText(body: any): { text: string } | { status: number; error: string } {
  const text = body?.text;
  if (typeof text !== 'string' || !text.trim()) return { status: 400, error: 'Text is required for speech' };
  if (text.length > SPEECH_MAX_CHARS) return { status: 413, error: 'Too long to read aloud here. Using local fallback.' };
  return { text };
}

/** Counts something per key and day (UTC): take() says whether `n` more still fit, and counts them if so. */
export function dayCounter(perKey: number, total = Infinity, now: () => number = Date.now, maxKeys = 50_000) {
  let day = '', all = 0;
  const used = new Map<string, number>();
  return {
    take(key: string, n = 1): boolean {
      const today = new Date(now()).toISOString().slice(0, 10);
      if (today !== day) { day = today; all = 0; used.clear(); }
      const had = used.get(key) || 0;
      if (had + n > perKey || all + n > total || (!used.has(key) && used.size >= maxKeys)) return false;
      used.set(key, had + n);
      all += n;
      return true;
    },
  };
}
