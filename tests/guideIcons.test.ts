import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {approvedGame, selectGuideIcons, thumbnail, loadGuideIcons} from '../scripts/guides/guideIcons';
import {profileId} from '../itemLibrary';

const name="Hellrider's Pride";
const page={site:'bg3.wiki',title:name,url:"https://bg3.wiki/wiki/Hellrider's_Pride"};
const card={name,page,assetKind:'icon',credit:'© Larian Studios',pic:'a'.repeat(32),uuid:'10000000-1111-2222-3333-444444444444'};
const entry={id:profileId(name),card};

test('exact titles, normalized apostrophes, ranked items and legacy UUID imports',()=>{
  assert.equal(selectGuideIcons(approvedGame,["Hellrider’s Pride"],[],[entry]).size,1);
  assert.equal(selectGuideIcons(approvedGame,[],[{name,type:'item',fields:{rank:2}}],[{...entry,card:{...card,assetKind:undefined}}]).size,1);
  assert.equal(selectGuideIcons(approvedGame,[name+' +1'],[],[entry]).size,0);
  assert.equal(selectGuideIcons('elden-ring',[name],[],[entry]).size,0);
});
test('missing credit, changed title or URL, wrong document, screenshots and hidden cards stay absent',()=>{
  for(const change of [{credit:''},{page:{...page,url:page.url+'?x'}},{page:{...page,title:name+' II'}},
    {assetKind:'scene'},{picHidden:true},{uuid:''}]) {
    assert.equal(selectGuideIcons(approvedGame,[name],[],[{...entry,card:{...card,...change}}]).size,0);
  }
  assert.equal(selectGuideIcons(approvedGame,[name],[],[{...entry,id:'other'}]).size,0);
});
test('honor local takedowns and same-game conflicts even if the shared match is exact',()=>{
  const rec={name,type:'item',id:'local'};
  for(const other of [{picHidden:true},{...card,pic:'f'.repeat(32)}])
    assert.equal(selectGuideIcons(approvedGame,[name],[rec],[entry,{id:'local',card:other}]).size,0);
  assert.equal(selectGuideIcons(approvedGame,[name],[{...rec,status:'disputed'}],[entry]).size,0);
});
test('validate the article, original wiki image and content hash before decoding',async()=>{
  const bytes=await sharp({create:{width:200,height:180,channels:4,background:'#e7bf61'}}).webp().toBuffer();
  const icon={hash:createHash('sha256').update(bytes).digest('hex').slice(0,32),page:page.url};
  const pic={data:bytes.toString('base64'),mime:'image/webp',page:page.url,src:'https://bg3.wiki/w/images/b/b8/Gloves_Unfaded.png'};
  const out=await thumbnail(icon,pic);
  assert.ok(out);
  assert.equal((await sharp(out).metadata()).width,104);
  for(const change of [{data:'abc'},{mime:'text/html'},{src:'https://wrong.org/Gloves_Unfaded.png'},{page:'https://bg3.wiki/wiki/Map'}])
    assert.equal(await thumbnail(icon,{...pic,...change}),undefined);
});

test('separate articles can share a verified file, with one read and individual attribution',async()=>{
  const bytes=await sharp({create:{width:72,height:72,channels:4,background:'#020405'}}).webp().toBuffer();
  const hash=createHash('sha256').update(bytes).digest('hex').slice(0,32);
  const names=['First Key','Second Key'];
  const docs=names.map(title=>({id:profileId(title),data:()=>({...card,name:title,pic:hash,
    page:{...page,title,url:'https://bg3.wiki/wiki/'+title.replace(' ','_')}})}));
  let article=docs[1].data().page.url;
  const snap={docs,size:2};
  const chain:any={doc:()=>chain,collection:()=>chain,select:()=>chain,limit:()=>chain,get:async()=>snap,
    getAll:async(...refs:any[])=>{
      assert.equal(refs.length,1);
      return [{id:hash,data:()=>({data:bytes.toString('base64'),page:article,mime:'image/webp',
        src:'https://bg3.wiki/w/images/a/b7/Key_Unfaded.png'})}];
    }};
  const out=await loadGuideIcons(chain,approvedGame,names,[]);
  assert.equal(out.images.size,1);
  assert.equal(out.icons.get('first key')?.page,docs[0].data().page.url);
  assert.equal(out.icons.get('second key')?.page,article);
  article='https://bg3.wiki/wiki/Other';
  assert.equal((await loadGuideIcons(chain,approvedGame,names,[])).icons.size,0);
  snap.size=1201;
  assert.equal((await loadGuideIcons(chain,approvedGame,names,[])).icons.size,0);
});
