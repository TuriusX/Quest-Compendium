import type { QuestStep } from './steps';
import { visiblePart } from './answerStream';

export const LOG_CHECKS = `- Keep prerequisites in order. If a step depends on a key, lever, prior decision or other required action, include it in the short step itself. When it is easy to lose in compression, also include "requires" in the same JSON object, a short exact quote of the required action from the visible answer in the player's language.
- If a step reaches an upgrade or crafting target, show the TOTAL amount required in text and detail. A pickup along the way may be only part of it. When the answer gives a total, include "total" as a short exact quote containing the total, resource and target. Never turn a partial pickup into the full requirement.`;

const plain = (s: string) => s.replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
const key = (s: string) => plain(s).toLowerCase().replace(/[.!?。]+$/, '');
const contains = (a: string, b: string) => key(a).includes(key(b));

// Only reuse text the player can read, never hidden metadata or made-up arithmetic.
// A model can supply short quotes in any language. Also recognise explicit English
// totals and ordered actions in older answers without those fields.
export function checkSteps(raw: string, steps: QuestStep[], quotes: Map<QuestStep, { requires?: string; total?: string }>): QuestStep[] {
  if (!steps.length) return steps;
  const body = visiblePart(raw);
  const answer = plain(body);
  const sentences = body.split(/[\n.!?。！？]+/).map(s => plain(s.replace(/^\s*[-#>]+\s*/, ''))).filter(s => s && s.length <= 400);
  const seen: string[] = [];
  const itemSteps: QuestStep[] = [];
  return steps.map(step => {
    const fields = quotes.get(step);
    const quote = (s: unknown) => typeof s === 'string' && plain(s).length >= 3 && s.length <= 120 && answer.includes(plain(s)) ? plain(s) : '';
    let result = step;
    const target = step.text.match(/\+\d+\b/)?.[0];
    const progress = /\b(?:to reach|to hit|to get|upgrade|reinforce|craft|forge|need|requires?|total)\b/i.test(step.text);
    const stated = quote(fields?.total);
    const number = stated.match(/(?<![\d+\[])\d+\b/)?.[0];
    let total = number && (!target || stated.match(/\+\d+\b/g)?.at(-1) === target) &&
      !step.text.match(/\d+/g)?.includes(number) && !/\b(?:remaining|already|more|additional)\b/i.test(step.text) ? stated : '';
    // Require an unambiguous shared material and target. Never overwrite a local pickup
    // with a global amount at that location, or apply one tier's cost to another.
    if (!total && progress && !/\b(?:more|remaining|already|left to|additional)\b/i.test(step.text)) {
      const hits = new Set<string>();
      for (const s of sentences) {
        if (/\b(?:isn't|not|no longer|instead of)\b/i.test(s)) continue;
        if (target && s.match(/\+\d+\b/g)?.at(-1) !== target) continue;
        for (const m of s.matchAll(/\b(\d{1,5})x?\s+([\p{L}][\p{L}'’-]*(?:\s+[\p{L}][\p{L}'’-]*){0,4}?(?:\s*\[\d+\])?)\s+(?:in\s+)?total\b/giu)) {
          const name = m[2].toLowerCase();
          if (!key(step.text).includes(name)) continue;
          const amounts = Array.from(key(step.text).matchAll(/\b(\d{1,5})x?\s+/g));
          if (!amounts.some(n => {
            const tail = key(step.text).slice(n.index! + n[0].length);
            return tail.startsWith(name) && !/^[\p{L}\d]/u.test(tail.slice(name.length)) && Number(n[1]) !== Number(m[1]);
          })) continue;
          if (!target && !/\b(?:total|requires?|need)\b/i.test(step.text)) continue;
          hits.add(m[0] + (target ? ' → ' + target : ''));
        }
      }
      if (hits.size === 1) total = [...hits][0];
    }
    if (total && /\d/.test(total) && !contains(step.text, total) && total.length <= 140) {
      result = { kind: step.kind, text: total, detail: total };
    }
    let prerequisite = quote(fields?.requires);
    if (!prerequisite) {
      const matches = sentences.map(s => s.match(/^(.{4,85}?),?\s+then\s+(.+)$/i))
        .filter(m => m && key(m[2]) === key(step.text));
      if (matches.length === 1) prerequisite = matches[0]![1];
    }
    // The model may use a pronoun in the quote but name the person in the action.
    // Keep "Spare Patches" instead of prepending a redundant "spare him".
    const pronoun = key(prerequisite).match(/^(spare|free|rescue|defeat|recruit|save|kill|release) (him|her|them)$/);
    if (pronoun && key(result.text).startsWith(pronoun[1] + ' ')) prerequisite = '';
    // The previous step can say "take the lens" while its quoted detail
    // says "take the lens from the desk". Do not repeat that same action.
    // Require the same verb phrase, exact item, and quoted source detail.
    if (prerequisite && itemSteps.some(prev => {
      const item = key(prev.pick!.name), action = key(prerequisite);
      const i = action.indexOf(item);
      return i > 0 && key(prev.text).endsWith(action.slice(0, i + item.length))
        && contains(prev.detail!, prerequisite) && !/[,;→]|\b(?:then|and)\b/i.test(action.slice(i + item.length));
    })) prerequisite = '';
    if (prerequisite && ![...seen, result.text].some(s => contains(s, prerequisite))) {
      const text = prerequisite + ' → ' + result.text;
      if (text.length <= 140) {
        result = { ...result, text, detail: text };
        delete result.label;
      } else if (!contains(result.detail || '', prerequisite)) {
        result = { ...result, detail: text };
      }
    }
    if (result.kind === 'step' && result.pick && result.detail && contains(answer, result.detail)) itemSteps.push(result);
    seen.push(result.text);
    if (result.label) seen.push(result.label);
    return result;
  });
}
