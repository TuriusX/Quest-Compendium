/**
 * One question tab (owner, Dec 13 2026: "having 1 question tab instead of a full and quick tab would be a more
 * streamlined experience if done right"): the app no longer asks the player to pick Quick or Full. Small talk and short
 * follow-ups about the answer just given get the quick reply (chatMode.ts: the chat model, a few seconds, the Quick
 * voice), free of the day's questions (owner: "One count, chat free"); everything else gets a real answer, light or
 * medium by its type (answerEffort.ts).
 *
 * Kept narrow on purpose: a question that needs a game fact never goes to the quick reply (it made up items in the
 * Nov 26 2026 test). So only:
 *   social     thanks, reactions, greetings, "it worked", "ok" (with nothing asked after it)
 *   follow-up  a short question about the answer just given: "really?", "are you sure?", "is it worth it?",
 *              "should I?", "why?", "what do you think?", "which one is better?" (only with a conversation before it)
 */
import { questionType } from './questionType';
import { asksWhatNext } from './whatNext';

export type SmallTalk = 'social' | 'follow-up';

const MAX_WORDS = 9;

// A whole message of thanks, a reaction, a greeting or an acknowledgement (any of these, in any order).
const SOCIAL_ONE =
  /(?:thanks?(?: (?:you|u|again|so much|a lot|man|dude|mate|buddy))*|thx|ty|tysm|cheers|ok(?:ay)?|k|kk|cool|nice|great|awesome|perfect|sweet|neat|good|amazing|excellent|brilliant|lol|lmao|haha+|hah|heh|wow|whoa|omg|damn|dang|oof|yikes|ugh|yay|woo+|yes|yeah|yep|yup|no|nope|nah|sure|alright|right|got it|gotcha|understood|makes sense|i see|oh|ah|hm+|hmm+|hi|hello|hey|yo|sup|good (?:morning|night|evening|afternoon)|bye|goodbye|see (?:you|ya)|later|gg|nice one|well done|you(?:'re| are) (?:the best|awesome|great|amazing)|love (?:it|this|that)|that worked|it worked|that did it|did it|done|beat (?:it|him|her|them)|finally|gracias|obrigad[oa]|danke|merci|спасибо|ありがとう|감사합니다|谢谢)/.source;
const SOCIAL = new RegExp(`^${SOCIAL_ONE}(?:[\\s,;!]+${SOCIAL_ONE})*$`, 'i');

// Short follow-ups about the answer just given (the quick reply sees the conversation and can search).
const FOLLOW_UP =
  /^(?:(?:wait|so|but|and|hm+|oh),? )?(?:really|seriously|for real|are you sure|you sure|is that (?:right|true|correct|so)|is (?:it|that|this|he|she|they) (?:worth it|worth (?:doing|getting|it|the effort|the time)|good|bad|any good|safe|risky|optional|necessary|required|important|hard|easy|bad idea|a good idea)|are they (?:worth it|good|any good)|should i(?: (?:do|get|take|use|keep|trust|go for|bother with) (?:it|that|this|them|him|her))?(?: now| first| then)?|why(?: not| though| is that)?|how come|what do you (?:think|mean|recommend)|what would you do|which (?:one|is better|of those|would you pick)|which one is better|is it better|does it matter|does that matter|any(?:thing)? else|what's the catch|is there a catch)\??$/i;

/** Whether a message is small talk or a short follow-up the quick reply should take, or null for a real answer. */
export function smallTalk(text: string, o: { hasHistory?: boolean; quick?: string | null } = {}): SmallTalk | null {
  if (o.quick) return null;
  const t = String(text || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[!.…~]+$/g, '')
    .trim();
  if (!t) return null;
  if (t.split(' ').length > MAX_WORDS) return null;
  // A game question in it (where, a fight, a puzzle, a choice, a missable, what next) is never small talk.
  if (asksWhatNext(t, null) || questionType(t, null) !== 'general') return null;
  // "thanks!", "ok cool", "lol that worked", "nice, thanks man"
  if (SOCIAL.test(t.replace(/\s+(?:and|but)\s+/gi, ' ')) && !/\?\s*$/.test(String(text).trim())) return 'social';
  if (o.hasHistory && FOLLOW_UP.test(t.replace(/\s*\?+$/, '?'))) return 'follow-up';
  return null;
}
