import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configuredWiki, directoryCandidate} from '../scripts/guides/communityDirectory';
import sites from '../scripts/guides/communityDirectory.json';
import {communityWikisFor} from '../scripts/guides/suggestImages';

test('one unambiguous candidate per key, retain destination paths and namespaces',()=>{
  const keys=sites.flatMap(s=>s.keys);
  assert.equal(keys.length,25);
  assert.equal(new Set(keys).size,keys.length);
  for(const key of keys) assert.ok(directoryCandidate(key));
  assert.equal(directoryCandidate('starfield')?.wiki.page,'https://starfieldwiki.net/wiki/Starfield:');
  assert.equal(directoryCandidate('kingdom-hearts-final-mix')?.wiki.page,'https://www.khwiki.com/');
  assert.equal(directoryCandidate('undertale')?.wiki.page,'https://undertale.wiki/w/');
  assert.equal(directoryCandidate('starfield-2'),undefined);
  assert.equal(directoryCandidate('constructor'),undefined);
});
test('opt-in by exact key only, hold franchise mappings and respect cached decisions',async()=>{
  assert.equal(configuredWiki('undertale','*'),undefined);
  assert.equal(configuredWiki('undertale',''),undefined);
  assert.equal(configuredWiki('fallout-4','fallout-4'),undefined);
  const old=process.env.QC_COMMUNITY_DIRECTORY;
  try {
    process.env.QC_COMMUNITY_DIRECTORY='starfield, undertale';
    assert.deepEqual(await communityWikisFor('undertale','Undertale',{community:[]}),[]);
    const existing=[{site:'example.org',page:'https://example.org/'}];
    assert.equal(await communityWikisFor('undertale','Undertale',{community:existing}),existing);
    assert.deepEqual(await communityWikisFor('undertale','Undertale',{}),[{site:'undertale.wiki',page:'https://undertale.wiki/w/'}]);
  } finally {
    if(old===undefined) delete process.env.QC_COMMUNITY_DIRECTORY;
    else process.env.QC_COMMUNITY_DIRECTORY=old;
  }
});
