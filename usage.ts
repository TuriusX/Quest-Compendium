/**
 * AI cost log. Every Gemini call logs one line with its token counts and an estimated cost, e.g.
 *   [usage] chat gemini-3.8-flash in=6120 (image 1088) out=880 thinking=410 searches=1 ≈ $0.0094 (+$0.014 search)
 * so the cost of each feature (and each question) can be read straight from the server logs.
 *
 * Rates: Google's Gemini API price list (ai.google.dev/gemini-api/docs/pricing, Sept 2026), per million tokens.
 * Gemini 3.8 Flash and both voices are at introductory prices through Dec 31, 2026; they double on Jan 1, 2027
 * (RATE_CHANGES: the new rates apply from that day by themselves).
 * Output includes thinking. Search grounding: $14 per 1,000 search queries from the first one (no free allowance for
 * this project, per the Nov 2026 bill; one question can run several). A model with no price on file is counted at the most expensive rate
 * we know (UNKNOWN_RATE), so budgets and caps can never miss its spending, and each call is recorded (per day and
 * model, system/unpricedModels) for the pipeline's Discord summary to flag until its price is added here.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * The cost of one player request (chat): every logUsage call made while it's handled adds to it (tokens at the rates
 * below, searches at SEARCH_DOLLARS), for the per-player cost report (playerCosts.ts).
 */
export const requestCost = new AsyncLocalStorage<{ dollars: number; searches: number }>();

const RATES: Record<string, { input: number; output: number }> = {
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-3.1-pro-preview': { input: 2.0, output: 12.0 },
  'gemini-4-hydrogen': { input: 1.5, output: 7.5 }, // Nov 18, 2026 launch price; the app's questions from Nov 22, 2026 (medium for questions, low for the faster ones)
  'gemini-helium': { input: 1.5, output: 7.5 }, // Standard rates for evals, Dec 18, 2026. No routing change.
  // Place reading, Locate me, the free / backstop answers and the pipeline's light steps; per Google's price list (Oct 14, 2026).
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  'gemini-3.1-flash-tts-preview': { input: 0.5, output: 20.0 }, // audio output (rate from the project's billing report)
  'gemini-3.8-flash-tts': { input: 0.5, output: 9.0 }, // audio output, per Google's price list
  // The read-aloud voice: text in, audio out, per Google's price list (Oct 14, 2026): $0.50 / $6.00 through Dec 31, 2026,
  // $1.00 / $12.00 from Jan 1, 2027 (like Flash and Flash TTS, whose prices also double then).
  'gemini-3.8-flash-lite-tts': { input: 0.5, output: 6.0 },
  // OpenAI answers (openaiAnswer.ts), per OpenAI's price page (Nov 19, 2026). Searches: OPENAI_SEARCH_DOLLARS.
  'gpt-6.2-sol': { input: 2.0, output: 10.0 },
  'gpt-6-luna': { input: 0.1, output: 0.5 },
};
/** OpenAI's web search: $10 per 1,000 calls (the pages it reads are billed as input tokens, counted above). */
export const OPENAI_SEARCH_DOLLARS = 10 / 1000;
/** Speech to text for voice questions (gpt-transcribe): $0.0045 a minute. */
export const TRANSCRIBE_DOLLARS_PER_MINUTE = 0.0045;
const searchDollarsFor = (model: string) => (/^gpt-/i.test(model) ? OPENAI_SEARCH_DOLLARS : SEARCH_DOLLARS);
/**
 * Image models billed by the token (Nano Banana 2: drawn answers, picture upscales; $60 a million image tokens out, per
 * Google's price list). Kept apart from RATES so the rate for an unknown text model isn't raised to an image's.
 */
