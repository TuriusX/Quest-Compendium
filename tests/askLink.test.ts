// The website's "Sign in for more" link into the app (Codex's review, Dec 14 2026): the game, page and question as their
// own parameters, so a game name with ": " in it is kept whole; links in the old one-text form still work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askLinkText, parseAskLink } from '../src/web/askLink';

const qs = (s: string) => new URLSearchParams(s);
const link = (game: string, page: string, ask: string) => qs(`from=site&game=${encodeURIComponent(game)}${page ? `&page=${encodeURIComponent(page)}` : ''}&ask=${encodeURIComponent(ask)}`);

test('new links: a game named with a colon stays whole, and so does a question with one', () => {
  assert.deepEqual(parseAskLink(link('Batman: Arkham Knight', 'Example', 'Where next?')), { game: 'Batman: Arkham Knight', question: 'Where next?', page: 'Example' });
  assert.deepEqual(parseAskLink(link('Clair Obscur: Expedition 33', '', 'Best build: Maelle or Lune?')), { game: 'Clair Obscur: Expedition 33', question: 'Best build: Maelle or Lune?' });
  assert.equal(parseAskLink(link('Elden Ring', '', '')), null);
});

test('old links (a page published before): the "(Page): " marks where the question starts', () => {
  assert.deepEqual(parseAskLink(qs('ask=' + encodeURIComponent('Batman: Arkham Knight (Example): Where next?'))), { game: 'Batman: Arkham Knight', question: 'Where next?', page: 'Example' });
  assert.deepEqual(parseAskLink(qs('ask=' + encodeURIComponent('Persona 5 (Royal) (Palace): Where is the key?'))), { game: 'Persona 5 (Royal)', question: 'Where is the key?', page: 'Palace' });
  // Without a page: as before, the first ": ".
  assert.deepEqual(parseAskLink(qs('ask=' + encodeURIComponent('Elden Ring: Where is Renna?'))), { game: 'Elden Ring', question: 'Where is Renna?' });
  assert.equal(parseAskLink(qs('ask=just%20words')), null);
});

test("the old app's question box gets the question with its game, as before", () => {
  assert.equal(askLinkText(link('Batman: Arkham Knight', 'Example', 'Where next?')), 'Batman: Arkham Knight (Example): Where next?');
  assert.equal(askLinkText(link('Elden Ring', 'Elden Ring', 'Where next?')), 'Elden Ring: Where next?');
  assert.equal(askLinkText(qs('ask=just%20words')), 'just words');
});
