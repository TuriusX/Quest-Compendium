/**
 * One narrator per game for immersive mode (owner, Nov 20 2026, idea #8: "voices would also change depending on the
 * game being played like the text answers do"). Made once per game by a small text call and kept, so the answers speak
 * as this character and the read-aloud voice sounds like them: who they are, their accent, voice and delivery, and the
 * Google voice that fits (owner preferred Google's voices on Nov 20 2026, after hearing Google's and OpenAI's).
 */

/**
 * Google's speech voices (all 30): man or woman, the word Google gives each (style), and how each really sounds
 * (owner, Dec 3 2026: "the AI should do a better job choosing"; Google's words say nothing about depth, so "deep"
 * kept landing on Charon). hz: the median speaking pitch measured from a plain sample of each (scratchpad/voices-all,
 * gemini-3.8-flash-lite-tts); sound: depth from that, then age and timbre as Gemini heard the sample. Deepest first.
 */
export const GOOGLE_VOICES: { name: string; gender: 'm' | 'f'; style: string; hz: number; sound: string }[] = [
  { name: 'Algenib', gender: 'm', style: 'gravelly', hz: 106, sound: 'the deepest man; young-sounding, smooth, low-key' },
  { name: 'Umbriel', gender: 'm', style: 'easy-going', hz: 112, sound: 'very deep; middle-aged, resonant' },
  { name: 'Algieba', gender: 'm', style: 'smooth', hz: 121, sound: 'deep; middle-aged, resonant' },
  { name: 'Sadachbia', gender: 'm', style: 'lively', hz: 124, sound: 'deep; mid-30s, clear' },
  { name: 'Charon', gender: 'm', style: 'informative', hz: 126, sound: 'deep; middle-aged, resonant, plain American delivery' },
  { name: 'Puck', gender: 'm', style: 'upbeat', hz: 130, sound: 'low-mid; young, light and soft' },
  { name: 'Alnilam', gender: 'm', style: 'firm', hz: 131, sound: 'low; middle-aged baritone, smooth' },
  { name: 'Sadaltager', gender: 'm', style: 'knowledgeable', hz: 135, sound: 'low-mid; adult, smooth, resonant' },
  { name: 'Achird', gender: 'm', style: 'friendly', hz: 140, sound: 'medium; young adult, smooth' },
  { name: 'Iapetus', gender: 'm', style: 'clear', hz: 142, sound: 'medium-low; middle-aged, warm and smooth, carries a refined accent well' },
  { name: 'Zubenelgenubi', gender: 'm', style: 'casual', hz: 145, sound: 'medium; 30s, warm' },
  { name: 'Schedar', gender: 'm', style: 'even', hz: 153, sound: 'medium; middle-aged, resonant, steady' },
  { name: 'Rasalgethi', gender: 'm', style: 'informative', hz: 154, sound: 'medium; 30s, warm, clear' },
  { name: 'Enceladus', gender: 'm', style: 'breathy', hz: 160, sound: 'medium-high; middle-aged, warm, breathy' },
  { name: 'Fenrir', gender: 'm', style: 'excitable', hz: 166, sound: 'higher; 20s, textured, energetic' },
  { name: 'Orus', gender: 'm', style: 'firm', hz: 171, sound: 'the highest man; young adult, smooth' },
  { name: 'Pulcherrima', gender: 'f', style: 'forward', hz: 151, sound: 'the lowest woman; breathy, can sound like a young man' },
  { name: 'Erinome', gender: 'f', style: 'clear', hz: 173, sound: 'low; adult, crisp' },
  { name: 'Aoede', gender: 'f', style: 'breezy', hz: 182, sound: 'low-mid; young, dry' },
  { name: 'Gacrux', gender: 'f', style: 'mature', hz: 187, sound: 'medium; mature adult, crisp' },
  { name: 'Kore', gender: 'f', style: 'firm', hz: 191, sound: 'medium; young, crisp, firm' },
  { name: 'Vindemiatrix', gender: 'f', style: 'gentle', hz: 197, sound: 'medium; mature, warm, gentle' },
  { name: 'Leda', gender: 'f', style: 'youthful', hz: 198, sound: 'medium; young, clear' },
  { name: 'Achernar', gender: 'f', style: 'soft', hz: 200, sound: 'medium; young adult, soft' },
  { name: 'Sulafat', gender: 'f', style: 'warm', hz: 202, sound: 'medium; young, warm' },
  { name: 'Zephyr', gender: 'f', style: 'bright', hz: 206, sound: 'medium-high; young, bright' },
  { name: 'Autonoe', gender: 'f', style: 'bright', hz: 209, sound: 'medium-high; young, bright, smooth' },
  { name: 'Despina', gender: 'f', style: 'smooth', hz: 214, sound: 'high; young, crisp, smooth' },
  { name: 'Callirrhoe', gender: 'f', style: 'easy-going', hz: 221, sound: 'high; young, easy-going' },
  { name: 'Laomedeia', gender: 'f', style: 'upbeat', hz: 223, sound: 'the highest woman; young, upbeat' },
];

export type Narrator = { who: string; accent: string; voice: string; delivery: string; gender: 'm' | 'f'; google: string };