const IMAGE_RATES: Record<string, { input: number; output: number }> = {
  'gemini-3.1-flash-image': { input: 0.5, output: 60.0 },
};
/** Price changes Google has announced: from that day (UTC) on, the model's rate. */
const RATE_CHANGES: Record<string, { from: string; input: number; output: number }[]> = {
  'gemini-3.8-flash': [{ from: '2027-01-01', input: 1.5, output: 7.5 }],
  'gemini-3.8-flash-tts': [{ from: '2027-01-01', input: 1.0, output: 18.0 }],
  'gemini-3.8-flash-lite-tts': [{ from: '2027-01-01', input: 1.0, output: 12.0 }],
};
/** A model's rate on a day (default today, UTC): its latest announced change on or before that day, else RATES. */
export function rateOn(model: string, day = new Date().toISOString().slice(0, 10)): { input: number; output: number } | undefined {
  const change = (RATE_CHANGES[model] || []).filter((c) => c.from <= day).sort((a, b) => b.from.localeCompare(a.from))[0];
  return change ? { input: change.input, output: change.output } : RATES[model];
}
const SEARCH_COST = 14 / 1000; // every query: no free allowance for this project (the Nov 2026 bill)
/** What a search query costs in the ledgers and caps: billed in full. PIPELINE_SEARCH_DOLLARS overrides it. */
export const SEARCH_DOLLARS = Number.isFinite(Number(process.env.PIPELINE_SEARCH_DOLLARS)) && process.env.PIPELINE_SEARCH_DOLLARS ? Number(process.env.PIPELINE_SEARCH_DOLLARS) : SEARCH_COST;
/** Prompts over 200k tokens are billed at a higher rate on Pro (input and output). */
const LONG_PROMPT = 200_000;
const LONG_RATES: Record<string, { input: number; output: number }> = {
  'gemini-3.1-pro-preview': { input: 4.0, output: 18.0 },
};
export const BANNER_IMAGE_COST = 0.0336; // one 1K image from the Flash-Lite image model

/** The rate for a model with no price on file: the most expensive input and output rates we know (long prompts included). */
export const UNKNOWN_RATE = [...Object.values(RATES), ...Object.values(LONG_RATES), ...Object.values(RATE_CHANGES).flat()].reduce((m, r) => ({ input: Math.max(m.input, r.input), output: Math.max(m.output, r.output) }), { input: 0, output: 0 });
/** Whether a model has a price on file (text and audio models; banner images are priced per image). */
export const hasPrice = (model: string) => !!RATES[model] || !!IMAGE_RATES[model];
const rateOf = (model: string) => rateOn(model) || IMAGE_RATES[model] || UNKNOWN_RATE;

/**
 * A call to a model with no price on file: recorded per day and model in system/unpricedModels (calls, dollars at
 * UNKNOWN_RATE), for the Discord summary's warning. In the background; a failure to record never fails the call.
 */
export function noteUnpriced(model: string, dollars: number): void {
  if (!model || hasPrice(model) || /image/i.test(model)) return;
  console.warn(`[usage] ${model} has no price on file: counted at the top rate ($${UNKNOWN_RATE.input} / $${UNKNOWN_RATE.output} per million)`);
  void (async () => {
    try {
      const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
      const day = new Date().toISOString().slice(0, 10);
      await getFirestore().collection('system').doc('unpricedModels').set({ days: { [day]: { [model]: { calls: FieldValue.increment(1), dollars: FieldValue.increment(dollars) } } } }, { merge: true });
    } catch {
      /* not recorded */
    }
  })();
}

/** Estimated cost of one response in dollars (tokens only, searches excluded), or null for a model without a known rate. */
export function estimateCost(model: string, response: any): number | null {
  const u = response?.usageMetadata;
  if (!u) return null;
  const input = Number(u.promptTokenCount ?? 0);
  // No price on file: the most expensive known rate (noteUnpriced flags it).
  const rate = (input > LONG_PROMPT && LONG_RATES[model]) || rateOf(model);
  const out = Number(u.candidatesTokenCount ?? 0) + Number(u.thoughtsTokenCount ?? 0);
  return (input * rate.input + out * rate.output) / 1_000_000;
}

/**
 * Output caps. A call that sets no maxOutputTokens gets one: without it a reply that runs away can go on to the model's
 * ceiling (65,536 tokens, about $0.79 a call on Pro), and is billed even when our side has given up waiting. Speech and
 * image models are left alone (their output isn't text).
 */
