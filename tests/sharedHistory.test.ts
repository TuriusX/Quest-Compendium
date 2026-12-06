// Talk and Ask as one conversation (src/utils/sharedHistory.ts): run with npx tsx tests/sharedHistory.test.ts
import assert from 'node:assert/strict';
import { linesOfMessages, linesOfTurns, sharedHistory } from '../src/utils/sharedHistory';

// Asked in Ask, then a follow-up in Talk: Talk's history ends with Ask's answer (owner, Dec 6 2026).
const ask = linesOfMessages([
  { role: 'user', text: 'How do I unlock the airship?', timestamp: 100 },
  { role: 'assistant', text: 'Beat the Imperial Air Force at Albrook first.', timestamp: 101 },
]);
const talk = linesOfMessages([
  { role: 'user', text: 'Hi', timestamp: 10 },
  { role: 'assistant', text: 'Hey!', timestamp: 11 },
]);
const h = sharedHistory(ask, talk);
assert.deepEqual(h.map((m) => m.text), ['Hi', 'Hey!', 'How do I unlock the airship?', 'Beat the Imperial Air Force at Albrook first.']);

// Talked after asking: Talk's messages come last, so "it" means the Talk topic (Nov 30 2026).
const later = linesOfMessages([{ role: 'user', text: 'What about the squadron?', timestamp: 200 }, { role: 'assistant', text: 'Three waves.', timestamp: 201 }]);
assert.equal(sharedHistory(ask, later).at(-1)!.text, 'Three waves.');

// Only the newest six; side questions, nudges, unfinished answers and empty text left out.
const many = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `m${i}`, timestamp: i }));
assert.deepEqual(sharedHistory(linesOfMessages(many), []).map((m) => m.text), ['m4', 'm5', 'm6', 'm7', 'm8', 'm9']);
const skipped = linesOfMessages([
  { role: 'user', text: 'other game', timestamp: 1, aside: 'Zelda' },
  { role: 'assistant', text: 'Sign in', timestamp: 2, signInNudge: true },
  { role: 'assistant', text: 'half', timestamp: 3, isStreaming: true },
  { role: 'system', text: 'note', timestamp: 4 },
  { role: 'user', text: '  ', timestamp: 5 },
]);
assert.deepEqual(sharedHistory(skipped, []), []);

// The web app's turns: question then answer; unanswered ones left out.
const turns = linesOfTurns([{ q: 'Where next?', answer: 'Go north.', at: 50 }, { q: 'Still waiting', at: 60 }]);
assert.deepEqual(sharedHistory(turns, linesOfMessages([{ role: 'user', text: 'And then?', timestamp: 70 }])).map((m) => m.text), ['Where next?', 'Go north.', 'And then?']);

console.log('sharedHistory: all passed');
