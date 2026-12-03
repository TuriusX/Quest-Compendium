/**
 * What a Live mode session costs, from Gemini Live's own usage reports (live mode alpha, Dec 3 2026). Each report
 * covers one reply: everything Live held when it answered, by kind (text, audio, the screen frames), plus what it said.
 * Rates are Google's paid-tier prices for gemini-4-live per 1M tokens (Dec 2026); Google Search is counted per query.
 */
export const LIVE_RATE_IN: Record<string, number> = { TEXT: 0.75, IMAGE: 1.0, VIDEO: 1.0, AUDIO: 3.0 };
export const LIVE_RATE_OUT: Record<string, number> = { AUDIO: 12.0, TEXT: 4.5 };
/** One Google Search query (the app's search cost elsewhere: SEARCH_DOLLARS). */
export const LIVE_SEARCH_USD = 0.014;

type Detail = { modality?: string; tokenCount?: number };
export type LiveUsage = {
  promptTokenCount?: number;
  responseTokenCount?: number;
  thoughtsTokenCount?: number;
  toolUsePromptTokenCount?: number;
  promptTokensDetails?: Detail[];
  responseTokensDetails?: Detail[];
};

/** Dollars for one usage report. Unknown kinds are priced as audio (the dearest), so the cap is never undercounted. */
export function liveCostOf(u: LiveUsage | null | undefined): number {
  if (!u) return 0;
  let c = 0;
  const pin = u.promptTokensDetails || [];
  const pout = u.responseTokensDetails || [];
  for (const d of pin) c += ((d.tokenCount || 0) * (LIVE_RATE_IN[String(d.modality)] ?? 3)) / 1e6;
  for (const d of pout) c += ((d.tokenCount || 0) * (LIVE_RATE_OUT[String(d.modality)] ?? 12)) / 1e6;
  if (!pin.length && u.promptTokenCount) c += (u.promptTokenCount * 3) / 1e6;
  if (!pout.length && u.responseTokenCount) c += (u.responseTokenCount * 12) / 1e6;
  c += ((u.thoughtsTokenCount || 0) * 4.5) / 1e6;
  c += ((u.toolUsePromptTokenCount || 0) * 0.75) / 1e6;
  return c;
}

/** "4:05" for a number of seconds. */
export const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
