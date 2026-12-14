// Audit B6, B11 and B7 (Dec 14 2026): a deleted answer stays deleted on the account, "Ask again" keeps its own photo,
// and a recording is let go of when the page closes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTurnSync, releaseRecording, retryOf } from '../src/web/turnSync';

const account = () => {
  const turns = new Set<string>();
  const log: string[] = [];
  return { turns, log, save: (id: string, ms = 0) => () => new Promise<void>((r) => setTimeout(() => { turns.add(id); log.push(`add ${id}`); r(); }, ms)), del: (id: string) => async () => { turns.delete(id); log.push(`del ${id}`); } };
};

test('B6: deleted before its save went out: never saved', async () => {
  const a = account(), sync = makeTurnSync();
  await sync.remove('t1', a.del('t1'));
  await sync.add('t1', a.save('t1'));
  assert.equal(a.turns.has('t1'), false);
});

test('B6: deleted while its save is on its way: removed after the save lands', async () => {
  const a = account(), sync = makeTurnSync();
  const saving = sync.add('t1', a.save('t1', 20));
  const removing = sync.remove('t1', a.del('t1'));
  await Promise.all([saving, removing]);
  assert.equal(a.turns.has('t1'), false);
  assert.deepEqual(a.log, ['add t1', 'del t1']);
});

test('B6: other answers are saved as usual; a failed save still lets a delete run', async () => {
  const a = account(), sync = makeTurnSync();
  await sync.add('t2', a.save('t2'));
  assert.ok(a.turns.has('t2'));
  const failing = sync.add('t3', () => Promise.reject(new Error('offline')));
  await sync.remove('t3', a.del('t3'));
  await failing;
  assert.deepEqual(a.log, ['add t2', 'del t3']);
});

test("B11: Ask again uses the question's own photo, never the box's", () => {
  const shot = { full: 'data:image/png;base64,AAA', thumb: 'data:image/jpeg;base64,BBB' };
  assert.deepEqual(retryOf({ q: 'Which one?', ...shot, hadShot: true }), { question: 'Which one?', shot });
  assert.deepEqual(retryOf({ q: 'Where is the cave?' }), { question: 'Where is the cave?', shot: null });
  assert.deepEqual(retryOf({ q: 'About your screenshot', ...shot, hadShot: true }), { question: '', shot });
  // The page was reloaded: the photo is gone, so it asks for it rather than sending the words alone.
  assert.deepEqual(retryOf({ q: 'Which one?', hadShot: true }), { missing: 'photo', question: 'Which one?' });
  assert.deepEqual(retryOf({ q: 'About your screenshot' }), { missing: 'photo', question: '' });
  assert.deepEqual(retryOf({ q: 'Voice message', voice: true, heard: 'where now' }), { question: 'where now', shot: null });
  assert.deepEqual(retryOf({ q: 'Voice message', voice: true }), { missing: 'words', question: '' });
});

test('B7: letting go of a recording stops the recorder and every microphone track, and marks it not to be sent', () => {
  const stopped: string[] = [];
  const rec: any = { r: { state: 'recording', stop: () => stopped.push('recorder') }, stream: { getTracks: () => [{ stop: () => stopped.push('track') }] } };
  releaseRecording(rec);
  assert.deepEqual(stopped, ['recorder', 'track']);
  assert.equal(rec.cancel, true);
  releaseRecording(null);
});
