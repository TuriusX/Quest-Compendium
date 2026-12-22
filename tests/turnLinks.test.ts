// Run: npm run test:sync   (or: npx tsx tests/turnLinks.test.ts)
// Review, Dec 21 2026: two devices asking in the same game at once. Every question keeps its own answer: in the merge, in
// what the web app and the Deck show, and in what a delete removes. (Counting messages misses this: none were lost.)
import assert from 'node:assert/strict';
import type { ChatMessage, GameTab } from '../src/types';

const { turnsOf, withoutTurn } = await import('../src/web/webCloud');
const { mergeTabState, sanitizeTabsForCloud, canonicalStringify } = await import('../src/hooks/tabMerge');
const { newTab, sharedTurns, withTurn } = await import('../src/utils/accountTurns');
const { addAnswer, answerLinks, questionFor, qaPair, searchAnswers } = await import('../src/utils/answerFind');
const { companionEdit, companionRead } = await import('../companionProgress');

let passed = 0;
const test = (name: string, fn: () => void) => {
  try { fn(); passed++; console.log('PASS  ' + name); }
  catch (e: any) { console.log('FAIL  ' + name + '   -> ' + String(e.stack || e.message).split('\n').slice(0, 12).join('\n')); process.exitCode = 1; }
};
const game = { appId: 0, name: 'Example game' };
const space = newTab(game, 1);
const q = (id: string, at: number, text: string, o: any = {}): ChatMessage => ({ id, timestamp: at, role: 'user', text, ...o });
const a = (id: string, at: number, text: string, o: any = {}): ChatMessage => ({ id, timestamp: at, role: 'assistant', text, ...o });
const S = (messages: ChatMessage[], lastActive: number, deleted = {}) => ({ tabs: [{ ...space, messages, lastActive } as GameTab], deleted });
const ids = (t: GameTab) => t.messages.map((m) => m.id);
const web = (t: GameTab) => turnsOf(t).map((x) => [x.q, x.answer]);
const deck = (t: GameTab) => sharedTurns(t).map((x) => [x.q, x.answer]);
/** Both readers, whatever order they show them in. */
const reads = (t: GameTab, want: string[][]) => { assert.deepEqual(web(t).sort(), [...want].sort(), 'web'); assert.deepEqual(deck(t).sort(), [...want].sort(), 'Deck'); };
/** One device's copy and the account's: merged and uploaded, then nobody has anything more to write. */
const settled = (x: any, y: any) => {
  const one = mergeTabState(x, y).merged, two = mergeTabState(y, x).merged;
  assert.equal(canonicalStringify(one), canonicalStringify(two), 'the same whichever side is which');
  const cloud = { tabs: sanitizeTabsForCloud(one.tabs), deleted: one.deleted };
  assert.deepEqual(cloud.tabs[0].messages.map((m: any) => m.replyTo), one.tabs[0].messages.map((m) => m.replyTo), 'the link is uploaded too');
  for (const side of [x, y, one]) {
    const again = mergeTabState(side, cloud);
    assert.equal(again.cloudChanged, false, 'no more writes');
    assert.equal(canonicalStringify(sanitizeTabsForCloud(again.merged.tabs)), canonicalStringify(cloud.tabs));
  }
  return one.tabs[0];
};
const PC = [q('msg-1000', 1000, 'PC question'), a('msg-15001', 15_000, 'PC answer', { replyTo: 'msg-1000' })];
const older = PC.map(({ replyTo: _r, ...m }) => m as ChatMessage); // written before answers said which question is theirs
const both = [['PC question', 'PC answer'], ['Phone question', 'Phone answer']];
const phoneTurn = { id: '7', q: 'Phone question', answer: 'Phone answer', at: 6000 };
const onPhone = (cloud: any, prefix = 'w') => { const r = withTurn(cloud, game, phoneTurn, null, 9000, { prefix }); return { tabs: r.tabs, deleted: r.deleted }; };

for (const [name, pc] of [['a new', PC], ['an older', older]] as const) for (const prefix of ['w', 'd']) {
  test(`${name} PC answer around a ${prefix === 'w' ? 'phone' : 'Deck'} question: each keeps its own, whichever syncs first`, () => {
    const t = settled(S(pc, 15_000), onPhone(S([], 1), prefix));
    reads(t, both);
    assert.deepEqual(ids(t), [`${prefix}7-q`, `${prefix}7-a`, 'msg-1000', 'msg-15001']); // in the order they were answered
    assert.deepEqual(qaPair(t.messages, 'msg-15001'), ['msg-1000', 'msg-15001']);
    assert.deepEqual(qaPair(t.messages, `${prefix}7-a`), [`${prefix}7-q`, `${prefix}7-a`]);
    assert.deepEqual(withoutTurn([t], game, 'c-msg-1000').ids.sort(), ['msg-1000', 'msg-15001']);
    assert.deepEqual(withoutTurn([t], game, `c-${prefix}7-q`).ids.sort(), [`${prefix}7-a`, `${prefix}7-q`]);
    assert.deepEqual(searchAnswers([t], 'pc').map((f) => [f.question, f.answerId]), [['PC question', 'msg-15001']]);
  });
}

