/**
 * What's worth pointing out: the bar an answer's on-screen markers (<qc-points>) and quest-log steps (<qc-steps>) must
 * clear. Players act on both, and a marker or step for something obvious is noise that buries what matters.
 *
 * The prompt asks for it (WORTH_POINTING_OUT); the server also drops the obvious misses the model still makes
 * (isTrivialMarker, isFillerStep), so a corpse in plain view with minor supplies and gold never becomes a marker.
 */

/** The bar, as the model is told it (shared by the markers' and the steps' instructions). */
export const WORTH_POINTING_OUT = `Only point out something the player could easily miss or that really matters:
  - hidden or easy to overlook (a switch in the shadows, a chest behind the waterfall),
  - missable (gone for good once they move on, a one-time event),
  - required for a quest, a puzzle or a choice,
  - notably valuable (rare or unique gear, a big reward).
  Never point out obvious things in plain view with trivial contents (for example a corpse right in front of the
  player holding minor supplies and gold), routine loot, or things the game already highlights for them.
  Fewer is better: 0 to 3 is normal, and 0 is fine when nothing is worth it. None of this applies to markers in a
  fight: there [COMBAT] asks for every enemy that matters plus the key positions (usually 5 to 8 markers).`;

const BODY_OR_CONTAINER = /\b(corpse|body|bodies|remains|dead|cadaver|skeleton|crate|barrel|sack|bag|pouch|pot|urn|chest|box|basket|loot)\b/i;
const LOW_VALUE = /\b(minor|some|a few|small amount|bit of|gold|coins?|supplies|random loot|junk|common|basic|mundane|trash|consumables?|camp supplies|miscellaneous|misc|odds and ends|trinkets?)\b/i;
const HIGH_VALUE = /\b(rare|very rare|unique|legendary|epic|key|quest|missable|hidden|secret|required|needed|important|valuable|best|powerful|story|letter|note|map|journal|diary)\b/i;
const MATTERS = new Set(['key', 'quest', 'secret', 'danger', 'enemy', 'character', 'action', 'place']);

/**
 * An obvious, low-value marker: a body or container whose contents are routine (minor supplies, some gold, random
 * loot), not missable, and nothing about it that matters. Kept conservative: anything rare, required, hidden or
 * otherwise important stays.
 */
export function isTrivialMarker(p: { label?: string; note?: string; detail?: string; category?: string; missable?: boolean }): boolean {
  if (p.missable) return false;
  if (p.category && MATTERS.has(p.category)) return false;
  const text = [p.label, p.note, p.detail].filter(Boolean).join(' ');
  if (!text || HIGH_VALUE.test(text)) return false;
  return BODY_OR_CONTAINER.test(text) && LOW_VALUE.test(text);
}

const FILLER = /^(explore|look around|search (the|this) area|check (the|your) surroundings|be careful|stay alert|keep exploring|have fun|loot everything|grab everything|take your time|look for loot|loot the area|search everything)\b/i;

/** A quest-log step that says nothing specific ("Explore the area", "Be careful"): left off the quest log. */
export function isFillerStep(text: string): boolean {
  const t = String(text || '').trim();
  return FILLER.test(t) && t.split(/\s+/).length <= 6;
}

/**
 * Precision: the exact action, input and spot. Players follow these to the letter, so "climb the cliff" (when the game
 * means Jump) or "go over there" leaves them stuck.
 */
export const PRECISE_ACTIONS = `Be exact about the action and the spot:
  - Name the game's own action and its input when it has one (Jump (Z), Shove, Throw, Dip, Sneak, a named spell or
    item), never a generic verb like "climb", "go" or "get past".
  - Place the spot by the landmarks the player can see ("the rock ledge right of the burning wreck"), not "over there".
  - If the screenshot shows the game refusing a move ("Can't reach destination", a greyed-out path), say what to do
    instead (usually Jump, or another route).`;

/** A vague verb at the start of a step or marker label, where the game's own action would be exact. */
const CLIMB_LIKE = /^(climb|clamber|scale|go up|get up|head up|make your way up)\b(\s+up\b)?/i;

