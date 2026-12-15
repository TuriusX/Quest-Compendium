// Use from a clean, tested checkout. This only prepares the data pointer for a separate commit.
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {root, marker, pictures, validate, sha} from './release.mjs';
const git = (...args) => execFileSync('git',args,{maxBuffer:16_000_000});
assert(!git('status','--porcelain','--',root+'/act1.json',root+'/assets/act1','tests/illustratedGuide.test.ts').length,'Commit the chapter and its tests first');
const commit = git('rev-parse','HEAD').toString().trim();
const json = git('show',commit+':'+root+'/act1.json');
const candidate = JSON.parse(json);
const original = JSON.parse(git('show','d8bb9b3f5d818133d2e56f108888108cec083973:'+root+'/act1.json'));
validate(original,candidate);
const files = {};
const blobs = rev => new Map(git('ls-tree','-r',rev,'--',root+'/assets/act1').toString().trim().split('\n').map(row=>{
  const [info,file]=row.split('\t');
  return [file,info.split(' ')[2]];
}));
const now=blobs(commit);
const previous=blobs('d8bb9b3f5d818133d2e56f108888108cec083973');
for (const name of pictures(candidate.book)) {
  const f = path.join(root,name);
  const content = fs.readFileSync(f);
  assert(now.has(root+'/'+name),name);
  files[name] = sha(content);
}
for(const name of pictures(original.book)) {
  assert.equal(now.get(root+'/'+name),previous.get(root+'/'+name),name);
}
execFileSync(process.execPath,['tests/guideRelease.test.mjs'],{stdio:'inherit'});
execFileSync(process.execPath,['--import','tsx','tests/illustratedGuide.test.ts'],{stdio:'inherit'});
execFileSync(process.execPath,['node_modules/typescript/bin/tsc','--noEmit'],{stdio:'inherit'});
fs.writeFileSync(path.join(root,marker),JSON.stringify({version:1,commit,catalog:sha(json),files},null,2)+'\n');
console.log('Prepared',marker,commit,candidate.book.length,'chapters,',Object.keys(files).length,'images. Nothing pushed.');
