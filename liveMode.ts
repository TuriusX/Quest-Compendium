/**
 * Live mode alpha, step 1: the voice core (owner, Dec 3 2026: "Let's begin alpha development of live mode", then
 * "continue with your plan"). The desktop app talks with Gemini Live directly: it streams the player's voice and one
 * screen frame a second, and plays Live's voice back. This server never relays the audio; it hands out a short-lived
 * key (an ephemeral token) with the whole setup locked inside it (model, instructions, voice, tools), so the app never
 * holds our real key or the prompt, and it keeps the daily spending cap.
 *
 *   GET  /api/live/status   whether Live is offered to this account, and today's spend against the cap
 *   POST /api/live/session  a locked key for one session (refused past the daily cap)
 *   POST /api/live/usage    the app's running cost for a session, from Live's own usage reports
 *
 * Alpha rules (agreed Dec 3): Windows desktop only, the owner's account only (ADMIN_EMAILS), 20 minutes a session,
 * $5 a day. All in Firestore config/liveMode, changeable without a deploy. Spend per day: liveSpend/{YYYY-MM-DD}.
 * Test results behind the choices (1 frame a second, gemini-4-live, short spoken replies): scratchpad/live-test and
 * the live-mode memory.
 */
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { Express, RequestHandler } from 'express';
import { Modality, type GoogleGenAI } from '@google/genai';

export type LiveConfig = { enabled: boolean; dailyUsd: number; sessionMinutes: number; model: string; fps: number; search: boolean };
export const LIVE_DEFAULTS: LiveConfig = { enabled: true, dailyUsd: 5, sessionMinutes: 20, model: 'gemini-4-live', fps: 1, search: true };

/** The voices Live can speak in (Google's speech voices, the same names as Talk's voice choice and the narrators'). */
const LIVE_VOICES = new Set([
  'Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus',
  'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar',
  'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat',
]);
// The app keeps voices in lower case ('charon'); Live wants the name ('Charon'). (Dec 3 2026: every pick fell back to Puck.)
const LIVE_VOICE_BY_KEY = new Map([...LIVE_VOICES].map((v) => [v.toLowerCase(), v]));
export const liveVoice = (name: unknown, fallback = 'Puck') => LIVE_VOICE_BY_KEY.get(String(name || '').trim().toLowerCase()) || fallback;

/**
 * The app's languages: the name Live is told to speak, and the speech language code. Named outright (Dec 3 2026 test:
 * told only "the language the player speaks", Live answered a typed English question in Tamil).
 */
export const LIVE_LANGUAGES: Record<string, { name: string; code: string }> = {
  en: { name: 'English', code: 'en-US' }, es: { name: 'Spanish', code: 'es-US' }, pt: { name: 'Brazilian Portuguese', code: 'pt-BR' },
  de: { name: 'German', code: 'de-DE' }, fr: { name: 'French', code: 'fr-FR' }, ru: { name: 'Russian', code: 'ru-RU' },
  ja: { name: 'Japanese', code: 'ja-JP' }, ko: { name: 'Korean', code: 'ko-KR' }, zh: { name: 'Simplified Chinese', code: 'cmn-CN' },
};
export const liveLanguage = (l: unknown) => LIVE_LANGUAGES[String(l || '').toLowerCase().slice(0, 2)] || LIVE_LANGUAGES.en;

export const liveDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

const num = (v: unknown, def: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : def;
};
export function parseLiveConfig(d: any): LiveConfig {
  d = d && typeof d === 'object' ? d : {};
  return {
    enabled: d.enabled !== false,
    dailyUsd: num(d.dailyUsd, LIVE_DEFAULTS.dailyUsd, 0, 100),
    sessionMinutes: num(d.sessionMinutes, LIVE_DEFAULTS.sessionMinutes, 1, 60),
    model: typeof d.model === 'string' && /^gemini-[\w.-]+$/.test(d.model) ? d.model : LIVE_DEFAULTS.model,
    fps: num(d.fps, LIVE_DEFAULTS.fps, 0.2, 2),
    search: d.search !== false,
  };
}

/**
 * What Live is told: watching this game with the player, talking like Talk does (short, spoken, exactly what was asked),
 * the screen used only when the question is about it. Live only speaks when spoken to (the test: never unprompted).
 */
