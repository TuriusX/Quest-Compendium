// Audit T1 (Dec 14 2026): every tests/*.test.ts runs in `npm run test:sync`, each as its own process (some end with
// process.exit, and `tsx a.test.ts b.test.ts` runs only a, passing b to it as an argument).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('every test file runs, each on its own', () => {
  const script: string = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts['test:sync'];
  const runs = script.split('&&').map((s) => s.trim());
  const ran = new Set(runs.map((r) => r.match(/^npx -y tsx (tests\/[\w.-]+\.test\.ts)$/)?.[1]).filter(Boolean));
  const odd = runs.filter((r) => /\.test\.ts/.test(r) && !/^npx -y tsx tests\/[\w.-]+\.test\.ts$/.test(r));
  assert.deepEqual(odd, [], 'each test file in its own `npx -y tsx tests/x.test.ts`');
  const files = fs.readdirSync('tests').filter((f) => f.endsWith('.test.ts')).map((f) => `tests/${f}`);
  assert.deepEqual(files.filter((f) => !ran.has(f)), [], 'test files that never run');
});
