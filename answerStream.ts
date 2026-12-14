/**
 * Showing an answer as it's written (owner, Nov 3 2026; the website's questions, siteAsk.ts). The model's reply comes in
 * pieces, with lines the player must never see in it (<qc-steps>, <qc-place>, the guide's [g12] tags) that are only taken out
 * once the whole reply is in. visiblePart says how much of the reply so far can be shown; the finished answer replaces it.
 */

/** Google Search's citation numbers as the model can write them: [1.0.25], [1.0.7, 1.0.25] (search, result, part). */
export const SEARCH_NUMBERS = /[ \t]*\[\s*\d+\.\d+\.\d+(?:\s*,\s*\d+\.\d+\.\d+)*\s*\]/g;

/** What can be shown of a reply so far: nothing that is, or might be the start of, one of our lines. */
export function visiblePart(raw: string): string {
  const text = String(raw || '');
  // A reply opening with the search line is a request for a search, however it goes on (searchPolicy.ts asksForSearch).
  if (/^\s*<qc-search/i.test(text)) return '';
  let s = text
    .replace(/(?:```[a-z]*\s*)?<qc-[a-z-]+(?:\s[^>]*)?>[\s\S]*?<\/qc-[a-z-]+>(?:\s*```)?/gi, '')
    .replace(/<qc-[a-z-]+[^>]*\/>/gi, '')
    .replace(/[ \t]*\[\s*g\d+(?:\s*[,;]\s*g\d+)*\s*\]/g, '')
    .replace(/[ \t]*\[\s*PerQueryResult\([^\]]*\]/g, '')
    .replace(SEARCH_NUMBERS, '');
  const open = s.search(/<qc-/i);
  if (open >= 0) s = s.slice(0, open);
  return s
    .replace(/<(?:q(?:c(?:-[a-z-]*)?)?)?$/i, '')
    .replace(/[ \t]*\[(?:\s*g\d*(?:\s*[,;]\s*g?\d*)*|\s*P[a-zA-Z]*(?:\([^\]]*)?|\s*\d[\d., \t]*)?$/, '')
    .replace(/`{1,3}[a-z]*\s*$/i, '');
}

/** The next thing to send, given what was shown and what can be shown now. */
export function nextPiece(shown: string, now: string): { add: string } | { replace: string } | null {
  if (now === shown) return null;
  return now.startsWith(shown) ? { add: now.slice(shown.length) } : { replace: now };
}

/**
 * A time limit that doesn't cut off an answer the player is already reading (Dec 1 2026): at `ms`, an answer that has
 * started showing (writing() true) gets up to `moreMs` more to finish; one that hasn't is given up on as before.
 */
export function limitUnlessWriting<T>(p: Promise<T>, ms: number, moreMs: number, writing: () => boolean, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let t: ReturnType<typeof setTimeout>;
    const fail = (after: number) => reject(new Error(`${label} timed out after ${after}ms`));
    t = setTimeout(() => {
      if (moreMs > 0 && writing()) t = setTimeout(() => fail(ms + moreMs), moreMs);
      else fail(ms);
    }, ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * What the answer is doing before it's written (owner, Dec 1 2026: the Gemini app shows its thinking as it goes; Hydrogen
 * thinks and searches 10-25 s first): the headline of the model's latest thought summary ("**Tracking Barcus's
 * Travels**\n\nI'm now..."). Headlines about our own instructions or tags are skipped (the one before stays).
 */
export function thoughtHeadline(thoughts: string): string {
  let best = '';
  for (const m of String(thoughts || '').matchAll(/\*\*([^*\n]{3,90})\*\*/g)) {
    const h = m[1].trim().replace(/[.:]+$/, '');
    if (/qc-|<|\b(prompts?|instructions?|system|json|tags?|format(ting)?|guide entr(y|ies)|markers?|user'?s?|response|rules?|answers?|reply|query|pro|request|strategy|information|completeness|approach|structur\w*|draft\w*|output|final\w*|formulat\w*|plan(ning)?)\b/i.test(h)) continue;
    best = h;
  }
  return best;
}

/** A streamed reply read to its end, as the one reply generateContent would have returned. Search details are added up. */
export async function collectStream(stream: AsyncIterable<any>, onText: (all: string) => void, onThought?: (thoughts: string) => void) {
  let text = '', thoughts = '', usageMetadata: any, finishReason: any;
  const grounding: any = { webSearchQueries: [], groundingChunks: [], groundingSupports: [] };
  let grounded = false;
  for await (const c of stream) {
    const piece = String(c?.text || '');
    if (c?.usageMetadata) usageMetadata = c.usageMetadata;
    const cand = c?.candidates?.[0];
    if (cand?.finishReason) finishReason = cand.finishReason;
    // Thought summaries (includeThoughts): never part of the text (the SDK's text leaves them out), only for onThought.
    if (onThought) {
      const th = (cand?.content?.parts || []).filter((p: any) => p?.thought === true && typeof p.text === 'string').map((p: any) => p.text).join('');
      if (th) { thoughts += th; onThought(thoughts); }
    }
    const g = cand?.groundingMetadata;
    if (g) {
      grounded = true;
      for (const q of g.webSearchQueries || []) if (!grounding.webSearchQueries.includes(q)) grounding.webSearchQueries.push(q);
      grounding.groundingChunks.push(...(g.groundingChunks || []));
      grounding.groundingSupports.push(...(g.groundingSupports || []));
    }
    if (piece) {
      text += piece;
      onText(text);
    }
  }
  return { text, usageMetadata, candidates: [{ finishReason, ...(grounded ? { groundingMetadata: grounding } : {}) }] };
}

/**
 * Whether the app has stopped waiting for this answer (audit A4, Dec 14 2026): the connection closed before the reply
 * was finished. Then the question isn't charged and no fallback answer is started: the app has already shown "timed
 * out", so charging for an answer nobody gets would cost the player a question.
 */
export function watchClient(res: { on: (ev: 'close', fn: () => void) => unknown; writableEnded?: boolean }): () => boolean {
  let gone = false;
  res.on('close', () => { if (!res.writableEnded) gone = true; });
  return () => gone;
}
