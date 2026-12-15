// Use from a clean, tested checkout. This only prepares the data pointer for a separate commit.
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {games,bg3} from './games.mjs';
import {root, marker, pictures, validate, sha, sync} from './release.mjs';
const git = (...args) => execFileSync('git',args,{maxBuffer:16_000_000});
assert(!git('status','--porcelain','--',root,'tests/illustratedGuide.test.ts','tests/guideRelease.test.mjs').length,'Commit the chapter and its tests first');
const commit = git('rev-parse','HEAD').toString().trim();
const last = JSON.parse(git('show',commit+':'+root+'/'+marker));
const plan={version:1,commit,editions:{}};
const read = file => git('show',commit+':'+root+'/'+file);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qc-stage-'));
let result;
try {
  for (const def of games) {
    const name=def.folder+'.json';
    const data=read(name), candidate=JSON.parse(data);
    const previous=def===bg3?last:last.editions?.[def.game];
    const base=previous?JSON.parse(git('show',last.commit+':'+root+'/'+name)):{book:[],aliases:{}};
    validate(base,candidate,def);
    const entry={catalog:sha(data),files:{}};
    if (def===bg3) Object.assign(plan,entry);
    else plan.editions[def.game]=entry;
    fs.writeFileSync(path.join(tmp,name), JSON.stringify(base));
    const before=new Set(pictures(base.book,def));
    const sizes=new Map();
    for (const file of pictures(candidate.book,def)) {
      const bytes=read(file);
      entry.files[file]=sha(bytes);
      if (!before.has(file)) {
        const chapter=path.dirname(file);
        sizes.set(chapter,(sizes.get(chapter)??0)+bytes.length);
        assert(sizes.get(chapter)<=1_048_576,'Compress artwork for '+chapter);
        continue;
      }
      assert.equal(entry.files[file],previous.files[file],file);
      const target=path.join(tmp,file);
      fs.mkdirSync(path.dirname(target),{recursive:true});
      fs.writeFileSync(target,bytes);
    }
  }
  // Rehearse the same transfer and decode every new image before producing a pointer.
  result=await sync(tmp, async (file,limit)=>{
    const bytes=file==='audit-fixes/'+root+'/'+marker ? Buffer.from(JSON.stringify(plan,null,2)+'\n') : read(file.slice(commit.length+root.length+2));
    assert(bytes.length<=limit,file);
    return bytes;
  });
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
execFileSync(process.execPath,['tests/guideRelease.test.mjs'],{stdio:'inherit'});
execFileSync(process.execPath,['--import','tsx','tests/illustratedGuide.test.ts'],{stdio:'inherit'});
execFileSync(process.execPath,['node_modules/typescript/bin/tsc','--noEmit'],{stdio:'inherit'});
fs.writeFileSync(path.join(root,marker),JSON.stringify(plan,null,2)+'\n');
console.log('Prepared',marker,commit,result.chapters,'chapters,',result.images,'images. Nothing pushed.');
