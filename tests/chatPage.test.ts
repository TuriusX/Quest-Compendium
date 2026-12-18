import assert from 'node:assert/strict';
import { chatPage } from '../src/utils/chatPage';

const history = Array.from({length: 20000}, (_,i) => ({id: String(i), role: i % 2 ? 'assistant' : 'user'}));
assert.deepEqual(chatPage([]), {start: 0, end: 0});
assert.deepEqual(chatPage(history), {start: 19998, end: 20000});
assert.deepEqual(chatPage(history, 'gone'), chatPage(history));
assert.deepEqual(chatPage(history, '62'), {start: 62, end: 64});
assert.deepEqual(chatPage(history, '63'), {start: 62, end: 64});
assert.deepEqual(chatPage(history.slice(0, 3)), {start: 2, end: 3});
// Malformed/imported histories must still be fully reachable from both directions.
for (const roles of ['aauusuaaas', 'a', 'u', 's', 'uaua', 'au', 'uaa', 'uau']) {
  const rows = [...roles].map((v, i) => ({id: String(i), role: v === 'u' ? 'user' : v === 'a' ? 'assistant' : 'system'}));
  const before = JSON.stringify(rows);
  let end = rows.length;
  while (end) {
    const page = chatPage(rows, rows[end - 1].id);
    assert.equal(page.end, end);
    assert.ok(page.start < end && end - page.start <= 2);
    assert.deepEqual(chatPage(rows, rows[page.start].id), page);
    end = page.start;
  }
  assert.equal(JSON.stringify(rows), before);
}
console.log('Chat paging passes on long histories, search hits, pending and unpaired messages.');
