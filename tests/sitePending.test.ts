import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { afterPublish, markSitePending, readSiteState, settlePublish, sitePending } from '../scripts/pipeline/sitePending';

// Owner, Dec 14 2026: the flagship job no longer publishes the website; it marks it as needing publication, and the
// 9 a.m. pipeline run publishes it. The mark clears only after a successful Netlify deploy.

function memory() {
  const docs = new Map<string, any>();
  const db = {
    collection: (c: string) => ({
      doc: (d: string) => ({
        get: async () => ({ data: () => docs.get(`${c}/${d}`) }),
        set: async (v: any, o: { merge: boolean }) => { docs.set(`${c}/${d}`, o.merge ? { ...(docs.get(`${c}/${d}`) || {}), ...v } : v); },
      }),
    }),
  };
  return { db, docs };
}

test('a flagship change marks the website as needing publication', async () => {
  const { db, docs } = memory();
  assert.equal(sitePending(await readSiteState(db)), false);
  await markSitePending(db, 'flagship', 1000);
  assert.deepEqual(docs.get('system/editor'), { dirtyAt: 1000, dirtyBy: 'flagship' });
  assert.equal(sitePending(await readSiteState(db)), true);
});

test('the mark stays when the rebuild or the Netlify deploy failed', async () => {
  const { db } = memory();
  await markSitePending(db, 'flagship', 1000);
  const before = await readSiteState(db);
  assert.equal(await settlePublish(db, before, false), false);
  assert.equal(sitePending(await readSiteState(db)), true);
});

test('the mark clears after a successful Netlify deploy', async () => {
  const { db } = memory();
  await markSitePending(db, 'flagship', 1000);
  const before = await readSiteState(db);
  assert.equal(await settlePublish(db, before, true), true);
  assert.equal(sitePending(await readSiteState(db)), false);
});

test('a change marked while the site was being built stays pending for the next run', async () => {
  const { db } = memory();
  await markSitePending(db, 'flagship', 1000);
  const before = await readSiteState(db);
  await markSitePending(db, 'owner editor', 2000);
  await settlePublish(db, before, true);
  assert.equal(sitePending(await readSiteState(db)), true);
});

test('nothing pending: nothing written', () => {
  assert.equal(afterPublish({ dirtyAt: 5, publishedAt: 5 }, true), null);
  assert.equal(afterPublish({}, true), null);
  assert.equal(afterPublish(undefined, true), null);
});

test('flagship marks the site instead of publishing or deploying it', () => {
  const src = fs.readFileSync('scripts/guides/flagship.ts', 'utf8');
  assert.doesNotMatch(src, /deployToNetlify/);
  assert.doesNotMatch(src, /\[cli, 'scripts\/guides\/publish\.ts'/);
  const fn = src.slice(src.indexOf('async function publishSite()'));
  assert.match(fn.slice(0, fn.indexOf('\n}\n')), /markSitePending\(db\(\), 'flagship'\)/);
});

test('the pipeline publishes a pending site and clears the mark only after the deploy', () => {
  const src = fs.readFileSync('scripts/pipeline/run.ts', 'utf8');
  assert.match(src, /if \(sitePending\(siteState\)\) changed = true;/);
  assert.doesNotMatch(src, /set\(\{ publishedAt/);
  const deploy = src.indexOf("await deployToNetlify('Marketing_Website_Files'");
  const settle = src.indexOf('await settlePublish(db(), siteState, true)');
  assert.ok(deploy > 0 && settle > deploy, 'settlePublish comes after deployToNetlify');
  const manual = fs.readFileSync('scripts/pipeline/publishSite.ts', 'utf8');
  assert.ok(manual.indexOf('await settlePublish(') > manual.indexOf('await deployToNetlify('));
});