export const OUTPUT_CAP = { pro: 8192, default: 16384 };
export function withOutputCap<T extends { model?: string; config?: any }>(request: T): T {
  const model = String(request?.model || '');
  if (/tts|image/i.test(model) || request?.config?.maxOutputTokens) return request;
  return { ...request, config: { ...(request?.config || {}), maxOutputTokens: /pro/i.test(model) ? OUTPUT_CAP.pro : OUTPUT_CAP.default } };
}

/**
 * A call that failed after it may have run (a timeout, a dropped connection, a 5xx) is billed for whatever it generated,
 * which we never see: it's counted at its worst case, the prompt plus the full output cap. Calls refused before running
 * (429 rate limits, 4xx) cost nothing.
 */
export function maybeBilledFailure(e: unknown): boolean {
  const s = String((e as any)?.message || e);
  if (/RESOURCE_EXHAUSTED|INVALID_ARGUMENT|PERMISSION_DENIED|API key|"code":\s*4\d\d|\b(400|401|403|404|429)\b/i.test(s)) return false;
  return /fetch failed|timeout|timed out|aborted|DEADLINE_EXCEEDED|INTERNAL|UNAVAILABLE|ECONNRESET|socket|"code":\s*5\d\d|\b50\d\b/i.test(s);
}
export function worstCaseDollars(request: { model?: string; contents?: any; config?: any }): number {
  const model = String(request?.model || '');
  const rate = rateOf(model);
  // Text in the prompt at about 4 characters a token; an image is about 1,100 tokens.
  let chars = 0, images = 0;
  const walk = (v: any) => {
    if (!v) return;
    if (Array.isArray(v)) return v.forEach(walk);
    if (typeof v === 'string') { chars += v.length; return; }
    if (typeof v === 'object') {
      if (v.inlineData) { images++; return; }
      Object.values(v).forEach(walk);
    }
  };
  walk(request?.contents);
  const input = chars / 4 + images * 1100;
  const out = Number(request?.config?.maxOutputTokens) || (/pro/i.test(model) ? OUTPUT_CAP.pro : OUTPUT_CAP.default);
  const r = (input > LONG_PROMPT && LONG_RATES[model]) || rate;
  return (input * r.input + out * r.output) / 1_000_000;
}

/** One response's usage as billed: tokens (thinking included) and searches, with their cost (searches at SEARCH_DOLLARS). */
export function billedUsage(model: string, response: any) {
  const u = response?.usageMetadata || {};
  const q = response?.candidates?.[0]?.groundingMetadata?.webSearchQueries;
  const searches = Array.isArray(q) ? q.length : 0;
  const tokens = estimateCost(model, response);
  if (tokens !== null && !hasPrice(model)) noteUnpriced(model, tokens);
  return {
    input: Number(u.promptTokenCount ?? 0), output: Number(u.candidatesTokenCount ?? 0), thinking: Number(u.thoughtsTokenCount ?? 0),
    searches, tokenDollars: tokens ?? 0, searchDollars: searches * searchDollarsFor(model), priced: hasPrice(model),
  };
}

