import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, routeQuestion, routerPrompt } from '../answerRouter';

const fake = (text: string, ms = 0) => ({ models: { generateContent: () => new Promise((r) => setTimeout(() => r({ text }), ms)) } });

test('the router reads its pick, and anything else is no pick', () => {
  assert.deepEqual(parseRoute('{"route": "medium", "why": "a walkthrough"}'), { route: 'medium', why: 'a walkthrough' });
  assert.equal(parseRoute('{"route": "LIGHT"}')?.route, 'light');
  assert.equal(parseRoute('{"route": "high"}'), null);
  assert.equal(parseRoute('not json'), null);
});

test('the prompt carries the game, the last lines and the screenshot', () => {
  const p = routerPrompt({ question: 'what now?', game: 'Elden Ring', hasImage: true, history: [{ role: 'user', text: 'a' }, { role: 'assistant', text: 'b' }] });
  assert.match(p, /Game: Elden Ring/);
  assert.match(p, /Player: a\nHelper: b/);
  assert.match(p, /with a screenshot/);
});

test('slow or failed: no pick, so the word rules decide', async () => {
  assert.equal(await routeQuestion(fake('{"route":"medium"}', 200) as any, { question: 'x' }, 50), null);
  assert.equal(await routeQuestion({ models: { generateContent: () => Promise.reject(new Error('down')) } } as any, { question: 'x' }), null);
  assert.equal(await routeQuestion(fake('{"route":"medium"}') as any, { question: '  ' }), null);
  assert.equal((await routeQuestion(fake('{"route":"chat","why":"thanks"}') as any, { question: 'thanks!' }))?.route, 'chat');
});