test('a phone question arriving while the PC still waits for its answer', () => {
  const asked = S([PC[0]], 1000);
  const cloud = onPhone({ tabs: sanitizeTabsForCloud(asked.tabs), deleted: {} });
  const here = mergeTabState(asked, cloud).merged;                    // the snapshot, before the answer is in
  assert.deepEqual(ids(here.tabs[0]), ['msg-1000', 'w7-q', 'w7-a']);
  reads(here.tabs[0], [both[1]]);                                     // the waiting question has no answer yet
  const done = { ...here.tabs[0], messages: addAnswer(here.tabs[0].messages, PC[1]), lastActive: 15_000 };
  assert.deepEqual(ids(done), ['w7-q', 'w7-a', 'msg-1000', 'msg-15001']); // newest answer last: the pop-up card and Read aloud take that one
  const t = settled({ tabs: [done], deleted: {} }, cloud);
  assert.deepEqual(ids(t), ids(done));
  reads(t, both);
});
test('on one device an answer simply goes at the end', () => {
  const before = [a('hi', 1, 'Welcome', { modelUsed: 'app' }), ...older, q('msg-20000', 20_000, 'Next?')];
  assert.deepEqual(addAnswer(before, a('msg-21001', 21_000, 'North', { replyTo: 'msg-20000' })).map((m) => m.id), ['hi', 'msg-1000', 'msg-15001', 'msg-20000', 'msg-21001']);
  assert.deepEqual(addAnswer([], PC[1]).map((m) => m.id), ['msg-15001']);
});
test('a conversation an older version already mixed up is read right, and left as it is', () => {
  const mixed = [older[0], ...onPhone(S([], 1)).tabs[0].messages, older[1]];
  const t = settled(S(mixed, 15_000), S(mixed, 15_000));
  assert.deepEqual(ids(t), ['msg-1000', 'w7-q', 'w7-a', 'msg-15001']);
  reads(t, both);
  assert.deepEqual(qaPair(t.messages, 'msg-15001'), ['msg-1000', 'msg-15001']);
  assert.deepEqual(withoutTurn([t], game, 'c-msg-1000').ids.sort(), ['msg-1000', 'msg-15001']);
  assert.equal(questionFor(t.messages, 'msg-15001')?.id, 'msg-1000'); // its screenshot, its words on the pop-up card
});
test('two PCs with older answers: what belongs together is read from each copy before they mix', () => {
  const one = [q('msg-1', 1000, 'One?'), a('msg-2', 15_000, 'One.')], two = [q('msg-3', 6000, 'Two?'), a('msg-4', 9000, 'Two.')];
  const t = settled(S(one, 15_000), S(two, 9000));
  assert.deepEqual(ids(t), ['msg-3', 'msg-4', 'msg-1', 'msg-2']);
  reads(t, [['One?', 'One.'], ['Two?', 'Two.']]);
});
test('older answers that can be anybody\'s stay, unlinked: nothing is guessed or taken with a delete', () => {
  const m = [q('msg-1', 1, 'One?'), q('msg-2', 2, 'Two?'), a('msg-3', 3, 'X'), a('msg-4', 4, 'Y')];
  assert.equal(answerLinks(m).size, 0);
  assert.deepEqual(qaPair(m, 'msg-3'), ['msg-3']);
  assert.deepEqual(ids(settled(S(m, 4), onPhone(S([], 1)))).filter((id) => id.startsWith('msg')), ['msg-1', 'msg-2', 'msg-3', 'msg-4']);
});
test('a question answered twice: both stay, the newest shows, and the question goes with the last one', () => {
  const m = [...PC, a('msg-16001', 16_000, 'Better answer', { replyTo: 'msg-1000' })];
  const t = settled(S(m, 16_000), onPhone(S(PC, 15_000)));
  assert.equal(t.messages.length, 5);
  assert.deepEqual(ids(t).slice(-3), ['msg-1000', 'msg-15001', 'msg-16001']);
  reads(t, [['PC question', 'Better answer'], both[1]]);
  assert.deepEqual(qaPair(t.messages, 'msg-16001'), ['msg-16001']);
  assert.deepEqual(qaPair(t.messages, 'msg-15001'), ['msg-15001']);
  assert.deepEqual(qaPair(t.messages.filter((x) => x.id !== 'msg-16001'), 'msg-15001'), ['msg-1000', 'msg-15001']);
  assert.deepEqual(withoutTurn([t], game, 'c-msg-1000').ids.sort(), ['msg-1000', 'msg-15001', 'msg-16001']);
  // The limit message is not the answer when there is one.
  reads(S([...PC, a('msg-17001', 17_000, 'Limit', { replyTo: 'msg-1000', modelUsed: 'Limit Reached' })], 17_000).tabs[0], [both[0]]);
});
test('the web app saving the same question again changes nothing', () => {
  const once = onPhone(S(PC, 15_000)), twice = withTurn(once, game, phoneTurn, null, 20_000);
  assert.deepEqual(ids(twice.tabs[0]), ids(once.tabs[0]));
  assert.equal(once.tabs[0].messages.find((m) => m.id === 'w7-a')?.replyTo, 'w7-q');
  // Its answer alone missing (a save cut short): put with its question.
  const cut = { ...once, tabs: [{ ...once.tabs[0], messages: once.tabs[0].messages.filter((m) => m.id !== 'w7-a') }] };
  reads(withTurn(cut, game, phoneTurn, null, 20_000).tabs[0], both);
});
test('a side question moved to its own game keeps its answer there, next to a phone question', () => {
  const other: GameTab = { ...space, id: 'other', name: 'Other game', messages: [], lastActive: 1 };
  const stub = a('msg-15002', 15_000, '', { asideMoved: { name: 'Other game', tabId: 'other' } });
  const pc = { tabs: [{ ...space, messages: [stub], lastActive: 15_000 }, { ...other, messages: PC, lastActive: 15_000 }], deleted: {} };
  // The account: the question where it was asked, and the phone's own question in the other game.
  const cloud = { tabs: [{ ...space, messages: [q('msg-1000', 1000, 'PC question', { aside: 'Other game' })], lastActive: 1000 },
    { ...other, messages: onPhone(S([], 1)).tabs[0].messages, lastActive: 9000 }], deleted: {} };
  const r = mergeTabState(pc, cloud).merged;
  assert.deepEqual(ids(r.tabs.find((t) => t.id === space.id)!), ['msg-15002']);
  reads(r.tabs.find((t) => t.id === 'other')!, both);
  reads(r.tabs.find((t) => t.id === space.id)!, []);
});
test('the same time on everything: still each its own, and no more writes', () => {
  const same = PC.map((m) => ({ ...m, timestamp: 5000 })), w = onPhone(S([], 1));
  w.tabs[0] = { ...w.tabs[0], lastActive: 5000, messages: w.tabs[0].messages.map((m) => ({ ...m, timestamp: 5000 })) };
  const t = settled(S(same, 5000), w);
  assert.equal(t.messages.length, 4);
  reads(t, both);
});
test('an answer whose question was deleted is not given another device\'s question', () => {
  const m = [...onPhone(S([], 1)).tabs[0].messages, PC[1]];
  reads(S(m, 1).tabs[0], [both[1]]);
  assert.deepEqual(qaPair(m, 'msg-15001'), ['msg-15001']);
  assert.equal(questionFor(m, 'msg-15001'), undefined);
});
test('notes and the app\'s welcome are nobody\'s answer', () => {
  const m = [q('msg-1', 1, 'Where?'), a('help_2', 2, 'Look left', { kind: 'help' }), a('msg-3', 3, 'North')];
  reads(S(m, 3).tabs[0], [['Where?', 'North']]);
  assert.deepEqual(qaPair(m, 'help_2'), ['help_2']);
  assert.deepEqual(qaPair(m, 'msg-3'), ['msg-1', 'msg-3']);
});
test('a step ticked on the Deck or the phone lands on its own answer', () => {
  const steps = [{ kind: 'step', text: 'Go north' }];
  const m = [older[0], ...onPhone(S([], 1)).tabs[0].messages, { ...older[1], steps } as any];
  const data = { tabs: S(m, 15_000).tabs };
  const shown = companionRead(data as any, game).turns.find((t: any) => t.mid === 'msg-1000') as any;
  assert.deepEqual([shown.answerId, shown.answer], ['msg-15001', 'PC answer']);
  const r: any = companionEdit(data as any, game, { mid: 'msg-1000', index: 0, text: 'Go north', done: true, answerId: 'msg-15001' }, 20_000);
  assert.deepEqual(r.tabs[0].messages.map((x: any) => x.doneSteps), [undefined, undefined, undefined, [0]]);
});

console.log(`\n${passed} tests passed` + (process.exitCode ? ' (WITH FAILURES)' : ''));
process.exit();
