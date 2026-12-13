/**
 * A spoken question written out before it's answered (owner, Dec 13 2026, one question tab): the server can then pick
 * its answer by what was asked (small talk gets the quick reply, the rest light or medium by type, answerEffort.ts),
 * where before every voice question got the medium answer because the server couldn't read it first. About a third of
 * all questions are spoken. The player's words also show as their message.
 *
 * A short Flash-Lite call (well under a cent, about a second). Any failure: null, and the question is answered from
 * the recording as before.
 */
import { logUsage } from './usage';

type Gen = { models: { generateContent: (r: any) => Promise<any> } };

export const VOICE_TEXT_MODEL = 'gemini-3.1-flash-lite';

/** The spoken words, or null (no speech, unclear, or the call failed). */
export async function voiceText(ai: Gen, audioDataUrl: string, ctx: { game?: string; place?: string; language?: string } = {}, timeoutMs = 6000): Promise<string | null> {
  const m = String(audioDataUrl || '').match(/^data:(audio\/[a-zA-Z0-9+.-]+)(?:;[^,]*)?;base64,(.+)$/);
  const mimeType = m ? m[1] : 'audio/webm';
  const data = m ? m[2] : String(audioDataUrl || '').replace(/^data:[^,]*,/, '');
  if (!data) return null;
  const about = [ctx.game ? `They are playing ${ctx.game}${ctx.place ? `, at ${ctx.place}` : ''}.` : '', 'Spell names from the game the way the game does.'].filter(Boolean).join(' ');
  const call = ai.models.generateContent({
    model: VOICE_TEXT_MODEL,
    contents: [{ role: 'user', parts: [
      { inlineData: { mimeType, data } },
      { text: `This is a player's spoken question to a game helper. ${about}\nWrite out exactly what they said, in the language they spoke, with normal punctuation. Reply with only their words. If there is no speech or it can't be made out, reply with only: [none]` },
    ] }],
    config: { temperature: 0, maxOutputTokens: 300 },
  });
  try {
    const res: any = await Promise.race([call, new Promise((_, rej) => setTimeout(() => rej(new Error('voice text timed out')), timeoutMs))]);
    logUsage('voice-text', VOICE_TEXT_MODEL, res);
    const text = String(res?.text || '').trim().replace(/^["“]|["”]$/g, '').trim();
    if (!text || /^\[?none\]?$/i.test(text) || text.length > 1500) return null;
    return text;
  } catch (e: any) {
    console.log('[voice-text] skipped:', e?.message);
    return null;
  }
}
