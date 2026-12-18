// Run: npm run test:sync   (or: npx tsx tests/homeApp.test.ts)
import assert from "node:assert/strict";
import fs from "node:fs";
import {frontPage} from '../scripts/guides/front';
import {guideActions} from '../scripts/guides/front/demo';
import {copy} from '../scripts/guides/front/copy';
import { pickExample, homeTryLink, homeAppBlock, HOME_APP_JS } from "../scripts/guides/homeApp";
import { GUIDE_UI_EN } from "../scripts/guides/guide-ui";
import { GENERATED } from "../scripts/guides/guide-ui.generated";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

test("only the example questions that fit: a game shows what its guide really has", () => {
  const all = pickExample({ hasAchievements: true, missablesByArea: [{ name: "Ravaged Beach", n: 2 }, { name: "Emerald Grove", n: 9 }], sectionNames: ["Classes (facts only)"] });
  assert.deepEqual(all, { p: "Emerald Grove", a: 1, b: 1 });
  assert.deepEqual(pickExample({ hasAchievements: true, missablesByArea: [{ name: "A", n: 3 }], sectionNames: ["Characters", "Locations"] }), { p: "A", a: 1 });
  assert.deepEqual(pickExample({ missablesByArea: [{ name: "A", n: 0 }], sectionNames: [] }), {});
  assert.deepEqual(pickExample({ missablesByArea: [], sectionNames: ["Weapons"] }), { b: 1 });
});

const T = Object.fromEntries(Object.keys(GUIDE_UI_EN).filter((k) => k.startsWith("home")).map((k) => [k[4].toLowerCase() + k.slice(5), GUIDE_UI_EN[k]]));

test("every word the script asks for exists, in English and in every language", () => {
  const used = [...new Set([...HOME_APP_JS.matchAll(/\bT\.([a-zA-Z0-9]+)/g)].map((m) => m[1]))];
  const camel = (k: string) => `home${k[0].toUpperCase()}${k.slice(1)}`;
  for (const k of used) assert.ok(T[k], `no English word for ${k}`);
  for (const [lang, words] of Object.entries(GENERATED)) for (const k of used) assert.ok(words[camel(k)], `${lang} has no ${camel(k)}`);
});

test("a translation keeps the placeholders its English has", () => {
  for (const [lang, words] of Object.entries(GENERATED)) {
    for (const k of Object.keys(GUIDE_UI_EN).filter((x) => x.startsWith("home"))) {
      for (const m of GUIDE_UI_EN[k].matchAll(/\{[a-z]+\}/g)) assert.ok(words[k]?.includes(m[0]), `${lang} ${k} lost ${m[0]}`);
    }
  }
});

test("the screenshot line is the agreed wording; the block is the app alone: the logo stays in the hero", () => {
  assert.equal(GUIDE_UI_EN.homeKept, "We don't keep your screenshot.");
  const b = homeAppBlock({ api: "https://x", lang: "en", T, tiles: [{ key: "g", name: 'A "quoted" <game>', art: "a.jpg" }], up: "" });
  assert.doesNotMatch(b, /logo\.svg|qa-logo/);
  assert.equal(homeTryLink("Try <now> ↓"), '<a href="#qc-app" class="qa-try">Try &lt;now> ↓</a>');
  assert.match(b, /id="qc-app"/);
  assert.doesNotMatch(b, /<game>/);
  assert.match(b, /assets\/home-app\.js/);
});

test("answers reach the page as text, never as markup", () => {
  assert.doesNotMatch(HOME_APP_JS, /innerHTML\s*=\s*[^;]*answer/);
  assert.match(HOME_APP_JS, /a\.el\.textContent=a\.text/);
  assert.match(HOME_APP_JS, /class:'qa-a'[^)]*text:a\.text/);
});

test("the question is kept across a redirect, and the script is valid", () => {
  assert.match(HOME_APP_JS, /qc-before-redirect/);
  assert.match(HOME_APP_JS, /qc-home-pending/);
  new Function(HOME_APP_JS);
});

