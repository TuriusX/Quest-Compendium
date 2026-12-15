/** Read-only check from a fresh checkout. No owner cookies, project credentials or local snapshots. */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { illustratedGuide } from './index.ts';
import { catalog } from './catalog.ts';
import { editions } from './actOne.ts';

const pages = [
  ...catalog.map(e => [e.book.key, e.book.slug]),
  ...editions.flatMap(({def,routes})=>routes.book.map(c=>[def.game,c.slug])),
];
const normalize = (s: string) => s.replaceAll('\r\n', '\n');
async function get(file: string) {
  const response = await fetch('https://questcompendium.com/' + file, {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(25_000),
  });
  if (response.status !== 200) throw Error(file + ' returned ' + response.status);
  return response;
}

// These flags affect only the temporary render in this process.
for (const {def} of editions) process.env[def.flag]='1';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-live-'));
let verified = 0, assets = 0;
try {
  for (const [game, slug] of pages) {
    const id = game + '/' + slug;
    try {
      const base = 'guides/' + id + '/';
      const [data, page] = await Promise.all([get(base + 'page.json'), get(base)]);
      const { walkthrough } = await data.json();
      const html = normalize(await page.text());
      // The regular article can omit the checklist even when page.json has items.
      const expected = illustratedGuide(tmp, 'en', game, slug, walkthrough, html.includes('id="checklist"'), true);
      if (!expected) {
        if (html.includes('id="qc-illustrated"')) throw Error('unexpected overlay on changed source');
        console.warn(id, 'standard layout, review source and edition before publishing');
        continue;
      }
      if (!html.includes(normalize(expected))) throw Error('live edition missing or differs from checkout');
      const prefix = 'assets/illustrated/' + id + '/';
      const folder = path.join(tmp, prefix);
      const files = fs.readdirSync(folder);
      for (let i = 0; i < files.length; i += 4) {
        await Promise.all(files.slice(i, i + 4).map(async name => {
          const actual = Buffer.from(await (await get(prefix + name)).arrayBuffer());
          const local = fs.readFileSync(path.join(folder, name));
          const same = /\.(css|js)$/.test(name)
            ? normalize(actual.toString()) === normalize(local.toString()) : actual.equals(local);
          if (!same || !actual.length) throw Error(name + ' differs from checkout');
          assets++;
        }));
      }
      verified++;
    } catch (error) {
      console.error(id, error instanceof Error ? error.message : 'check failed');
    }
  }
} finally {
  fs.rmSync(tmp, {recursive: true, force: true});
}
console.log(verified + '/' + pages.length + ' live illustrated editions match, ' + assets + ' assets checked');
if (!pages.length || verified !== pages.length) process.exitCode = 1;
