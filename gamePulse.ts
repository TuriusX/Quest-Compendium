/**
 * Game pulse, the count behind it (owner, Dec 5 2026: "Go ahead with your plan": the website's live section on every
 * game page, "where players get stuck most", is built in January from a few weeks of this).
 *
 * Every answered question (and Talk reply) adds one to its game's month: how many, on which day, from which app, and at
 * which place (the area the player was confirmed in, else the one the answer was sure of). Free: one Firestore write, no
 * AI. Players are counted by a salted hash only (the same as corrections.ts), never names, ids or question text, so
 * the website can show a place only once enough different players asked there.
 *
 * gamePulse/{gameKey}__{YYYY-MM}: { key, game, month, updatedAt, n, talk, apps: {app: n}, days: {DD: n},
 *   players: [hash], places: { slug: { label, n, players: [hash] } } }
 * Off with GAME_PULSE=0. Test traffic isn't counted.
 */
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { playerHash } from './corrections';
import { isTestTraffic } from './testTraffic';
import { keyOfGame } from './answerGuideCheck';

export type PulseInput = { game: string; guideKey?: string | null; place?: string | null; uid: string; talk: boolean; app?: string; ua?: string; at?: number };
const slugOf = (v: string) => v.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/** The area of a place ("Narshe, Mines" counts as Narshe): the place players are in, at the level a guide page has. */
export function pulseArea(place?: string | null): { slug: string; label: string } | null {
  const label = String(place || '').split(/[,|>]/)[0].replace(/\s+/g, ' ').trim().slice(0, 80);
  const slug = slugOf(label);
  return slug.length >= 2 ? { slug, label } : null;
}

/** Which app asked: the Deck by its user agent, the desktop and the website's ask box by their header (as /stats does). */
export function pulseApp(app?: string, ua?: string): string {
  const a = String(app || '').toLowerCase().trim(), u = String(ua || '');
  if (/QuestCompendiumDeck/i.test(u)) return 'deck';
  if (a === 'desktop' || /Electron/i.test(u)) return 'desktop';
  return a === 'site' ? 'site' : 'web';
}

/** The document and the update for one question (null: not counted). */
export function pulseUpdate(o: PulseInput, env: Record<string, string | undefined> = process.env): { id: string; data: Record<string, unknown> } | null {
  if (env.GAME_PULSE === '0' || !o.game || !o.uid || isTestTraffic(o.uid, env)) return null;
  const key = o.guideKey || keyOfGame(o.game);
  if (!key) return null;
  const d = new Date(o.at ?? Date.now()).toISOString();
  const month = d.slice(0, 7), day = d.slice(8, 10);
  const who = playerHash(o.uid).slice(0, 12);
  const area = pulseArea(o.place);
  return {
    id: `${key}__${month}`,
    data: {
      key, game: o.game.slice(0, 120), month, updatedAt: Date.now(),
      n: FieldValue.increment(1),
      ...(o.talk ? { talk: FieldValue.increment(1) } : {}),
      apps: { [pulseApp(o.app, o.ua)]: FieldValue.increment(1) },
      days: { [day]: FieldValue.increment(1) },
      players: FieldValue.arrayUnion(who),
      ...(area ? { places: { [area.slug]: { label: area.label, n: FieldValue.increment(1), players: FieldValue.arrayUnion(who) } } } : {}),
    },
  };
}

/** Counts one question (in the background: never awaited by the answer, and a failure only logs). */
export function countForPulse(o: PulseInput, db?: FirebaseFirestore.Firestore): void {
  try {
    const u = pulseUpdate(o);
    if (!u) return;
    void (db || getFirestore()).collection('gamePulse').doc(u.id).set(u.data, { merge: true })
      .catch((e) => console.warn('[pulse] not counted:', String(e?.message || e).slice(0, 160)));
  } catch (e: any) {
    console.warn('[pulse] not counted:', String(e?.message || e).slice(0, 160));
  }
}
