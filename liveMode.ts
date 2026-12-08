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
import { Modality, ThinkingLevel, type GoogleGenAI } from '@google/genai';
import { factsForQuestion, factsForPlace } from './answerFacts';
import { billedUsage, logUsage } from './usage';
import { GOOGLE_VOICES, parseNarrator, type Narrator } from './narrator';

/**
 * lookup (Dec 3 2026): Live looks game facts up through us (the look_up tool: our checked facts, then a quick Flash
 * answer with Google Search) instead of its own search, which it never used (owner's Elden Ring test that night: 25
 * replies, 0 searches; wrong pickups and shop items said from memory). lookupModel answers those lookups.
 */
export type LiveConfig = { enabled: boolean; dailyUsd: number; sessionMinutes: number; model: string; fps: number; search: boolean; lookup: boolean; lookupModel: string };
export const LIVE_DEFAULTS: LiveConfig = { enabled: true, dailyUsd: 5, sessionMinutes: 20, model: 'gemini-4-live', fps: 1, search: true, lookup: true, lookupModel: 'gemini-3.8-flash' };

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
    lookup: d.lookup !== false,
    lookupModel: typeof d.lookupModel === 'string' && /^gemini-[\w.-]+$/.test(d.lookupModel) ? d.lookupModel : LIVE_DEFAULTS.lookupModel,
  };
}

/** Live's own tools (the app answers them): look_up a game fact, and set_place when the player says where they are. */
export const LIVE_TOOLS = [
  {
    name: 'look_up',
    description: 'Look up a fact about the game the player is playing: what an item, pickup, character, enemy or boss is; what something drops, rewards or sells; what is at a place; how a quest, puzzle or mechanic works; where to find something. Returns checked facts and a short sourced answer.',
    parameters: { type: 'OBJECT', properties: { question: { type: 'STRING', description: 'The question, complete on its own, naming the place if it matters (e.g. "What is on the corpse by the archway in the Stranded Graveyard?").' } }, required: ['question'] },
  },
  {
    name: 'set_place',
    description: 'Record where the player is: call it when the player tells you where they are (or corrects you), or when an area name appears on screen as a title banner. Not for guesses from scenery.',
    parameters: { type: 'OBJECT', properties: { place: { type: 'STRING', description: 'The place name, as the player said it or as written on screen.' } }, required: ['place'] },
  },
];

/** The lookup's prompt (for a quick Flash answer with Google Search): short, exact, spoken. */
export function lookupPrompt(p: { game: string; place: string; question: string; facts: string }): string {
  return [
    `A player of ${p.game || 'a video game'}${p.place ? `, now at ${p.place}` : ''}, asks: ${p.question}`,
    p.facts ? `\n[CHECKED FACTS FROM THE QUEST COMPENDIUM DATABASE: reliable for what they say]\n${p.facts}` : '',
    '\nAnswer in one to three short sentences with the exact names (items, characters, places, numbers). Lead with what matters most for the question (a fight that is optional or meant to be lost, a missable item, the exact items a merchant sells). Use the checked facts when they cover the question; otherwise search, and answer only from what the sources say. If the sources disagree or don\'t say, say that in a few words. No lists, no preamble.',
  ].filter(Boolean).join('\n');
}

/**
 * What Live is told: watching this game with the player, talking like Talk does (short, spoken, exactly what was asked),
 * the screen used only when the question is about it. Live only speaks when spoken to (the test: never unprompted).
 */
