import { test } from 'node:test';
import assert from 'node:assert/strict';
import { steamGuideLinks } from '../scripts/guides/steamGuideLinks';

test('library links resolve by public Steam ID, never a guess from the name', () => {
  const game = {key:'elden-ring', game:'ELDEN RING', published:1, appId:1245620};
  const links=steamGuideLinks([game, game, {...game, key:'unpublished', published:0},
    {...game, key:'../draft'}, ...[NaN,0,-5,1.5,0x80000001,undefined].map(appId=>({...game,appId}))]);
  assert.deepEqual(links.redirects,['/go/steam/1245620 /guides/elden-ring/ 302']);
  assert.equal(links.collections.size,0);
});
test('shared listings offer only available titles in natural order', () => {
  const id=1328670;
  const {redirects,collections}=steamGuideLinks([2,1,3].map(i=>({key:'me-'+i,
    game:'Mass Effect '+i,appId:id,published:i===3?0:1,internal:'ignored'})));
  assert.deepEqual(redirects,[]);
  assert.deepEqual(collections.get(id),[{key:'me-1',game:'Mass Effect 1'},{key:'me-2',game:'Mass Effect 2'}]);
});
