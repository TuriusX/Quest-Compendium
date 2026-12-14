// Audit B10 (Dec 14 2026): the website's "Continue where you left off" cards link to the guide in the page's language
// only when the game has one there; otherwise to the English guide (before: a page that didn't exist).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MINE_HREF_JS } from '../scripts/guides/continueLink';

const mineHref = new Function(`${MINE_HREF_JS}; return mineHref;`)() as (lp: string, lang: string, game: { key: string; langs?: string[] }, slug: string) => string;
const bg3 = { key: 'baldur-s-gate-3', langs: ['en', 'es', 'pt'] };
const ow = { key: 'outer-wilds', langs: ['en'] };

test("B10: a guide the language has: that language's page", () => {
  assert.equal(mineHref('/es/', 'es', bg3, 'emerald-grove'), '/es/guides/baldur-s-gate-3/emerald-grove/');
  assert.equal(mineHref('/es/', 'es', bg3, ''), '/es/guides/baldur-s-gate-3/');
});

test("B10: a guide the language doesn't have: the English page, never a missing one", () => {
  assert.equal(mineHref('/es/', 'es', ow, 'timber-hearth'), '/guides/outer-wilds/timber-hearth/');
  assert.equal(mineHref('/de/', 'de', bg3, ''), '/guides/baldur-s-gate-3/');
  assert.equal(mineHref('/ru/', 'ru', { key: 'x' }, ''), '/guides/x/', 'an index entry without languages');
});

test('B10: English pages are unchanged', () => {
  assert.equal(mineHref('/', 'en', bg3, 'emerald-grove'), '/guides/baldur-s-gate-3/emerald-grove/');
});