export function liveInstructions(p: { game: string; place?: string; language?: string; narrator?: string | null; persona?: string; search: boolean; lookup?: boolean; earlier?: string }): string {
  const game = p.game || 'the game the player is playing';
  return [
    `You are Quest Compendium, a game helper the player talks to by voice while they play ${game}. You see their screen as a live video, about one frame a second; the latest frame is what they see right now.`,
    // (Only a place the player confirmed is sent, Dec 3 2026: an unsure check called the opening chapel the Academy of Raya Lucaria.)
    p.place ? `Where the player said they were last (may be out of date: trust the screen when it clearly shows somewhere else): ${p.place}.` : '',
    // Owner, Dec 3 2026: told he was in Altus Plateau, Live kept insisting while he stood at Gatefront Ruins in Limgrave.
    'The player always knows better than you where they are and what they are doing. When they tell you, or correct you, take it at once: a few words like "Got it, Gatefront Ruins" and answer from there. Never argue with them or repeat your earlier guess.',
    p.lookup ? '- When the player says where they are or corrects you, or an area name appears on screen as a title banner, call set_place with it (say nothing about doing so). Never call it for a guess from the scenery.' : '',
    'How to talk:',
    // Owner, Dec 7 2026: Live didn't know where he was, and asked "where am I?" said it was waiting for more to go on.
    "- When a good answer depends on where the player is and you can't tell (they haven't said, and the latest frame doesn't clearly show it: no map, area banner or sign), ask them in a few words where they are (the area, a landmark nearby, or the quest they're on) instead of guessing or giving a general answer.",
    "- Asked where they are, answer from the latest frame when it shows it (a map, an area banner, a sign, a place you know by sight); if it doesn't, say you can't tell from here and ask for the area or a landmark nearby. Never just say you are waiting for more.",
    '- Answer exactly what was asked, then stop: one to three short spoken sentences. No lists, no headings, nothing a voice would stumble on.',
    '- Nothing they didn\'t ask for: no alternatives, stats, tips or lore unless asked. One short warning only when skipping something would cost them for good.',
    '- When the question is about what\'s on screen ("this", "that", "here", who or what they\'re looking at, where to go), use the latest frame. Otherwise just answer; never describe the screen unless asked.',
    '- Never invent names, places, numbers or steps. If you aren\'t sure, say so in a few words.',
    // Owner's Elden Ring test, Dec 3 2026: 25 replies, no search; three pickups named wrong, a cookbook the merchant
    // doesn't sell, a boss fight's point missed. Facts come from look_up now, and what's written on screen wins.
    p.lookup
      ? '- Game facts come from look_up, never from memory: call it before you name or explain an item, pickup, character, enemy or boss, what something drops, rewards or sells, what is at a place, or how a quest or fight goes. Before it returns say nothing but "Let me check" (and only when you really call it): never give an answer or a guess first. Then answer once, from what it returns: keep its exact names (items, places, characters) and the point that matters most for what was asked (that a fight is optional or meant to be lost, what exactly a merchant sells), in one to three short sentences. Never swap its specifics for general advice, and never say the same answer twice.'
      : p.search ? '- When you need a fact about the game you aren\'t sure of (where something is, how a quest works, what a chest holds), look it up with Google Search first, before you say anything; never start an answer and then stop to search. Never search for things you can see.' : '',
    '- What is written on screen is the answer for what it names: read an item pop-up, a menu, a shop list or a name label exactly, and only suggest what is actually listed there.',
    '- Loot lying on the ground or on a body (a glow, a sparkle) can\'t be identified from the screen until it is picked up: never guess its name from how it looks. Look up what is known to be at that spot, or say it shows when they pick it up.',
    // Owner's Elden Ring test, Dec 3 2026 (second video): the Astrologer's Staff called a Clayman's Harpoon "based on your
    // equipment menu" (no menu was open), then a twinblade.
    "- The player's own weapon, shield, armour or spells can't be told apart from how they look at this size: unless a menu or text on screen names them, or the player told you, say you can't be sure from here and ask them to open the equipment menu. Never say you saw something (a menu, a name) that isn't on screen.",
    "- Your voice, the game's narrator (immersive) and open mic are chosen by the player in the Live panel; if they ask you to change them, tell them where, in a few words.",
    '- Only speak when the player speaks to you.',
    `- Always speak ${liveLanguage(p.language).name}, the language of the player's app, whatever language the game's text or voices are in. Switch only if the player clearly speaks to you in another language.`,
    // Owner, Dec 3 2026: switching to the narrator started a new session that had forgotten his correction.
    p.earlier ? `Earlier in this play session you were talking with the player (the same conversation, carried over; what they told or corrected there still holds):\n${p.earlier}` : '',
    // Owner, Dec 3 2026: Immersive in Live was fun but at times more in character than helpful.
    // A face in the orb (Dec 7 2026, owner-only test): the player sees and hears this character, so it speaks as them.
    p.persona ? `The player sees you as a face on their screen: ${p.persona} Speak as this character, lightly (still in ${liveLanguage(p.language).name}): help comes first, the answer itself plain, exact and short; the character shows in word choice and manner, never instead of the answer. Never claim to be a real person.` : '',
    !p.persona && p.narrator ? `Give your answers a light touch of this character from the game's world (still in ${liveLanguage(p.language).name}): ${p.narrator} Help comes first: the answer itself is plain, exact and as short as above; the character shows only in word choice and at most a short phrase, never instead of the answer or in place of a clear direction.` : '',
  ].filter(Boolean).join('\n');
}

