/**
 * Quest-log steps: the 1 to 4 things from an answer the player should keep in front of them while they play, shown in
 * the objectives tracker's "From your last answer" section (src/utils/trackerPayload.ts). The model adds a <qc-steps>
 * block to every in-game answer; the server pulls it out (extractSteps) before the player sees the answer.
 */

import { WORTH_POINTING_OUT, PRECISE_ACTIONS, isTrivialMarker, isFillerStep, sharpenAction, clipWords } from './answerBar';
import { actionPick } from './actionPicks';
import { checkSteps, LOG_CHECKS } from './stepConsistency';

export type StepKind = 'step' | 'choice' | 'warning';
/** label: a few words for the quest log ("Ask the commander about Yennefer"); where: one short line, where or how. */
export type QuestStep = { pick?: import('./src/questAction').StepPick; kind: StepKind; text: string; label?: string; where?: string; detail?: string };

/** What the model is asked to add to every in-game answer. */
export const STEPS_RULES = `

[QUEST LOG STEPS]
After your answer, add one line with the 1 to 4 most important things the player should keep in front of them while
they play (it goes on their on-screen quest log), most important first. Only what they should actually do or decide
next, never filler:
<qc-steps>[{"kind": "step", "label": "<a few words>", "where": "<where or how, one short line>", "text": "<what to do>", "detail": "<the sentence from your answer it comes from>"}]</qc-steps>
- "kind": "step" (something to do), "choice" (a decision the player has to make) or "warning" (something they can miss
  for good or that can go badly: a missable, a point of no return, a dangerous fight).
- "label": the objective as the quest log shows it: 2 to 6 words, at most 40 characters, a short imperative, never a
  sentence ("Ask the commander about Yennefer", "Search for the Griffin's tracks", "Pick: spare or kill Duncan"). Choices
  and warnings too ("Don't read the Elder Scroll yet").
- "where": one short line (at most 70 characters) with where it is or how to do it, the part the label leaves out
  ("Nilfgaardian garrison, centre of White Orchard", "burned-out village to the south; use Witcher Senses"). Leave
  it out when the label says it all. For a purchase with a known price in the answer, use seller · place · price
  in the player’s language, omitting anything unknown.
- "text": at most 90 characters, imperative and specific, in the player's language ("Search the chest left of the
  crashed pod", not "Explore the area"). A choice lists the options in one line ("Fight the Intellect Devourers or
  climb the rock wall to avoid them").
- For a step to acquire or use a specific item, add "item" (exact in-game name as written in BOTH text and the visible answer), "itemKind" ("progression" for a required key, tool or quest item, otherwise "gear") and optionally "effect" (a short verbatim quote from the answer describing its use). Use the acquisition method the player asked for. Do not add options like stealing to a purchase. One actual item for this action, never a possible later reward, an item already obtained or an alternative. Omit if uncertain.
- "detail": the sentence (or two) of your answer that the item comes from, copied as written, so the player can read
  it again from the quest log. Prefer a short sentence that adds a useful landmark, a cost, a tactic or the effect
  of this action beyond the label and location. Quote this step alone. Omit if redundant. At most 300 characters.
${LOG_CHECKS}
- The same bar as markers. ${WORTH_POINTING_OUT}
- ${PRECISE_ACTIONS}
  For example "Jump (Z) up the rock ledge right of the burning wreck to skip the Intellect Devourers", not "Climb the
  cliff path on the right".
- In a fight, the steps are the battle plan instead (see [COMBAT]): the priority targets in order, then the key tactics.
- If the player is deciding whether to do something dangerous, use a choice with the safe path first. Warn about
  the trigger and consequence in one short warning as the FIRST entry, before the choice. Never prescribe the hazardous option as a required step or assign both branches.
- Track the current interaction only, in execution order. One actionable step is enough. Include another only
  for a necessary part of the same task here. No nearby errands, later destinations or unrelated warnings.
  Even for a full walkthrough, put only the immediate task on the log. A warning must affect this action.
  Never turn speculation into a task or repeat a completed step. If no specific action is supported, omit the line.
- Only what your answer actually says. Leave the line out for questions that aren't about playing (settings, lore
  chat, a game's release date). Never mention the line in your answer text.`;

const KINDS: StepKind[] = ['step', 'choice', 'warning'];

/** Pull the <qc-steps> line out of an answer (always removed from the text): at most 4 steps, cleaned. */
export function extractSteps(text: string, opts: { combat?: boolean } = {}): { text: string; steps: QuestStep[] } {
  let steps: QuestStep[] = [];
  const quotes = new Map<QuestStep, { requires?: string; total?: string }>();
  const cleaned = String(text || '').replace(/(?:```[a-z]*\s*)?<qc-steps>([\s\S]*?)<\/qc-steps>(?:\s*```)?/gi, (_m, body) => {
    try {
      const raw = JSON.parse(String(body).trim());
      const list = Array.isArray(raw) ? raw : [];
      const str = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
      steps = list
        .map((s: any) => {
          const step: QuestStep = {
            kind: (KINDS.includes(s?.kind) ? s.kind : 'step') as StepKind,
            text: clipWords(String(s?.text ?? s?.label ?? ''), 140),
            ...(str(s?.label, 80) ? { label: clipWords(String(s?.label ?? ''), 48) } : {}),
            ...(str(s?.where, 140) ? { where: clipWords(String(s?.where ?? ''), 90) } : {}),
            ...(str(s?.detail, 400) ? { detail: clipWords(String(s?.detail ?? ''), 400) } : {}),
          };
          const pick = !opts.combat && actionPick(step,s,text);
          if (pick) step.pick=pick;
          quotes.set(step, { requires: s?.requires, total: s?.total });
          return step;
        })
        .filter((s: QuestStep) => s.text)
        // Filler ("Explore the area") and routine loot ("Search the corpse" for minor supplies) stay off the quest log;
        // choices and warnings always count.
        // (A battle plan is never trimmed as low-value: its targets and tactics all count.)
        .filter((s: QuestStep) => !isFillerStep(s.text) && (opts.combat || !(s.kind === 'step' && isTrivialMarker({ label: s.text, detail: s.detail }))))
        .slice(0, 4);
    } catch {
      /* a broken line is dropped */
    }
    return '';
  });
  steps = checkSteps(cleaned, steps, quotes);
  // A vague verb where the answer says exactly what to do ("Climb…" when it says to Jump) is made exact.
  steps = steps.map((s) => {
    const sharp = sharpenAction(s.text, cleaned);
    if (sharp.changed) console.log(`[steps] sharpened "${s.text.slice(0, 50)}" to "${sharp.text.slice(0, 50)}"`);
    return sharp.changed ? { ...s, text: clipWords(sharp.text, 140) } : s;
  });
  return { text: cleaned.replace(/\n{3,}/g, '\n\n').trimEnd(), steps };
}

