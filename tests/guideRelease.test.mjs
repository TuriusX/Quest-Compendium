import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {root,marker,validate,pictures,sha,sync} from '../scripts/guides/illustrated/release.mjs';

const current=JSON.parse(fs.readFileSync(root+'/act1.json'));
const next={...current,book:current.book.slice(0,25)};
const old={...next,book:next.book.slice(0,24)};
assert.equal(next.book.at(-1).slug,'last-light-inn');
validate(old,next);
for (const change of [
  c=>c.book.splice(0,1),
  c=>c.book[0].name='Unexpected edit',
  c=>c.book.at(-1).steps[0].text.push('<b>unreviewed markup</b>'),
  c=>c.book.at(-1).steps[0].source='%3Ctag%3E',
  c=>c.book.at(-1).steps[0].choices.push(['unknown','Bad destination']),
  c=>c.book.at(-1).slug='../other',
  c=>c.book.at(-1).steps[0].anchor='no',
]) {
  const bad=structuredClone(next);
  change(bad);
  assert.throws(()=>validate(old,bad));
}
const json=Buffer.from(JSON.stringify(next)),commit='a'.repeat(40);
const plan={version:1,commit,catalog:sha(json),files:{}};
for (const file of pictures(next.book)) plan.files[file]=sha(fs.readFileSync(root+'/'+file));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'guide-release-'));
try {
  const file=path.join(tmp,'act1.json');
  fs.writeFileSync(file,JSON.stringify(old));
  for(const name of pictures(old.book)){
    fs.mkdirSync(path.dirname(path.join(tmp,name)),{recursive:true});
    fs.copyFileSync(root+'/'+name,path.join(tmp,name));
  }
  let tamper=true;
  async function read(url) {
    if(url==='audit-fixes/'+root+'/'+marker)return Buffer.from(JSON.stringify(plan));
    assert(url.startsWith(commit+'/'+root+'/'));
    const name=url.slice(commit.length+root.length+2);
    if(name==='act1.json')return json;
    assert(name.startsWith('assets/act1/last-light-inn/'));
    return tamper && name.endsWith('/hero.webp') ? Buffer.from('truncated') : fs.readFileSync(root+'/'+name);
  }
  await assert.rejects(sync(tmp,read));
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),old);
  tamper=false;
  assert.deepEqual(await sync(tmp,read),{commit,chapters:25,images:124});
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),next);
  await sync(tmp,read);
  plan.commit='../other';
  await assert.rejects(sync(tmp,read));
  console.log('PASS release from 24 to 25 chapters, repeat run, rejected invalid data and incomplete art');
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