/**
 * Sharpen a step or marker label the model wrote vaguely: when the answer itself says to jump, a leading "Climb…" (or
 * "Scale…", "Go up…") becomes "Jump up…". Returns the text unchanged otherwise, and whether it changed (the server logs it).
 */
export function sharpenAction(text: string, answerText: string): { text: string; changed: boolean } {
  const t = String(text || '');
  const body = String(answerText || '').replace(/[*_\x60]/g, '');
  // A jump on a later ledge (or an instruction to avoid jumping) must not
  // replace a genuine climb earlier in the route.
  if (!CLIMB_LIKE.test(t) || !/\bjump\b/i.test(body)
      || /\b(?:climb|clamber|scale)\s+(?:up |over |onto )?(?:the |a |this |that )?[\w-]+/i.test(body)
      || /\b(?:not|don['’]t|never|avoid|without|instead of|can['’]t|cannot|shouldn['’]t)\s+(?:\w+\s+){0,2}jump(?:ing)?\b/i.test(body)
      || /\b(?:ladder|rope|stairs|vines)\b/i.test(t)) return { text: t, changed: false };
  return { text: t.replace(CLIMB_LIKE, 'Jump up'), changed: true };
}

/**
 * Vague marker labels (markers v2, Nov 2026): "Loot this", "Open this", "Proceed here", "Click here" say nothing about
 * what the thing is, and the precision check removed several of them because it couldn't tell what to look for either.
 * A verb (or nothing) plus "this/here/it": the label needs a name. Moves the instructions ask for ("Jump up here",
 * "Shove this", "Throw at this") aren't listed: the marker sits on the exact spot, which is the point.
 */
const VAGUE_LABEL = /^(?:(?:loot|open|use|search|check|take|grab|pick up|collect|get|interact(?: with)?|click(?: on)?|tap|press|activate|examine|inspect|look at|read|go|proceed|head|move|walk|run|enter|exit|leave|talk to|speak to|this|here|there)(?:\s+(?:this|that|it|him|her|them|here|there|these|those|one|spot|item|thing|object|area|now))?|(?:this|that) (?:one|thing|spot|item|object))\s*[.!]*$/i;
const NAME_STOP = /\s+(?:on|at|by|near|next to|beside|behind|under|underneath|above|below|left of|right of|to the|of the \w+ (?:side|edge|corner)|along|against|inside|outside|from|with|that|which|where|,|;|\()\b.*$/i;
const KEEP_UNNAMED = new Set(['quest', 'key', 'danger', 'enemy']);

/** A short name for a marked thing from the marker's own words: the note's lead before a colon, else its "which one". */
function nameFrom(note: string, where: string): string {
  const clean = (s: string) =>
    s.replace(/^(?:the|a|an|this|that|your)\s+/i, '').replace(NAME_STOP, '').replace(/[.:;,!]+$/, '').replace(/\s+/g, ' ').trim();
  const ok = (s: string) => s.length >= 3 && s.split(' ').length <= 5 && !VAGUE_LABEL.test(s) && !/^(?:it|one|spot|thing|item|here|there)$/i.test(s);
  const lead = String(note || '').match(/^([^:]{3,40}):/);
  if (lead && ok(clean(lead[1]))) return clean(lead[1]);
  const w = clean(String(where || ''));
  return ok(w) ? w : '';
}

/**
 * A vague label made specific: "Open this" with where "the iron chest left of the door" becomes "Open: Iron chest".
 * Returns the label to use, the same label when it wasn't vague, or null when nothing says what it is (drop the
 * marker), unless it's a quest, key, danger or enemy (those keep their label: better a vague marker than none).
 */
export function fixVagueLabel(p: { label: string; note?: string; where?: string; category?: string }): { label: string; changed: boolean } | null {
  const label = String(p.label || '').trim();
  // "Search these" is the instructions' own label for a group (the note names what's in one of them).
  if (!VAGUE_LABEL.test(label) || /^search these$/i.test(label)) return { label, changed: false };
  const name = nameFrom(p.note || '', p.where || '');
  if (name) {
    const verb = label.replace(/\s+(?:this|that|it|him|her|them|here|there|these|those|one|spot|item|thing|object|area|now)\s*[.!]*$/i, '').replace(/[.!]+$/, '').trim();
    const bare = /^(?:this|here|there|that)$/i.test(verb) || /^(?:this|that) /i.test(verb);
    const named = name.charAt(0).toUpperCase() + name.slice(1);
    return { label: (bare ? named : `${verb.charAt(0).toUpperCase()}${verb.slice(1).toLowerCase()}: ${named}`).slice(0, 40), changed: true };
  }
  if (p.category && KEEP_UNNAMED.has(p.category)) return { label, changed: false };
  return null;
}

/**
 * Who or what a marker names. A specific name only when it's on screen or unmistakable: a marker named "Talk to
 * Nettie" on a druid who was really Loic (no name on screen, just an assumption) sends the player to the wrong person.
 */
export const IDENTITY_RULES = `- Names on markers: name a specific character only if their name is visible on screen right now (a name label, a hover
  or target bar, a dialogue box) or they're unmistakable (a party companion, or a unique character whose look can't be
  confused with anyone else). The same for a named place or object: use its name only if it's on screen or
  unmistakable; otherwise describe it ("Stone archway", "Robed druid").
- Every marker on a character, and every marker whose label uses a specific name, adds "id": "label" (the name is on
  screen), "unique" (unmistakable) or "guess" (anything else), and "generic": a short description with no name in it
  ("Robed druid", "Arched doorway with banners").
- If the answer is about a character you can't verify on screen, don't mark a guess: mark the place or the way to them
  ("Enclave Library entrance: up the stairs north"), say in the answer where to find them ("Nettie is inside the
  library"), and, if it helps, suggest hovering over a character to check who they are.`;

/** The same rule for the answer's text (with or without markers). */
export const ANSWER_IDENTITY = `- People on screen: don't call someone on screen by a specific name unless the name is visible (a label, a hover or
  target bar, a dialogue box) or they're unmistakable (a party companion, a unique character). When the answer is about
  a character you can't verify, say where to find them ("Nettie is inside the library") and suggest hovering over a
  character to check who they are. Named places and objects the same: the name only if it's on screen or unmistakable.`;

const NAME_VERB = /^(talk|speak)\s+(to|with)\s+|^(ask|find|meet|follow|see)\s+/i;
const clip = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/**
 * A marker's label, note and detail after checking how its subject was identified ("label" | "unique" | "guess"). A
 * guess never shows a name: the marker takes its nameless description ("Robed druid"), and its note and detail go if
 * they repeat the name; with no description it's dropped (null). A character marker that doesn't say how it was
 * identified counts as a guess.
 */
export function checkIdentity(p: { label: string; note?: string; detail?: string; category?: string; id?: unknown; generic?: unknown }): { label: string; note?: string; detail?: string } | null {
  const how = String(p.id ?? '').trim().toLowerCase();
  const character = p.category === 'character' || NAME_VERB.test(p.label);
  const guess = how === 'guess' || (character && how !== 'label' && how !== 'unique');
  if (!guess) return { label: p.label, note: p.note, detail: p.detail };
  const generic = clip(p.generic, 40);
  if (!generic) return null;
  const name = p.label.replace(NAME_VERB, '').trim();
  const mentions = (t?: string) => !!t && name.length >= 3 && t.toLowerCase().includes(name.toLowerCase());
  return {
    label: generic.charAt(0).toUpperCase() + generic.slice(1),
    ...(p.note && !mentions(p.note) ? { note: p.note } : {}),
    ...(p.detail && !mentions(p.detail) ? { detail: p.detail } : {}),
  };
}

/** On-screen markers per answer: 5 normally; a fight gets every important enemy and the key positions. */
export const MARKER_LIMIT = 5;
export const COMBAT_MARKER_LIMIT = 8;

/**
 * Combat: when the screenshot shows a fight in progress, the answer is a battle plan, markers point at the enemies (in
 * kill order) and the positions or objects that win the fight, and the quest-log steps are the plan. The "easy to
 * miss" bar doesn't apply to combat markers. The model marks a combat answer with <qc-combat/> (extractCombat).
 */
export function combatRules(markers: boolean): string {
  return `

[COMBAT]
If the screenshot shows a fight in progress (turn-order or initiative portraits, an End Turn or similar button, a round
or turn counter, health bars over enemies, a combat log), answer as a battle plan:
- First: whose turn it is now and exactly what they should do this turn (the action, its target, where to stand), using
  the game's own action names and inputs.
- Then: the kill order (which enemy first, and why) and the one or two tactics that win this fight (high ground, a
  choke point, a hazard or explosive to use, an ability or item to save for this).
- Use the guide notes for this area's fights and enemies (their abilities, weaknesses, positions, rewards) when they
  match what's on screen.${markers ? `
- Markers: the "easy to miss" bar does not apply in combat. Mark up to ${COMBAT_MARKER_LIMIT}; a fight with several
  enemies usually needs 5 to ${COMBAT_MARKER_LIMIT}, not just the top targets:
  - every important enemy visible, ranked or not (one marker per enemy that matters; not each identical weakling in a
    big group), category "enemy": "label" is the enemy in 1-2 words, "note" a threat tag of 2-5 words that doesn't
    repeat the label ("Archer" / "shoots the defenders", "Worg" / "bite knocks prone", "Za'Krug" / "heavy axe hits");
  - "rank": 1, 2, 3 on the top 2-3 targets in kill order (1 = kill first); no "rank" on the rest;
  - 1 to 3 key positions and objects that the plan uses, category "action": "label" is the action with its input,
    "note" why ("Jump (Z) here" / "high ground +2", "Explosive barrel" / "throw into the group", "Chokepoint" / "hold
    the gate here"). Every place to stand or object to use that a battle-plan step names gets its own marker on that
    exact spot (a step "keep your archers on the ridge" means a marker on the ridge).
  List the ranked enemies first, then the other enemies, then the positions.` : ''}
- Quest-log steps (<qc-steps>): the battle plan: the priority targets in order ("Kill the goblin archer on the
  palisade first"), then the one or two key tactics. They replace the earlier steps.
- Add this on its own line at the very end (removed before the player sees it), naming the fight and the enemies on
  screen as the game does:
<qc-combat>{"fight": "<a short name for this fight, e.g. Goblin raid on the grove gate>", "enemies": ["<named enemies and enemy types on screen, e.g. Za'Krug, Goblin archer>"]}</qc-combat>
  Leave it out when no fight is happening, and when the fight is over (no turn order, no End Turn button: the
  battle-end screen, looting, walking on): then answer and write steps as usual.`;
}

/**
 * Pull the combat block out of an answer (always removed from the text): <qc-combat>{"fight", "enemies"}</qc-combat>,
 * or the bare <qc-combat/> flag. The fight and enemies name it for the missing-fight check (missingFights.ts).
 */
export function extractCombat(text: string): { text: string; combat: boolean; fight?: string; enemies?: string[] } {
  let combat = false;
  let fight: string | undefined;
  let enemies: string[] | undefined;
  const str = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const re = /(?:```[a-z]*\s*)?<qc-combat\s*\/>(?:\s*```)?|(?:```[a-z]*\s*)?<qc-combat>([\s\S]*?)<\/qc-combat>(?:\s*```)?|(?:```[a-z]*\s*)?<qc-combat>(?:\s*```)?/gi;
  const cleaned = String(text || '').replace(re, (_m, body) => {
    combat = true;
    if (body && body.trim()) {
      try {
        const j = JSON.parse(String(body).trim());
        fight = str(j?.fight, 120) || undefined;
        enemies = Array.isArray(j?.enemies) ? j.enemies.map((e: unknown) => str(e, 60)).filter(Boolean).slice(0, 8) : undefined;
      } catch {
        /* the flag still counts */
      }
    }
    return '';
  });
  return { text: combat ? cleaned.replace(/\n{3,}/g, '\n\n').trimEnd() : cleaned, combat, ...(fight ? { fight } : {}), ...(enemies?.length ? { enemies } : {}) };
}

/**
 * Cut text for display without breaking a word: at the last space before the limit, with "…". Text within the limit
 * is returned whole (the quest log wraps it).
 */
export function clipWords(text: string, max: number): string {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, '')}…`;
}