test('all localized homepages retain the publishing markers, fallback and entry points across rebuilds',()=>{
  assert.equal(Object.keys(copy).length,9);
  for(const code of Object.keys(copy)){
    const src=fs.readFileSync('Marketing_Website_Files/'+(code==='en'?'':code+'/')+'index.html','utf8');
    const apply=(s:string)=>frontPage(s,code);
    const page=apply(src);
    assert.equal(page.split('id="qc-trial"').length,2);
    assert.equal(page.split('data-deck-install').length,2,code+' DeckyHub entry');
    const trial=page.split('<!-- QC-DEMO:START -->')[1].split('<!-- QC-DEMO:END -->')[0];
    assert(!/\bask=|<form|<script|<img src=/.test(trial));
    assert(trial.includes('data-scene="bg3"') && trial.includes('data-scene="elden"'));
    for(const [game,demo] of [['Elden Ring','elden'],['Baldur’s Gate 3','bg3'],['Hades','']]){
      const actions=guideActions(code,'../../../',game);
      assert.equal(actions.includes('#demo-'),Boolean(demo));
      if(demo) assert(actions.includes('../../../'+(code==='en'?'':code+'/')+'?from=guide#demo-'+demo));
      assert(!actions.includes('ask=') && actions.includes('steam-deck/?from=guide') && actions.includes('9NN4DDKMD1X3'));
    }
    assert.equal(page.split('id="tower"').length,2,code+" one Q crest");
    assert.match(page, /class="wordmark" href="#top" aria-label="Quest Compendium"/);
    assert(page.includes('id="skyGlow"') && page.includes('fill="url(#metal)"'),code+" full-color artwork");
    const previous=page.replace(/<a class="wordmark"[^>]*>[\s\S]*?<\/a>/,
      '<a class="wordmark" href="#top"><svg class="crest"></svg><span>Quest Compendium</span></a>');
    assert.equal(apply(previous),page,code+" update an existing header");
    if(code==="en") assert.doesNotMatch(page,/\b(?:quick|full) (?:and |or )?(?:quick|full|answers?|tab)\b|during the beta/i);
    assert.equal(apply(page),page);
    assert.equal((page.match(/<h1\b/g)||[]).length,1);
    for(const id of ['download','steam-deck','pricing','faq','features','guide-in-app','guides','whats-new'])
      assert.equal(page.split('id="'+id+'"').length,2,code+' '+id);
    for(const slot of ['LANGS','HOMEAPP','HOMETRY','GUIDES','ACCOUNT','HREFLANG'])
      for(const loc of ['START','END'])assert.equal(page.split('<!-- QC-'+slot+':'+loc+' -->').length,2);
    for(const url of ['apps.microsoft.com/','Setup.exe','steam-deck/','?from=home'])
      assert(page.includes(url));
    const on=apply(page.replace(/<!-- QC-HOMETRY:START -->[\s\S]*?<!-- QC-HOMETRY:END -->/,
      '<!-- QC-HOMETRY:START -->'+homeTryLink('Try')+'<!-- QC-HOMETRY:END -->'));
    const restored=apply(on.replace('<!-- QC-HOMEAPP:START -->','<!-- QC-HOMEAPP:START --><form id="qc-app"><script src="assets/home-app.js"></script></form>'));
    assert.equal(restored,page);
    assert(!/qc-app|home-app[.]js|class="front-web"/.test(page));
    assert(page.includes('class="front-install" href="#download"'));
    assert(page.includes('windows-limgrave.webp') && page.includes('data-platform="deck"'));
    const installer=page.split('id="steam-deck"')[1].split('</div>')[0];
    assert(!installer.includes('<details') && installer.includes('data-install-copy'));
    assert.equal(installer.split('quest-compendium-decky.zip').length,2);
    assert.equal(apply(on),on);
    assert(!on.includes('undefined'));
  }
});

console.log(`\n${passed} tests passed`);
process.exit(process.exitCode || 0);