/**
 * Ticks from the conversation (owner, Oct 30 2026): the player's current objective on their quest log (the app sends
 * its unticked steps, numbered with their indexes). When the question says some are done already ("I've got both
 * halves"), the answer adds <qc-ticked>[indexes]</qc-ticked> and the app ticks them, with Undo. No extra call: it rides on
 * the answer.
 */
export type ObjectiveForAnswer = { title: string; steps: { i: number; text: string }[] };

/** The objective as the app sent it, cleaned (null when there's nothing usable). */
export function cleanObjective(raw: unknown): ObjectiveForAnswer | null {
  const o: any = raw;
  if (!o || typeof o !== 'object' || !Array.isArray(o.steps)) return null;
  const steps = o.steps
    .filter((s: any) => s && Number.isInteger(s.i) && s.i >= 0 && s.i < 20 && typeof s.text === 'string' && s.text.trim())
    .slice(0, 8)
    .map((s: any) => ({ i: s.i, text: String(s.text).replace(/\s+/g, ' ').trim().slice(0, 140) }));
  return steps.length ? { title: String(o.title || '').replace(/\s+/g, ' ').trim().slice(0, 80), steps } : null;
}

export function objectiveRules(o: ObjectiveForAnswer): string {
  return `

[THE PLAYER'S CURRENT OBJECTIVE]
On their quest log the player is working on "${o.title || 'their objective'}". The first open step is their current focus. These are intentions, not proof of location or unfinished work. Prioritize their new question and screenshot. Do not recite the list. Steps not ticked yet:
${o.steps.map((s) => `${s.i}: ${s.text}`).join('\n')}
Only when the player's question clearly says they have already done one or more of these (for example "I've got both
halves", "done with the castle, what now?"), add one line with those numbers:
<qc-ticked>[${o.steps[0].i}]</qc-ticked>
Never for steps they're only asking about, about to do, or might have done. Leave the line out otherwise, and never
mention it in your answer text.
Separately, only when the player didn't say so but their screenshot clearly shows one of these steps already finished
(the door already open, the item in their hands, the area already cleared, the next place already reached), add one
line with those numbers; the app then offers to move on, it doesn't tick them:
<qc-looks-done>[${o.steps[0].i}]</qc-looks-done>
Never from a guess or from what usually happens next; never without a screenshot; never for a step already in a
<qc-ticked> line. Leave it out otherwise, and never mention it.`;
}

/**
 * "Looks done" (owner, Nov 20 2026): steps of the objective the screenshot shows finished, which the player didn't
 * mention: the app offers to move on (Move on / Not yet), it never ticks them itself. Always removed from the text.
 */
export function extractLooksDone(text: string, o: ObjectiveForAnswer | null): { text: string; done: number[] } {
  let done: number[] = [];
  const cleaned = String(text || '').replace(/(?:```[a-z]*\s*)?<qc-looks-done>([\s\S]*?)<\/qc-looks-done>(?:\s*```)?/gi, (_m, body) => {
    try {
      const raw = JSON.parse(String(body).trim());
      const allowed = new Set((o?.steps || []).map((s) => s.i));
      done = [...new Set((Array.isArray(raw) ? raw : []).filter((n: unknown) => Number.isInteger(n) && allowed.has(n as number)))] as number[];
    } catch {
      /* a broken line is dropped */
    }
    return '';
  });
  return { text: cleaned.replace(/\n{3,}/g, '\n\n').trimEnd(), done };
}

/** Pull the <qc-ticked> line out of an answer (always removed): the indexes, only ones the app sent. */
export function extractTicked(text: string, o: ObjectiveForAnswer | null): { text: string; done: number[] } {
  let done: number[] = [];
  const cleaned = String(text || '').replace(/(?:```[a-z]*\s*)?<qc-ticked>([\s\S]*?)<\/qc-ticked>(?:\s*```)?/gi, (_m, body) => {
    try {
      const raw = JSON.parse(String(body).trim());
      const allowed = new Set((o?.steps || []).map((s) => s.i));
      done = [...new Set((Array.isArray(raw) ? raw : []).filter((n: unknown) => Number.isInteger(n) && allowed.has(n as number)))] as number[];
    } catch {
      /* a broken line is dropped */
    }
    return '';
  });
  return { text: cleaned.replace(/\n{3,}/g, '\n\n').trimEnd(), done };
}
