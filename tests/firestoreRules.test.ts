// Run: npm run test:sync   (or: npx tsx tests/firestoreRules.test.ts)
// Audit, Dec 21 2026: firestore.rules lists the few fields of an account's record the apps write, and nothing else gets
// through. (scripts/checkRules.ts runs the rules themselves, on Google's test service; it needs the owner's sign-in.)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r/g, '');
const rules = read('firestore.rules');
const users = rules.slice(rules.indexOf('match /users/{userId}'), rules.indexOf('match /playthrough/{game}'));
const allowed = [...(/function playerFields\(\) \{\s*return \[([^\]]*)\]/.exec(rules)?.[1] || '').matchAll(/'(\w+)'/g)].map((m) => m[1]);

assert.deepEqual([...allowed].sort(), ['deletedTabs', 'email', 'settings', 'tabs', 'updatedAt']);
assert.match(users, /allow update: if isOwner\(userId\)\s*&& request\.resource\.data\.diff\(resource\.data\)\.affectedKeys\(\)\.hasOnly\(playerFields\(\)\);/);
assert.match(users, /allow create: if isOwner\(userId\)\s*&& request\.resource\.data\.keys\(\)\.hasOnly\(playerFields\(\)/);
assert.match(users, /allow delete: if false;/);
assert.equal((users.match(/allow /g) || []).length, 4, 'one rule each for read, create, update and delete');
assert.doesNotMatch(rules, /hasAny/, 'a list of what is NOT allowed misses the next server field');

// What the apps write to the record: a field missing from the rules would stop sync for everyone.
let writes = 0;
for (const file of ['src/hooks/useCloudSync.ts', 'src/web/webCloud.ts', 'src/companion/bridge.ts']) {
  for (const m of read(file).matchAll(/mergeFields:\s*\[([^\]]*)\]/g)) {
    writes++;
    for (const f of m[1].matchAll(/'(\w+)'/g)) assert.ok(allowed.includes(f[1]), `${file} writes ${f[1]}`);
  }
}
assert.ok(writes >= 5, `found ${writes} of the apps' writes`);
console.log('PASS account record rules: only the fields the apps write, and all of those');