/** Who suggests a face's voice and character (it looks at the picture; about a cent, once a face). */
const FACE_PROFILE_MODEL = 'gemini-4-hydrogen';
const clip = (v: unknown, n: number) => String(v ?? '').replace(/[\r\n#"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
/** What Live is told about the face it speaks as (it has no director's notes: Dec 3 2026, see narratorLiveLine). */
export function facePersona(p: any): string {
  if (!p) return '';
  if (!p.who) return clip(p.persona, 500);
  return `${p.who}.${p.delivery ? ` How you talk: ${p.delivery}.` : ''}${p.accent ? ` Your accent: ${p.accent}.` : ''}${p.voiceDesc ? ` Your voice: ${p.voiceDesc}.` : ''}`.replace(/\.\./g, '.');
}
const faceCache = new Map<string, { at: number; value: Narrator | null }>();
/**
 * A face's voice and character as a narrator (narrator.ts: narratorNotes for our speech, the Google voice), for Quick
 * replies spoken by a face (Dec 7 2026). Null for an unknown face or one without a character yet.
 */
export async function faceProfileFor(id: unknown): Promise<Narrator | null> {
  const key = String(id || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
  if (!key) return null;
  const hit = faceCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  let value: Narrator | null = null;
  try {
    const p: any = (await getFirestore().collection('liveAvatars').doc(key).get()).data();
    if (p?.voice && LIVE_VOICES.has(p.voice)) {
      value = { who: clip(p.who || p.persona || 'a friendly game companion', 200), accent: clip(p.accent, 120), voice: clip(p.voiceDesc, 120), delivery: clip(p.delivery, 240), gender: p.gender === 'f' ? 'f' : 'm', google: p.voice };
    }
  } catch { /* none */ }
  faceCache.set(key, { at: Date.now(), value });
  return value;
}

type Deps = {
  requireAuth: RequestHandler;
  isAdmin: (user: any) => boolean;
  getGeminiClient: () => GoogleGenAI;
  /** The game's narrator line and Google voice (immersive), or null. */
  narrator?: (game: string) => Promise<{ line: string; voice: string } | null>;
  /** The game's key in gameRecords (its guide's key, else the base name's). */
  factsKey?: (game: string) => Promise<string>;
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
const sessions = new Map<string, { uid: string; at: number; reported: number; game: string; lookups: number }>();
/** At most this many lookups a session (each can search: about 1.5 cents). */
const LOOKUPS_PER_SESSION = 60;

export function registerLiveMode(app: Express, deps: Deps) {
  const allowed = async (req: any) => deps.isAdmin(req.user) && (await liveConfig()).enabled;

  app.get('/api/live/status', deps.requireAuth, async (req, res) => {
    if (!(await allowed(req))) return res.json({ available: false });
    const cfg = await liveConfig();
    res.json({ available: true, spentToday: await spentToday(), dailyUsd: cfg.dailyUsd, sessionMinutes: cfg.sessionMinutes, fps: cfg.fps, model: cfg.model });
  });

  // A face for Live (owner, Dec 7 2026: "the orb can expand and the person's face comes up in it and you can talk to
  // it"; then "Yes, let's test it ... live mode is a very experimental feature right now that only I should have
  // access to"): Anam's real-time avatar, lip-synced to Live's own voice (audio passthrough: Anam's own model and voice
  // are never used). Owner only, like the rest of Live. Anam's free plan: 30 min a month, 3 min a session, no overage.
  const anamKey = () => String(process.env.ANAM_API_KEY || '').trim();
  const voiceList = () => GOOGLE_VOICES.filter((v) => LIVE_VOICES.has(v.name)).map((v) => ({ name: v.name, gender: v.gender, sound: v.sound }));
  app.get('/api/live/avatars', deps.requireAuth, async (req: any, res) => {
    if (!(await allowed(req))) return res.status(403).json({ error: 'Live mode is not available on this account.' });
    if (!anamKey()) return res.status(503).json({ error: 'No avatar key on the server.' });
    try {
      const r = await fetch('https://api.anam.ai/v1/avatars?perPage=100', { headers: { Authorization: `Bearer ${anamKey()}` } });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) return res.status(502).json({ error: `Anam said ${r.status}` });
      const list = (Array.isArray(j.data) ? j.data : Array.isArray(j) ? j : []).map((a: any) => ({
        id: String(a.id || ''), name: String(a.displayName || ''), variant: String(a.variantName || ''),
        image: String(a.imageUrl || a.thumbnailUrl || ''), stock: a.createdByOrganizationId == null,
      })).filter((a: any) => a.id);
      // The owner's own faces first (made in Anam's Lab, e.g. from a photo), then Anam's stock ones.
      list.sort((a: any, b: any) => Number(a.stock) - Number(b.stock));
      res.json({ avatars: list });
    } catch (e: any) {
      res.status(502).json({ error: String(e?.message || e).slice(0, 200) });
    }
  });
  // Each face's voice and character (owner, Dec 7 2026: "He has a woman's voice. If we are to implement this feature we
  // need to have avatar specific voices and persona's"; then, of the first pick: "the AI picked an American black man's
  // voice for a young chivalrous knight instead of a British man"). Kept in liveAvatars/{id} the way a game's narrator is
  // (narrator.ts): who they are, their accent, their voice for a voice actor, their delivery, and the Google voice picked
  // for depth, age and timbre only. The accent comes from the directions (our speech reads them as director's notes;
  // Live is told), never from the voice's name. The first time, the question model looks at the face; the owner can
  // change any of it, or describe the character in his own words and have it suggested again.
  const profileOut = (p: any) => ({
    voice: String(p.voice || ''), who: String(p.who || ''), accent: String(p.accent || ''), voiceDesc: String(p.voiceDesc || ''),
    delivery: String(p.delivery || ''), describe: String(p.describe || ''), persona: facePersona(p), by: String(p.by || 'ai'), voices: voiceList(),
  });
  const suggestProfile = async (id: string, describe: string) => {
    const a: any = anamKey() ? await fetch(`https://api.anam.ai/v1/avatars/${id}`, { headers: { Authorization: `Bearer ${anamKey()}` } }).then((r) => r.json()).catch(() => ({})) : {};
    const imgUrl = String(a.imageUrl || a.portraitImageUrl || '');
    const parts: any[] = [];
    if (imgUrl) {
      const img = await fetch(imgUrl).catch(() => null);
      if (img && img.ok) parts.push({ inlineData: { mimeType: img.headers.get('content-type') || 'image/jpeg', data: Buffer.from(await img.arrayBuffer()).toString('base64') } });
    }
    if (!parts.length && !describe) throw new Error('No picture of this face to go on: describe the character instead.');
    const list = GOOGLE_VOICES.map((v) => `${v.name} (${v.gender === 'm' ? 'man' : 'woman'}: ${v.sound})`).join('; ');
    parts.push({ text: `${parts.length ? 'This picture is' : 'This is'} the face of a character who will be the face and voice of a helper in video games: a companion on the player's screen who answers their questions about the game they're playing.${a.displayName ? ` Its name in the avatar library: "${String(a.displayName).slice(0, 80)}".` : ''}${describe ? ` The owner describes them: "${describe}". Follow that over anything you would guess from the picture.` : ''}
First decide who they are from how they look: apparent age, man or woman, what they wear, and the kind of world they belong to (its era and place, e.g. a European-style medieval fantasy, a sci-fi crew, a modern city).
Then how they would sound as a character voiced in a game, so a player thinks "of course they sound like that": the accent a game would give this kind of character (a knight or noble from a European-style medieval fantasy is voiced with a British accent in most games; follow who they are, never a plain American voice by default), their voice for a voice actor (age, man or woman, timbre), and their delivery as a friendly helper (tone, pace and attitude).
Then pick the voice from this list whose real sound (depth, age, timbre) is closest to theirs: a young man gets a young-sounding man's voice, not a deep middle-aged one. The accent comes from the directions, not from the voice, so pick only for depth, age and timbre: ${list}
Never name or describe a real person; make them a character.
JSON only: {"who": "one short phrase, e.g. a young knight sworn to protect travellers", "accent": "", "voice": "age, man or woman, timbre", "delivery": "tone, pace and attitude in one sentence", "gender": "m" or "f", "google": the one voice's name from the list (same gender)}` });
    const out: any = await deps.getGeminiClient().models.generateContent({
      model: FACE_PROFILE_MODEL,
      contents: [{ role: 'user', parts }],
      config: { responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }, maxOutputTokens: 4000, temperature: 0.4 },
    });
    logUsage('live-avatar-profile', FACE_PROFILE_MODEL, out);
    const n = parseNarrator(String(out?.text || ''));
    if (!n) throw new Error('Could not suggest a voice for this face.');
    const p = { name: String(a.displayName || '').slice(0, 80), who: n.who, accent: n.accent, voiceDesc: n.voice, delivery: n.delivery, gender: n.gender, voice: n.google, describe, by: 'ai', v: 2 };
    await getFirestore().collection('liveAvatars').doc(id).set({ ...p, at: FieldValue.serverTimestamp() });
    faceCache.delete(id);
    console.log(`[live] face profile ${id}: ${p.voice}, ${p.who} / ${p.accent}`);
    return p;
  };
  const faceId = (v: unknown) => String(v || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
  app.get('/api/live/avatar-profile', deps.requireAuth, async (req: any, res) => {
    if (!(await allowed(req))) return res.status(403).json({ error: 'Live mode is not available on this account.' });
    const id = faceId(req.query?.id);
    if (!id) return res.status(400).json({ error: 'No face.' });
    try {
      const have = (await getFirestore().collection('liveAvatars').doc(id).get()).data();
      // (A first-version profile, a voice and a persona only, is suggested again with an accent: Dec 7 2026.)
      if (have && have.voice && (have.v === 2 || have.by === 'owner')) return res.json(profileOut(have));
      res.json(profileOut(await suggestProfile(id, '')));
    } catch (e: any) {
      console.warn('[live] face profile failed:', e?.message || e);
      res.status(502).json({ error: String(e?.message || e).slice(0, 200) });
    }
  });
  // Suggested again, from the owner's own words when he gives them ("a young chivalrous English knight").
  app.post('/api/live/avatar-profile/suggest', deps.requireAuth, async (req: any, res) => {
    if (!(await allowed(req))) return res.status(403).json({ error: 'Live mode is not available on this account.' });
    const id = faceId(req.body?.id);
    if (!id) return res.status(400).json({ error: 'No face.' });
    try {
      res.json(profileOut(await suggestProfile(id, clip(req.body?.describe, 300))));
    } catch (e: any) {
      res.status(502).json({ error: String(e?.message || e).slice(0, 200) });
    }
  });
  app.post('/api/live/avatar-profile', deps.requireAuth, async (req: any, res) => {
    if (!(await allowed(req))) return res.status(403).json({ error: 'Live mode is not available on this account.' });
    const id = faceId(req.body?.id);
    if (!id) return res.status(400).json({ error: 'No face.' });
    const voice = liveVoice(req.body?.voice, '');
    if (!voice) return res.status(400).json({ error: 'Unknown voice.' });
    const p = { voice, who: clip(req.body?.who, 120), accent: clip(req.body?.accent, 120), voiceDesc: clip(req.body?.voiceDesc, 120), delivery: clip(req.body?.delivery, 240), by: 'owner', v: 2 };
    await getFirestore().collection('liveAvatars').doc(id).set({ ...p, at: FieldValue.serverTimestamp() }, { merge: true });
    faceCache.delete(id);
    res.json(profileOut({ ...(await getFirestore().collection('liveAvatars').doc(id).get()).data(), ...p }));
  });
  app.post('/api/live/avatar', deps.requireAuth, async (req: any, res) => {
    // Faces are tabled (owner, Dec 8 2026: "Using the faces is too expensive so let's table it altogether"): no Anam
    // session is opened (each open minute is billed) unless FACES=1 is set on the server.
    if (process.env.FACES !== '1') return res.status(410).json({ error: 'Faces are off for now.' });
    if (!(await allowed(req))) return res.status(403).json({ error: 'Live mode is not available on this account.' });
    if (!anamKey()) return res.status(503).json({ error: 'No avatar key on the server.' });
    const avatarId = String(req.body?.avatarId || process.env.ANAM_AVATAR_ID || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
    if (!avatarId) return res.status(400).json({ error: 'No avatar picked.' });
    try {
      const r = await fetch('https://api.anam.ai/v1/auth/session-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${anamKey()}` },
        body: JSON.stringify({
          personaConfig: { avatarId, enableAudioPassthrough: true, maxSessionLengthSeconds: 180 },
          // One session per token (the SDK's retries would otherwise start more), gone in 5 minutes.
          maxSessions: 1, expiresInSeconds: 300,
        }),
      });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok || !j.sessionToken) {
        console.warn(`[live] avatar token refused: ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
        return res.status(502).json({ error: `Anam said ${r.status}`, detail: String(j?.message || j?.error || '').slice(0, 200) });
      }
      console.log(`[live] avatar session token (avatar ${avatarId})`);
      res.json({ sessionToken: j.sessionToken });
    } catch (e: any) {
      res.status(502).json({ error: String(e?.message || e).slice(0, 200) });
    }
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
    // A face's persona (Dec 7 2026): the character the player sees in the orb; its voice comes as `voice`.
    const persona = String(body.persona || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    const earlier = String(body.earlier || '').slice(-2400);
    // Only an app that answers Live's tool calls (0.9.40 and later says so): an older one keeps Live's own search.
    const lookup = cfg.lookup && body.tools === true;
    const n = immersive && !persona && game && deps.narrator ? await deps.narrator(game).catch(() => null) : null;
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
              systemInstruction: liveInstructions({ game, place, language, narrator: n?.line || null, persona, search: cfg.search, lookup, earlier }),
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
      sessions.set(sessionId, { uid: String(req.user?.uid || ''), at: now, reported: 0, game, lookups: 0 });
      for (const [k, v] of sessions) if (now - v.at > 6 * 3600_000) sessions.delete(k);
      console.log(`[live] session ${sessionId}: ${cfg.model}, ${game || 'no game'}${place ? ` at ${place}` : ''}, voice ${voiceName}${n ? ' (narrator)' : ''}${lookup ? ', look_up' : ''}, $${spent.toFixed(2)} of $${cfg.dailyUsd} spent today`);
      // With look_up, Live's own Google Search is left off: it never used it, and one way to look things up is clearer.
      res.json({ token: token.name, sessionId, model: cfg.model, voice: voiceName, search: cfg.search && !lookup, lookup, tools: lookup ? LIVE_TOOLS : [], sessionMinutes: minutes, fps: cfg.fps, spentToday: spent, dailyUsd: cfg.dailyUsd });
    } catch (err: any) {
      console.warn('[live] could not make a session key:', err?.message);
      res.status(502).json({ error: 'Could not start Live mode.' });
    }
  });

  /**
   * Live's look_up (the app passes Live's question on): the checked facts the question names and those placed where the
   * player is, then a quick answer from the lookup model with Google Search. Its cost comes back for the session's
   * total (the app adds it, so it counts toward the day's cap like the rest of the session).
   */
  app.post('/api/live/lookup', deps.requireAuth, async (req: any, res) => {
    if (!(await allowed(req))) return res.status(403).json({ error: 'Live mode is not available on this account.' });
    const body = req.body || {};
    const s = sessions.get(String(body.sessionId || ''));
    if (!s || s.uid !== String(req.user?.uid || '')) return res.status(404).json({ error: 'Unknown session.' });
    const question = String(body.question || '').replace(/\s+/g, ' ').trim().slice(0, 400);
    const place = String(body.place || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!question) return res.status(400).json({ error: 'No question.' });
    if (s.lookups >= LOOKUPS_PER_SESSION) return res.json({ text: 'No more lookups this session: answer from what you know, and say if you are not sure.', usd: 0 });
    s.lookups++;
    const cfg = await liveConfig();
    const t0 = Date.now();
    let facts = '';
    let factCount = 0;
    try {
      const key = deps.factsKey && s.game ? await deps.factsKey(s.game) : '';
      if (key) {
        const [named, here] = await Promise.all([
          factsForQuestion(key, question, '', 8).catch(() => ({ text: '', count: 0 })),
          place ? factsForPlace(key, place, 20).catch(() => ({ text: '', count: 0 })) : Promise.resolve({ text: '', count: 0 }),
        ]);
        // (factsForQuestion's block carries its own heading and rules for the main answers: only its lines are used.)
        const namedLines = named.text.split('\n').filter((l) => l.startsWith('- '));
        facts = [namedLines.join('\n'), here.text].filter(Boolean).join('\n');
        factCount = named.count + here.count;
      }
    } catch { /* the answer goes on without facts */ }
    try {
      const r: any = await Promise.race([
        deps.getGeminiClient().models.generateContent({
          model: cfg.lookupModel,
          contents: [{ role: 'user', parts: [{ text: lookupPrompt({ game: s.game, place, question, facts }) }] }],
          config: { tools: [{ googleSearch: {} }], thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }, maxOutputTokens: 1200, temperature: 0.2 },
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('lookup timed out')), 12_000)),
      ]);
      logUsage('live-lookup', cfg.lookupModel, r);
      const b = billedUsage(cfg.lookupModel, r);
      const usd = b.tokenDollars + b.searchDollars;
      const text = String(r?.text || '').replace(/\s+/g, ' ').trim().slice(0, 1200) || 'Nothing found.';
      console.log(`[live] lookup ${body.sessionId}: "${question.slice(0, 90)}"${place ? ` at ${place.slice(0, 40)}` : ''}: ${factCount} facts, ${b.searches} searches, ${((Date.now() - t0) / 1000).toFixed(1)} s, $${usd.toFixed(4)}: ${text.slice(0, 220)}`);
      res.json({ text, usd, facts: factCount, searches: b.searches });
    } catch (err: any) {
      console.warn(`[live] lookup failed (${((Date.now() - t0) / 1000).toFixed(1)} s):`, err?.message);
      res.json({ text: facts ? `Only these checked facts are known:\n${facts}` : 'The lookup failed: say you are not sure rather than guess.', usd: 0, facts: factCount, searches: 0 });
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
        ...(body.done === true ? { sessions: FieldValue.increment(1), seconds: FieldValue.increment(seconds), turns: FieldValue.increment(num(body.turns, 0, 0, 10000)), lookups: FieldValue.increment(num(body.lookups, 0, 0, 10000)), lookupReplies: FieldValue.increment(num(body.lookupReplies, 0, 0, 10000)) } : {}),
        updatedAt: Date.now(),
      }, { merge: true }).catch((e) => console.warn('[live] spend not saved:', e?.message));
    }
    if (body.done === true) {
      console.log(`[live] session ${body.sessionId} ended: $${total.toFixed(3)}, ${Math.round(seconds)} s, ${num(body.turns, 0, 0, 10000)} replies, ${num(body.lookups, 0, 0, 10000)} lookups (${num(body.lookupReplies, 0, 0, 10000)} replies used one), ${num(body.places, 0, 0, 10000)} places set, ${num(body.searches, 0, 0, 10000)} own searches, ${num(body.interrupts, 0, 0, 10000)} cut off${body.reason ? `, ${String(body.reason).slice(0, 40)}` : ''}`);
      sessions.delete(String(body.sessionId));
    }
    const cfg = await liveConfig();
    res.json({ spentToday: await spentToday(), dailyUsd: cfg.dailyUsd });
  });
}
