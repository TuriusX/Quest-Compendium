// Audit A1 and A3 (Dec 14 2026): streamed answers get the output cap, and are counted once: from their own usage when
// complete, at their worst case when they fail to open or end without usage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countedStream, OUTPUT_CAP, worstCaseDollars, withOutputCap } from '../usage';

type Count = { model: string; dollars: number; searches: number };
const setup = (chunks: any[], opts: { openError?: Error; dropAfter?: number } = {}) => {
  const counted: Count[] = [];
  const sent: any[] = [];
  const call = countedStream(async (req) => {
    sent.push(req);
    if (opts.openError) throw opts.openError;
    return (async function* () {
      for (let i = 0; i < chunks.length; i++) {
        if (opts.dropAfter !== undefined && i === opts.dropAfter) throw new Error('stream dropped');
        yield chunks[i];
      }
    })();
  }, () => (model, dollars, searches) => counted.push({ model, dollars, searches }));
  return { call, counted, sent };
};
const drain = async (g: AsyncGenerator<any>) => { const out: any[] = []; for await (const c of g) out.push(c); return out; };
const done = { text: 'b', usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200 }, candidates: [{ groundingMetadata: { webSearchQueries: ['q1'] } }] };

test('A1: a streamed answer gets the output cap; an explicit limit (a quick reply) is kept', async () => {
  const { call, sent } = setup([done]);
  await drain(await call({ model: 'gemini-4-hydrogen', contents: [] }));
  await drain(await call({ model: 'gemini-3.1-pro-preview', contents: [] }));
  await drain(await call({ model: 'gemini-3.8-flash', contents: [], config: { maxOutputTokens: 600 } }));
  assert.deepEqual(sent.map((r) => r.config?.maxOutputTokens), [OUTPUT_CAP.default, OUTPUT_CAP.pro, 600]);
});

test('A3: a complete stream is counted once, from its own usage', async () => {
  const { call, counted } = setup([{ text: 'a' }, done]);
  const got = await drain(await call({ model: 'gemini-3.8-flash', contents: [] }));
  assert.equal(got.length, 2);
  assert.equal(counted.length, 1);
  assert.equal(counted[0].searches, 1);
  assert.ok(counted[0].dollars > 0 && counted[0].dollars < worstCaseDollars(withOutputCap({ model: 'gemini-3.8-flash', contents: [] })));
});

test('A3: a stream that drops after some text is counted at its worst case (plus the searches seen)', async () => {
  const req = { model: 'gemini-3.8-flash', contents: [] };
  const { call, counted } = setup([{ text: 'a', candidates: [{ groundingMetadata: { webSearchQueries: ['q1'] } }] }, done], { dropAfter: 1 });
  await assert.rejects(drain(await call(req)), /stream dropped/);
  assert.equal(counted.length, 1);
  assert.equal(counted[0].searches, 1);
  assert.ok(counted[0].dollars >= worstCaseDollars(withOutputCap(req)));
});

test('A3: a stream that fails to open is counted at its worst case only when it may have run', async () => {
  const req = { model: 'gemini-3.8-flash', contents: [] };
  const a = setup([], { openError: new Error('socket hang up') });
  await assert.rejects(a.call(req), /socket hang up/);
  assert.equal(a.counted.length, 1);
  assert.ok(a.counted[0].dollars > 0);
  const b = setup([], { openError: new Error('429 RESOURCE_EXHAUSTED') });
  await assert.rejects(b.call(req), /429/);
  assert.equal(b.counted.length, 0);
});
