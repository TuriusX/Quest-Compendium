/**
 * The web app's goal (Playthrough's Now, Next and Watch out), like the desktop's quest log (utils/questLogView.ts):
 * the latest answer with at least two things to do is the goal, by itself (a new one replaces it); Now is its first
 * step the player hasn't moved past, Next the 2-3 after it, and Watch out its warning. Pure.
 */
import type { AnswerStep, Turn } from './webApi';

export type GoalStep = { text: string; sub?: string; detail?: string };
export type Goal = {
  /** The answer it comes from. */
  id: string;
  title: string;
  /** null: every step done. */
  now: GoalStep | null;
  next: GoalStep[];
  watch?: { text: string; why?: string };
  at: number;
  total: number;
};

const NEXT_MAX = 3;

const toDo = (s: AnswerStep) => s.kind !== 'warning' && !!String(s.text || '').trim();

const stepOf = (s: AnswerStep): GoalStep => {
  const text = (s.label || s.text).trim();
  const detail = s.label && s.text !== s.label ? s.text.trim() : undefined;
  return { text, ...(s.where ? { sub: s.where } : {}), ...(detail ? { detail } : {}) };
};

/** The answer's short name: its heading, else the question. */
const nameOf = (t: Turn) => (t.title?.trim() || t.q).replace(/\s+/g, ' ').slice(0, 90);

export function goalOf(turns: Turn[], now?: { id: string; at: number }): Goal | null {
  const t = [...turns].reverse().find((x) => x.answer && (x.steps || []).filter(toDo).length >= 2);
  if (!t) return null;
  const steps = (t.steps || []).filter(toDo).map(stepOf);
  const at = now?.id === t.id ? Math.max(0, Math.min(now.at, steps.length)) : 0;
  const warn = (t.steps || []).find((s) => s.kind === 'warning' && (s.label || s.text));
  return {
    id: t.id,
    title: nameOf(t),
    now: steps[at] || null,
    next: steps.slice(at + 1, at + 1 + NEXT_MAX),
    ...(warn ? { watch: { text: (warn.label || warn.text).trim(), ...(warn.label && warn.text !== warn.label ? { why: warn.text.trim() } : {}) } } : {}),
    at,
    total: steps.length,
  };
}