/** The narrator writer's request for a game (JSON reply). */
export function narratorRequest(game: string): string {
  const list = GOOGLE_VOICES.map((v) => `${v.name} (${v.gender === 'm' ? 'man' : 'woman'}: ${v.sound})`).join('; ');
  return `A narrator who lives in the world of the video game "${game}" talks the player through it: what to do, where, what to watch for. They are not one of the game's named main characters, but someone a fan would recognise as belonging there: their trade, where they're from, their era, and the game's own tone (its humour or grimness). First find out how the game itself sounds: who voices its characters and narrator, and the accents they use (look it up). Choose whoever fits this game best, man or woman, young or old, and give them a personality that matches the game's tone (a playful game gets a playful narrator; a grim one, a grim one). Avoid the stock "old, gravelly guide" unless this game truly calls for one. They must sound like part of the game's own cast: the accent and kind of voice its voice actors use (a game voiced mostly by British actors gets a British narrator; one voiced in American English, an American one), so a fan would hear them and think of the game. Then pick the voice whose real sound (depth, age, timbre) is closest to that character: a deep, grave character gets one of the deeper voices, a young lively one a younger, lighter one. The accent comes from the directions, not the voice, so pick for depth, age and timbre.
Describe them for a voice actor, as JSON only:
{"who": "one short phrase, e.g. a weary frontier stagecoach driver", "accent": "", "voice": "age, man or woman, timbre", "delivery": "tone, pace and attitude in one sentence", "gender": "m" or "f", "google": the one voice from this list that best fits them (same gender): ${list}}`;
}

/** The writer's reply as a Narrator, or null (a missing or unknown voice falls back to one of the right gender). */
export function parseNarrator(text: string): Narrator | null {
  try {
    // The JSON object in the reply (a writer that looked things up may say a word before or after it).
    const t = String(text || '');
    const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
    const clean = (v: unknown, n: number) => String(v ?? '').replace(/[\r\n#"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
    const gender: 'm' | 'f' = j.gender === 'f' ? 'f' : 'm';
    const who = clean(j.who, 90);
    if (!who) return null;
    const known = GOOGLE_VOICES.find((v) => v.name.toLowerCase() === String(j.google || '').toLowerCase() && v.gender === gender);
    return { who, accent: clean(j.accent, 120), voice: clean(j.voice, 120), delivery: clean(j.delivery, 240), gender, google: known ? known.name : gender === 'f' ? 'Kore' : 'Charon' };
  } catch {
    return null;
  }
}

/** A game's narrator key: its name, lower case, letters and digits joined by "-". */
export const narratorKey = (game: string) => String(game || '').toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 100);

type Store = { get: (key: string) => Promise<Narrator | null>; set: (key: string, n: Narrator) => Promise<void> };
type Write = (request: string) => Promise<string>;
const memo = new Map<string, Narrator>();
const making = new Map<string, Promise<Narrator | null>>();

/**
 * The game's narrator: from memory, else the shared store (Firestore narrators/{key}, the same for every player, so a
 * game always sounds like itself), else made now (one small call) and kept. Null for no game, or when making one fails
 * (immersive mode then falls back to the general storyteller).
 */
export async function narratorFor(game: string, store: Store, write: Write): Promise<Narrator | null> {
  const key = narratorKey(game);
  if (!key) return null;
  const hit = memo.get(key);
  if (hit) return hit;
  let p = making.get(key);
  if (!p) {
    p = (async () => {
      const kept = await store.get(key).catch(() => null);
      if (kept) return kept;
      const n = parseNarrator(await write(narratorRequest(game)));
      if (n) await store.set(key, n).catch(() => {});
      return n;
    })().finally(() => making.delete(key));
    making.set(key, p);
  }
  const n = await p;
  if (n) { memo.set(key, n); if (memo.size > 2000) memo.clear(); }
  return n;
}

/** The answers' narrator line (searchPolicy ROLEPLAY_PERSONA): the same character the voice is. */
export const narratorLine = (n: Narrator) => `${n.who}${n.delivery ? `. How you talk: ${n.delivery}` : ''}`;

/**
 * Live mode's narrator: the character plus how they sound, since Live speaks itself and has no director's notes (Dec 3
 * 2026: told only who and how they talk, Live spoke Elden Ring's Yorkshire merchant in its plain default voice).
 */
export const narratorLiveLine = (n: Narrator) =>
  `${narratorLine(n)}${n.accent ? `. Your accent: ${n.accent}` : ''}${n.voice ? `. Your voice: ${n.voice}` : ''}`;

/** Director's notes for Google's speech models: only the text after "#### TRANSCRIPT" is read (ttsAudio.ts). */
export function narratorNotes(n: Narrator): string {
  return `# AUDIO PROFILE: ${n.who}\n## DIRECTOR'S NOTES\n${n.accent ? `Accent: ${n.accent}\n` : ''}${n.voice ? `Voice: ${n.voice}\n` : ''}${n.delivery ? `Delivery: ${n.delivery}\n` : ''}Read only the transcript.\n#### TRANSCRIPT`;
}