export function liveInstructions(p: { game: string; place?: string; language?: string; narrator?: string | null; search: boolean }): string {
  const game = p.game || 'the game the player is playing';
  return [
    `You are Quest Compendium, a game helper the player talks to by voice while they play ${game}. You see their screen as a live video, about one frame a second; the latest frame is what they see right now.`,
    p.place ? `Where they were last (from the app, may be out of date or wrong: trust the screen when it shows somewhere else): ${p.place}.` : '',
    // Owner, Dec 3 2026: told he was in Altus Plateau, Live kept insisting while he stood at Gatefront Ruins in Limgrave.
    'The player always knows better than you where they are and what they are doing. When they tell you, or correct you, take it at once: a few words like "Got it, Gatefront Ruins" and answer from there. Never argue with them or repeat your earlier guess.',
    'How to talk:',
    '- Answer exactly what was asked, then stop: one to three short spoken sentences. No lists, no headings, nothing a voice would stumble on.',
    '- Nothing they didn\'t ask for: no alternatives, stats, tips or lore unless asked. One short warning only when skipping something would cost them for good.',
    '- When the question is about what\'s on screen ("this", "that", "here", who or what they\'re looking at, where to go), use the latest frame. Otherwise just answer; never describe the screen unless asked.',
    '- Never invent names, places, numbers or steps. If you aren\'t sure, say so in a few words.',
    p.search ? '- When you need a fact about the game you aren\'t sure of (where something is, how a quest works, what a chest holds), look it up with Google Search first, before you say anything; never start an answer and then stop to search. Never search for things you can see.' : '',
    '- Only speak when the player speaks to you.',
    `- Always speak ${liveLanguage(p.language).name}, the language of the player's app, whatever language the game's text or voices are in. Switch only if the player clearly speaks to you in another language.`,
    // Owner, Dec 3 2026: Immersive in Live was fun but at times more in character than helpful.
    p.narrator ? `Give your answers a light touch of this character from the game's world (still in ${liveLanguage(p.language).name}): ${p.narrator} Help comes first: the answer itself is plain, exact and as short as above; the character shows only in word choice and at most a short phrase, never instead of the answer or in place of a clear direction.` : '',
  ].filter(Boolean).join('\n');
}

type Deps = {
  requireAuth: RequestHandler;
  isAdmin: (user: any) => boolean;
  getGeminiClient: () => GoogleGenAI;
  /** The game's narrator line and Google voice (immersive), or null. */
  narrator?: (game: string) => Promise<{ line: string; voice: string } | null>;
};

let cfgCache: { at: number; value: LiveConfig } | null = null;
async function liveConfig(): Promise<LiveConfig> {
  if (cfgCache && Date.now() - cfgCache.at < 60_000) return cfgCache.value;
  let value = LIVE_DEFAULTS;
  try {
    value = parseLiveConfig((await getFirestore().collection('config').doc('liveMode').get()).data());
  } catch {}
  cfgCache = { at: Date.now(), value };
  return value;
}
async function spentToday(): Promise<number> {
  try {
    return Number((await getFirestore().collection('liveSpend').doc(liveDay()).get()).data()?.usd) || 0;
  } catch {
    return 0;
  }
}

/** Sessions handed out, so usage reports only count for real ones (and each is only counted up to its cap). */
const sessions = new Map<string, { uid: string; at: number; reported: number }>();

