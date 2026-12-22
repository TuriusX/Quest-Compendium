/**
 * Runs firestore.rules against Google's rules test service: what a player may and may not write to their own record.
 * Tests the file in this folder; it publishes nothing, reads and writes no player data, and costs nothing. Needs the
 * owner's Google sign-in (so it isn't part of the test suite; tests/firestoreRules.test.ts is).
 *
 *   npx tsx scripts/checkRules.ts
 */
import { readFileSync } from 'node:fs';
import { GoogleAuth } from 'google-auth-library';

const PROJECT = process.env.GOOGLE_CLOUD_PROJECT || 'quest-compendium-1bccf';
const has = { settings: { theme: 'a' }, tabs: [], updatedAt: 1, proQueriesAvailable: 3, searchDay: '2026-12-21', searchesToday: 9 };
const me = { uid: 'me', token: { email: 'me@example.com' } };
type Case = { name: string; allow: boolean; method: 'create' | 'update' | 'get' | 'delete'; after?: object; before?: object | null; auth?: object | null; path?: string };
const update = (name: string, allow: boolean, change: object, o: Partial<Case> = {}): Case => ({ name, allow, method: 'update', before: has, after: { ...has, ...change }, ...o });
const cases: Case[] = [
  update('sync games', true, { tabs: [{ id: 't' }], deletedTabs: { x: 1 }, updatedAt: 2 }),
  update('save settings', true, { settings: { theme: 'b' }, updatedAt: 2 }),
  update('the first upload after the server made the record', true, { email: 'me@example.com', settings: {}, tabs: [], updatedAt: 2 }),
  { name: 'start a new record', allow: true, method: 'create', before: null, after: { email: null, settings: {}, tabs: [], updatedAt: 1 } },
  { name: 'read my record', allow: true, method: 'get', before: has },
  update('give myself Premium (premiumGrant)', false, { premiumGrant: true }),
  update('give myself Premium (isPremium)', false, { isPremium: true }),
  update('clear my search count', false, { searchesToday: 0 }),
  update('take the free trial again', false, { trialUsed: false }),
  update('hide a grant among my games', false, { tabs: [{ id: 't' }], premiumGrant: true }),
  update('any field added later', false, { someNewServerField: 1 }),
  update('write someone else\'s record', false, { tabs: [] , updatedAt: 3 }, { auth: { uid: 'other', token: {} } }),
  update('write signed out', false, { updatedAt: 3 }, { auth: null }),
  { name: 'start a record with a grant', allow: false, method: 'create', before: null, after: { settings: {}, premiumGrant: true } },
  { name: 'start a record as Premium', allow: false, method: 'create', before: null, after: { settings: {}, isPremium: true } },
  { name: 'delete my record (it would reset the counts)', allow: false, method: 'delete', before: has },
  { name: 'read my playthrough notes', allow: true, method: 'get', before: { entries: [] }, path: 'users/me/playthrough/g' },
  // Not open: the experimental game spaces (as in the live rules), and the server's own counts.
  { name: 'read a game space', allow: false, method: 'get', before: { a: 1 }, path: 'users/me/games/g' },
  { name: 'write a game space', allow: false, method: 'create', before: null, after: { a: 1 }, path: 'users/me/games/g' },
  { name: 'write a playthrough of one', allow: false, method: 'create', before: null, after: { a: 1 }, path: 'users/me/games/g/playthroughs/p' },
  { name: 'read my speech count', allow: false, method: 'get', before: { chars: 9 }, path: 'speechDays/2026-12-21/accounts/me' },
  { name: 'clear my speech count', allow: false, method: 'update', before: { chars: 9 }, after: { chars: 0 }, path: 'speechDays/2026-12-21/accounts/me' },
];
const testCases = cases.map((c) => {
  const path = `/databases/(default)/documents/${c.path || 'users/me'}`;
  const auth = c.auth === undefined ? me : c.auth;
  return {
    expectation: c.allow ? 'ALLOW' : 'DENY',
    request: { path, method: c.method, time: new Date(0).toISOString(), ...(auth ? { auth } : {}), ...(c.after ? { resource: { data: c.after } } : {}) },
    ...(c.before ? { resource: { data: c.before } } : {}),
  };
});
const client = await new GoogleAuth({ scopes: 'https://www.googleapis.com/auth/cloud-platform' }).getClient();
const r: any = await client.request({
  url: `https://firebaserules.googleapis.com/v1/projects/${PROJECT}:test`, method: 'POST', headers: { 'x-goog-user-project': PROJECT },
  data: { source: { files: [{ name: 'firestore.rules', content: readFileSync(process.argv[2] || 'firestore.rules', 'utf8') }] }, testSuite: { testCases } },
});
for (const i of r.data.issues || []) console.log(`${i.severity} line ${i.sourcePosition?.line}: ${i.description}`);
(r.data.testResults || []).forEach((t: any, i: number) => {
  const ok = t.state === 'SUCCESS';
  if (!ok) process.exitCode = 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${cases[i].allow ? 'may' : 'may not'}: ${cases[i].name}${ok ? '' : `   ${(t.debugMessages || []).join(' ').slice(0, 160)}`}`);
});
if ((r.data.testResults || []).length !== cases.length) { console.log('The service did not answer every case.'); process.exitCode = 1; }
