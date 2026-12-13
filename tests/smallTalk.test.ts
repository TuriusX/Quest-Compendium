import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smallTalk } from '../src/utils/smallTalk';

test('thanks, reactions and greetings are small talk, with or without a conversation', () => {
  for (const q of ['thanks!', 'Thank you so much', 'ok cool', 'lol that worked', 'nice, thanks man', 'Got it.', 'hey', 'good morning', 'wow', 'perfect, thanks', 'It worked!', 'gg', 'haha nice', 'yep', 'Finally! 🎉']) {
    assert.equal(smallTalk(q), 'social', q);
    assert.equal(smallTalk(q, { hasHistory: true }), 'social', q);
  }
});

test('short follow-ups about the last answer take the quick reply, only after a conversation', () => {
  for (const q of ['really?', 'Are you sure?', 'is it worth it?', 'Is that right?', 'should I?', 'why?', 'Why not?', 'what do you think?', 'which one is better?', 'wait, really?', 'Should I do it now?', 'does it matter?', 'is there a catch?']) {
    assert.equal(smallTalk(q, { hasHistory: true }), 'follow-up', q);
    assert.equal(smallTalk(q), null, `${q} (no conversation)`);
  }
});

test('anything asking a game fact gets a real answer', () => {
  for (const q of [
    'thanks, where do I go now?', 'ok what next?', 'cool, how do I beat him?', 'where is the blacksmith?', 'How do I beat Margit?',
    'is the ritual dagger worth it?', 'should I side with the goblins?', 'what does the amulet do?', 'thanks! anything I can miss here?',
    'who is this?', 'ok so what should I do next', 'lol how do I get past this door', 'Which subclass should I pick?', 'yes but where is it',
    'What should I do next?', 'thanks for the help earlier, can you tell me how to get the stamina upgrade in this area please',
  ]) {
    assert.equal(smallTalk(q, { hasHistory: true }), null, q);
  }
});

test('a quick question chip is never small talk', () => {
  assert.equal(smallTalk('thanks', { quick: 'next' }), null);
});