export function registerLiveMode(app: Express, deps: Deps) {
  const allowed = async (req: any) => deps.isAdmin(req.user) && (await liveConfig()).enabled;

  app.get('/api/live/status', deps.requireAuth, async (req, res) => {
    if (!(await allowed(req))) return res.json({ available: false });
    const cfg = await liveConfig();
    res.json({ available: true, spentToday: await spentToday(), dailyUsd: cfg.dailyUsd, sessionMinutes: cfg.sessionMinutes, fps: cfg.fps, model: cfg.model });
  });

  app.post('/api/live/session', deps.requireAuth, async (req: any, res) => {
    if (!(await allowed(req))) return res.status(403).json({ error: 'Live mode is not available on this account yet.' });
    const cfg = await liveConfig();
    const spent = await spentToday();
    if (spent >= cfg.dailyUsd) return res.status(429).json({ error: `Live mode has used today's $${cfg.dailyUsd} limit.`, capped: true, spentToday: spent, dailyUsd: cfg.dailyUsd });
    const body = req.body || {};
    const game = String(body.game || '').trim().slice(0, 120);
    const place = String(body.place || '').trim().slice(0, 200);
    const language = String(body.language || '').replace(/[^A-Za-z-]/g, '').slice(0, 12);
    const immersive = body.immersive === true;
    const n = immersive && game && deps.narrator ? await deps.narrator(game).catch(() => null) : null;
    const voiceName = n ? liveVoice(n.voice) : liveVoice(body.voice);
    const minutes = cfg.sessionMinutes;
    try {
      const now = Date.now();
      const token: any = await deps.getGeminiClient().authTokens.create({
        config: {
          uses: 1,
          // A little past the session's own limit (the app ends it at `minutes`); reconnecting with the session's
          // resumption handle within this time doesn't use the token up.
          expireTime: new Date(now + (minutes + 2) * 60_000).toISOString(),
          newSessionExpireTime: new Date(now + 2 * 60_000).toISOString(),
          liveConnectConstraints: {
            model: cfg.model,
            config: {
              responseModalities: [Modality.AUDIO],
              systemInstruction: liveInstructions({ game, place, language, narrator: n?.line || null, search: cfg.search }),
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } }, languageCode: liveLanguage(language).code },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              // What Live remembers is kept to the last few minutes, so each reply's cost stops growing (each turn is
              // billed on everything it holds).
              contextWindowCompression: { triggerTokens: '32000', slidingWindow: { targetTokens: '16000' } },
            },
          },
          // Only the settings above are locked (an empty list): the app adds its resumption handle when it carries the
          // conversation over a new connection (a key that locked everything ignored the handle, so the reconnect
          // counted as a second use and was refused), and the search tool (Google refuses to lock tools).
          lockAdditionalFields: [],
          httpOptions: { apiVersion: 'v1alpha' },
        },
      });
      const sessionId = `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      sessions.set(sessionId, { uid: String(req.user?.uid || ''), at: now, reported: 0 });
      for (const [k, v] of sessions) if (now - v.at > 6 * 3600_000) sessions.delete(k);
      console.log(`[live] session ${sessionId}: ${cfg.model}, ${game || 'no game'}${place ? ` at ${place}` : ''}, voice ${voiceName}${n ? ' (narrator)' : ''}, $${spent.toFixed(2)} of $${cfg.dailyUsd} spent today`);
      res.json({ token: token.name, sessionId, model: cfg.model, voice: voiceName, search: cfg.search, sessionMinutes: minutes, fps: cfg.fps, spentToday: spent, dailyUsd: cfg.dailyUsd });
    } catch (err: any) {
      console.warn('[live] could not make a session key:', err?.message);
      res.status(502).json({ error: 'Could not start Live mode.' });
    }
  });

  app.post('/api/live/usage', deps.requireAuth, async (req: any, res) => {
    if (!(await allowed(req))) return res.status(403).json({ error: 'Live mode is not available on this account.' });
    const body = req.body || {};
    const s = sessions.get(String(body.sessionId || ''));
    if (!s || s.uid !== String(req.user?.uid || '')) return res.status(404).json({ error: 'Unknown session.' });
    // The session's total so far (from Live's usage reports); only the new part is added to the day.
    const total = num(body.usd, 0, 0, 50);
    const add = Math.max(0, total - s.reported);
    s.reported = Math.max(s.reported, total);
    const seconds = num(body.seconds, 0, 0, 4 * 3600);
    if (add > 0 || body.done === true) {
      await getFirestore().collection('liveSpend').doc(liveDay()).set({
        usd: FieldValue.increment(add),
        ...(body.done === true ? { sessions: FieldValue.increment(1), seconds: FieldValue.increment(seconds), turns: FieldValue.increment(num(body.turns, 0, 0, 10000)) } : {}),
        updatedAt: Date.now(),
      }, { merge: true }).catch((e) => console.warn('[live] spend not saved:', e?.message));
    }
    if (body.done === true) {
      console.log(`[live] session ${body.sessionId} ended: $${total.toFixed(3)}, ${Math.round(seconds)} s, ${num(body.turns, 0, 0, 10000)} replies, ${num(body.searches, 0, 0, 10000)} searches, ${num(body.interrupts, 0, 0, 10000)} cut off${body.reason ? `, ${String(body.reason).slice(0, 40)}` : ''}`);
      sessions.delete(String(body.sessionId));
    }
    const cfg = await liveConfig();
    res.json({ spentToday: await spentToday(), dailyUsd: cfg.dailyUsd });
  });
}
