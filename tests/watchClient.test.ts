// Audit A4 (Dec 14 2026): an answer the app stopped waiting for isn't charged. watchClient tells a connection that
// closed early (the app timed out) from one that closed after the reply was sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { watchClient } from '../answerStream';

const fakeRes = () => Object.assign(new EventEmitter(), { writableEnded: false });

test('the app closed the connection before the reply: gone', () => {
  const res = fakeRes();
  const gone = watchClient(res);
  assert.equal(gone(), false);
  res.emit('close');
  assert.equal(gone(), true);
});

test('the connection closed after the reply was sent: not gone', () => {
  const res = fakeRes();
  const gone = watchClient(res);
  res.writableEnded = true;
  res.emit('close');
  assert.equal(gone(), false);
});