export function logUsage(feature: string, model: string, response: any): void {
  // A Gemini request answered by OpenAI (openaiGemini.ts): priced as the model that answered.
  if (typeof response?.model === 'string' && /^gpt-/i.test(response.model)) model = response.model;
  const u = response?.usageMetadata;
  if (!u) return;
  const input = Number(u.promptTokenCount ?? 0);
  const answer = Number(u.candidatesTokenCount ?? 0);
  const thinking = Number(u.thoughtsTokenCount ?? 0);
  const image = Array.isArray(u.promptTokensDetails)
    ? u.promptTokensDetails.filter((d: any) => String(d?.modality).toUpperCase() === 'IMAGE').reduce((a: number, d: any) => a + Number(d?.tokenCount ?? 0), 0)
    : 0;
  const searches = Array.isArray(response?.candidates?.[0]?.groundingMetadata?.webSearchQueries)
    ? response.candidates[0].groundingMetadata.webSearchQueries.length
    : 0;
  // No price on file: counted at the most expensive known rate, and flagged (noteUnpriced).
  const rate = (input > LONG_PROMPT && LONG_RATES[model]) || rateOf(model);
  const cost = (input * rate.input + (answer + thinking) * rate.output) / 1_000_000;
  if (!hasPrice(model)) noteUnpriced(model, cost);
  const scope = requestCost.getStore();
  if (scope) {
    scope.dollars += (cost ?? 0) + searches * searchDollarsFor(model);
    scope.searches += searches;
  }
  // Gemini's own prompt caching (implicit: the same start of a request, like the rules text, re-used within minutes):
  // how much of the input it served from cache (session companion step 0, Nov 18 2026). Logged only; the cost above is
  // the full rate, so a cache hit makes it an overestimate.
  const cached = Number(u.cachedContentTokenCount ?? 0);
  console.log(
    `[usage] ${feature} ${model} in=${input}${image ? ` (image ${image})` : ''}${cached ? ` cached=${cached}` : ''} out=${answer} thinking=${thinking}` +
      (searches ? ` searches=${searches}` : '') +
      ` ≈ $${cost.toFixed(4)}${hasPrice(model) ? '' : ' (no price on file: top rate)'}` +
      (searches ? ` (+$${(searches * (/^gpt-/i.test(model) ? OPENAI_SEARCH_DOLLARS : SEARCH_COST)).toFixed(3)} search)` : ''),
  );
}

/** A voice question turned into text for an OpenAI answer (billed by the minute). */
export function logTranscribe(feature: string, model: string, seconds: number): void {
  if (!seconds) return;
  const cost = (seconds / 60) * TRANSCRIBE_DOLLARS_PER_MINUTE;
  const scope = requestCost.getStore();
  if (scope) scope.dollars += cost;
  console.log(`[usage] ${feature} ${model} audio=${seconds}s ≈ $${cost.toFixed(4)}`);
}

/** Banner art is billed per image rather than per token. */
export function logBanner(ok: boolean): void {
  console.log(`[usage] banner gemini-3.1-flash-lite-image ${ok ? `1 image ≈ $${BANNER_IMAGE_COST.toFixed(4)}` : 'failed (not billed)'}`);
}

/**
 * A streamed model call, capped and counted like a plain one (audit A1 and A3, Dec 14 2026): it gets the same output cap
 * (the stream had none, so a runaway reply was billed up to the model's ceiling), and it's counted from the last chunk's
 * usage. A stream that fails to open after it may have run, or ends without its usage (dropped, or stopped early), is
 * counted at its worst case plus the searches seen, so the spending record doesn't undercount; a complete stream is
 * counted once, from its own usage.
 */
export function countedStream(
  open: (request: any) => Promise<AsyncIterable<any>>,
  counter: () => (model: string, dollars: number, searches: number) => void,
) {
  return async (request: any): Promise<AsyncGenerator<any>> => {
    const capped = withOutputCap(request);
    const model = String(capped?.model || '');
    const count = counter();
    let it: AsyncIterable<any>;
    try {
      it = await open(capped);
    } catch (e) {
      if (maybeBilledFailure(e)) count(model, worstCaseDollars(capped), 0);
      throw e;
    }
    return (async function* () {
      let usageMetadata: any = null;
      const queries = new Set<string>();
      try {
        for await (const ch of it) {
          if (ch?.usageMetadata) usageMetadata = ch.usageMetadata;
          for (const q of ch?.candidates?.[0]?.groundingMetadata?.webSearchQueries || []) queries.add(String(q));
          yield ch;
        }
      } finally {
        try {
          const u = billedUsage(model, { usageMetadata: usageMetadata || {}, candidates: [{ groundingMetadata: { webSearchQueries: [...queries] } }] });
          count(model, (usageMetadata ? u.tokenDollars : worstCaseDollars(capped)) + u.searchDollars, u.searches);
        } catch { /* not counted */ }
      }
    })();
  };
}
