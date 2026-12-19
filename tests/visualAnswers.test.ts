// Run: npm run test:sync   (or: npx tsx tests/visualAnswers.test.ts)
import assert from "node:assert/strict";
import { shortCount, pickStart, visualKeys, mapStore, visualFor, visualId, sameGameName, RULES_V, linksInText, wherePictures, secondSearch, YouTubeQuotaOut } from "../visualAnswer";
import { statKind, pacificDay, visualStatsLine, isStandInQuestion } from "../visualServer";
import { wikiPicture } from "../visualAnswer";
import { checkedArt } from "../itemArtwork";
import sharp from 'sharp';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

// A stand-in model: replies with the next JSON in the list (no AI is called).
const fakeAi = (...replies: any[]) => ({ calls: 0, models: { generateContent: async function (this: any) { return { text: JSON.stringify(replies.shift() ?? {}) }; } } });

await test("a game with no wiki can recover isolated art from a named gallery, never a map or wrong label",async()=>{
  const old=globalThis.fetch,article="https://example.org/article";
  const bytes=await sharp({create:{width:720,height:450,channels:3,background:'black'}}).png().toBuffer();
  const calls:string[]=[];
  try {
    globalThis.fetch=async url=>{
      calls.push(String(url));
      if(String(url)===article)return new Response('<img src="/map.jpg"><img data-src="/key.webp" alt="Check-in Key">');
      assert.equal(String(url),"https://example.org/key.webp");
      return new Response(new Uint8Array(bytes));
    };
    const run=(label:string,what='The item prompt')=>wikiPicture(fakeAi({page:article},
      {ok:true,confidence:'high',assetKind:'scene',itemBox:[300,440,450,550],label,what}),
      {d:0},{},'Example','Find the key','Check-in Key',[],true,true,true,'Store');
    const pic=await run('CHECKIN KEY');
    assert.ok(checkedArt.get(pic)?.box);
    assert.equal(JSON.stringify(pic).includes('bytes'),false);
    assert.deepEqual(calls,[article,"https://example.org/key.webp"]);
    assert.equal(await run('Another Key'),null);
    assert.equal(checkedArt.has(await run('CHECKIN KEY','A map')),false);
  } finally {globalThis.fetch=old;}
});

await test("source-quality numbers for the ranking prompt are short (owner, Nov 14 2026: no cheese filter; best match wins)", () => {
  assert.equal(shortCount(1234567), "1.2M");
  assert.equal(shortCount(34567), "35K");
  assert.equal(shortCount(812), "812");
});

await test("the question's own game wins over the compendium's (owner, Nov 14 2026: the Nagakiba asked from a BG3 compendium)", async () => {
  assert.equal(sameGameName("ELDEN RING", "Elden Ring"), true);
  assert.equal(sameGameName("The Witcher 3: Wild Hunt - Complete Edition", "Witcher 3"), true);
  assert.equal(sameGameName("Elden Ring", "Baldur's Gate 3"), false);
  const looked: string[] = [];
  const m = new Map();
  // "Picture" so no search runs; the saved keys show which game's guide it used.
  const r = await visualFor(fakeAi({ game: "Elden Ring", kind: "picture", confidence: "high", subject: "Nagakiba" }) as any, {
    game: "Baldur's Gate 3", gameKey: "baldur-s-gate-3", question: "how do I get the Nagakiba in Elden Ring", answer: "...", youtubeKey: "k", wiki: {},
    store: mapStore(m), otherGame: async (name) => { looked.push(name); return { gameKey: "elden-ring", wiki: {} }; },
  }).catch((e) => ({ error: e })) as any;
  assert.deepEqual(looked, ["Elden Ring"]);
  assert.ok([...m.keys()].every((k: string) => k.startsWith("elden-ring|")), [...m.keys()].join(", "));
  assert.equal(r.game, "Elden Ring");
});

await test("a screenshot-only question takes its topic from the answer, and its saved key is that topic, not the stand-in text (owner, Nov 14 2026)", async () => {
  assert.equal(isStandInQuestion("Please analyze this game screenshot and give helpful tips, secrets, or my current objectives."), true);
  assert.equal(isStandInQuestion("Bitte analysiere diesen Screenshot und gib mir nützliche Tipps, Geheimnisse oder meine aktuellen Ziele."), true);
  assert.equal(isStandInQuestion("Voice message"), true);
  assert.equal(isStandInQuestion("how do I get the Nagakiba"), false);
  const m = new Map();
  const r = await visualFor(fakeAi({ question: "How do I beat Margit, the Fell Omen?", game: "Elden Ring", kind: "picture", confidence: "high", subject: "Margit, the Fell Omen" }) as any, {
    game: "Elden Ring", gameKey: "elden-ring", question: "Please analyze this game screenshot and give helpful tips, secrets, or my current objectives.",
    answer: "Margit is weak to bleed...", youtubeKey: "k", wiki: {}, store: mapStore(m), shotOnly: true,
  });
  assert.ok(r.steps.some((s) => s.includes('meant "How do I beat Margit, the Fell Omen?"')), r.steps.join(" / "));
  assert.ok([...m.keys()].some((k: string) => k.includes("q how do i beat margit")) && ![...m.keys()].some((k: string) => k.includes("analyze")), [...m.keys()].join(", "));
  // General tips with no one main thing: nothing, and nothing saved.
  const none = await visualFor(fakeAi({ question: "", kind: "video", confidence: "high", search: "x" }) as any, {
    game: "Elden Ring", gameKey: "elden-ring", question: "Voice message", answer: "Some general tips...", youtubeKey: "k", wiki: {}, store: mapStore(), shotOnly: true,
  });
  assert.equal(none.visual.kind, "none");
  assert.equal(none.keys.length, 0);
});

await test("a question about one named thing looks for its picture and wiki page, saved under its own key (owner, Nov 14 2026: \"Give me a description of the Nagakiba\")", async () => {
  const m = new Map();
  const r = await visualFor(fakeAi({ game: "Elden Ring", kind: "thing", confidence: "high", subject: "Nagakiba" }) as any, {
    game: "Elden Ring", gameKey: "elden-ring", question: "Give me a description of the Nagakiba", answer: "...", youtubeKey: "k", wiki: {}, store: mapStore(m),
  });
  assert.ok(r.steps.some((s) => s.startsWith("choose: thing")), r.steps.join(" / "));
  assert.ok(r.steps.includes("wiki page: none found"), r.steps.join(" / "));
  assert.equal(r.visual.kind, "none"); // no wiki known for it here: nothing to show
  assert.ok([...m.keys()].some((k: string) => k.includes(`${RULES_V} thing nagakiba`)), [...m.keys()].join(", "));
  // A wiki page alone counts as shown in /stats.
  assert.equal(statKind({ kind: "link", page: { url: "u", title: "Aerondight", site: "Fextralife" }, why: "" }), "link");
  const line = visualStatsLine({ days: [{ answers: 2, shown_link: 1, shown_none: 1 }], searchesToday: 0, searchLimit: 100 }, "today");
  assert.match(line, /2 answer\(s\) looked at, 1 got one \(50%\)/);
  assert.match(line, /wiki page only 1/);
});

await test("start time: a chapter when the watched moment falls inside it, else the watched moment", () => {
  assert.equal(pickStart(257, 350), 257); // BG3: the chapter that contains the button
  assert.equal(pickStart(206, 42), 42);   // Malenia: the watched start comes before that chapter
  assert.equal(pickStart(0, 98), 98);     // no chapters: where watching found it
  assert.equal(pickStart(60, 400), 400);  // far past the chapter: not that chapter
  assert.equal(pickStart(0, 0), 0);
});

await test("saved results are keyed by the question and the topic; the same thing asked again costs no search", async () => {
  const store = mapStore();
  const video = { kind: "video" as const, videoId: "abc", title: "t", channel: "c", seconds: 60, start: 0, why: "", thumb: "" };
  await store.set(visualKeys("elden-ring", "how do I beat Malenia?", "another answer", {kind:"video",subject:"Malenia, Blade of Miquella",place:"",search:"x"}), video);
  let searched = 0;
  const r = await visualFor(fakeAi({ kind: "video", confidence: "high", subject: "Malenia, Blade of Miquella", search: "x" }) as any, {
    game: "Elden Ring", gameKey: "elden-ring", question: "Malenia tips?", answer: "...", youtubeKey: "k", wiki: {}, store,
    beforeSearch: async () => { searched++; },
  });
  assert.equal(r.cached, true);
  assert.equal(visualId(r.visual), "abc");
  assert.equal(searched, 0);
});

const route = {kind:'video' as const, confidence:'high', route:true, place:"Garth's Pharmacy", subject:'Underpass', step:'Collect the key', search:'Silver Pines Underpass'};
const nav = {game:'Silver Pines', gameKey:'silver-pines', question:'What should I do next?', answer:'Pick up the key.', youtubeKey:'k', wiki:{}};
await test("both saved aliases respect the start, objective and unknown location", async () => {
  const store = mapStore();
  const keys = (c: typeof route, answer = nav.answer) => visualKeys(nav.gameKey, nav.question, answer, c);
  await store.set(keys(route), {kind:'video',videoId:'abc',title:'t',channel:'c',seconds:60,start:2,why:'',thumb:''});
  for (const c of [route,{...route,place:'General Store'},{...route,step:'Unlock the gate'}]) {
    const r = await visualFor(fakeAi(c) as any,{...nav,store,beforeSearch:async()=>{throw new YouTubeQuotaOut('offline')}});
    assert.equal(r.cached, c === route);
    if (c !== route) assert.equal(r.quotaOut,true);
  }
  assert.ok(keys({...route,place:'門'}).every(k=>!keys({...route,place:'塔'}).includes(k)));
  const unknown = {...route,place:''};
  assert.ok(keys(unknown).every(k=>!keys(unknown,'Leave the store').includes(k)));
});

await test("a short clip from the wrong room fails, the verified timestamp wins, no unwatched alternatives", async () => {
  const old = globalThis.fetch;
  const ids = ['wrong','right','other'];
  try {
    globalThis.fetch = async url => Response.json({items:String(url).includes('/search?')
      ? ids.map(videoId=>({id:{videoId}}))
      : ids.map(id=>({id,contentDetails:{duration:'PT2M'},snippet:{title:id}}))});
    const ranked = {picks:ids.map((_,i)=>({n:i+1,confidence:'high',start:10}))};
    const watch = {shows:true,complete:true,start:42};
    const r = await visualFor(fakeAi(route,ranked,{...watch,matchesStartAndStep:false},{...watch,matchesStartAndStep:true}) as any,nav);
    assert.equal(r.visual.kind,'video');
    if (r.visual.kind === 'video') {
      assert.equal(r.visual.videoId,'right');
      assert.equal(r.visual.start,42);
      assert.deepEqual(r.visual.alts,[]);
    }
  } finally {globalThis.fetch=old;}
});

await test("a watched route advances past a completed pickup and retains late chapter names", async()=>{
  const original=globalThis.fetch;
  const prompts:string[]=[];
  const focus={place:"Old Mill",actions:["Take the brass cog","Repair the lift"],completed:["Unlock the mill"],item:"Brass Cog"};
  const results=[{...route,place:'Lift',search:'Example mill cog',game:'Example'},
    {picks:[{n:1,start:1,confidence:'high'}]},
    {shows:true,complete:true,matchesStartAndStep:true,start:45,offsets:[{index:1,verified:true,start:82}]}];
  const ai={models:{generateContent:async(args:any)=>{
    prompts.push(JSON.stringify(args.contents));
    return {text:JSON.stringify(results.shift())};
  }}};
  try {
    globalThis.fetch=async url=>Response.json({items:String(url).includes('/search?') ?
      [{id:{videoId:'lift'}}] : [{id:'lift',contentDetails:{duration:'PT2M'},snippet:{
        title:'Example | Route to the castle',description:'Credits '.repeat(240)+'\n0:42 Old Mill - Brass Cog\n1:20 Lift'}}]});
    const r=await visualFor(ai as any,{...nav,game:'Example',gameKey:'example',focus,answer:'Take the brass cog and repair the lift.'});
    assert.equal(r.visual.kind,'video');
    if(r.visual.kind==='video')assert.deepEqual(r.visual.actionStarts,{0:45,1:82});
    assert.match(prompts[0],/Unlock the mill/);
    assert.match(prompts[1],/0:42 Old Mill/);
    assert.match(prompts[2],/from Old Mill/);
    assert.match(prompts[2],/Repair the lift/);
    const keys=(completed:string[])=>visualKeys('example','what now?','Next',{...route,focus:{...focus,completed}});
    assert.ok(keys([]).every(k=>!keys(['Collected cog']).includes(k)));
    assert.doesNotMatch(keys(['Collected cog']).join(' '),/collected cog/i);
  } finally {globalThis.fetch=original;}
});

await test("lore, builds and anything the model isn't highly sure of get nothing, and nothing is saved", async () => {
  const store = mapStore();
  for (const reply of [{ kind: "none", confidence: "high" }, { kind: "video", confidence: "medium", search: "x" }]) {
    const r = await visualFor(fakeAi(reply) as any, { game: "G", gameKey: "g", question: "Who are the Crones?", answer: "...", youtubeKey: "k", wiki: {}, store });
    assert.equal(r.visual.kind, "none");
    assert.equal(r.keys.length, 0);
  }
});

await test("the day's YouTube searches used up: no video, and nothing saved (looked for again later)", async () => {
  const m = new Map();
  const r = await visualFor(fakeAi({ kind: "video", confidence: "high", subject: "Path of Pain", search: "Hollow Knight Path of Pain" }) as any, {
    game: "Hollow Knight", gameKey: "hollow-knight", question: "How do I get through the Path of Pain?", answer: "...", youtubeKey: "k", wiki: {},
    store: mapStore(m), beforeSearch: async () => { const { YouTubeQuotaOut } = await import("../visualAnswer"); throw new YouTubeQuotaOut("used up"); },
  });
  assert.equal(r.visual.kind, "none");
  assert.equal(r.quotaOut, true);
  assert.equal(m.size, 0);
});

await test("/stats kinds and the YouTube day", () => {
  assert.equal(statKind({ kind: "picture", source: "ours", url: "u", alt: "", why: "" }), "ours");
  assert.equal(statKind({ kind: "picture", source: "wiki", url: "u", alt: "", why: "" }), "wiki");
  assert.equal(statKind({ kind: "none", why: "" }), "none");
  // 07:30 UTC on Nov 15 is still Nov 14 in California (YouTube's quota day).
  assert.equal(pacificDay(Date.parse("2026-11-15T07:30:00Z")), "2026-11-14");
});

await test("/stats: visuals by kind, cost per answer, plays and today's YouTube searches", () => {
  const line = visualStatsLine({ days: [
    { answers: 6, shown_video: 2, shown_ours: 1, shown_wiki: 1, shown_none: 2, cached: 1, cost: 0.05, played: 2, opened: 1, wrong: 0 },
    { answers: 4, shown_video: 1, shown_none: 3, cost: 0.01, quotaOut: 2 },
  ], searchesToday: 37, searchLimit: 100 }, "last 7 days");
  assert.match(line, /10 answer\(s\) looked at, 5 got one \(50%\)/);
  assert.match(line, /Video 3 · our picture 1 · wiki picture 1 · nothing 5 · saved one reused 1/);
  assert.match(line, /Cost: \$0\.06 \(\$0\.0060 per answer\) · played 2 · pictures opened 1/);
  assert.match(line, /YouTube searches today: 37 of 100 · 2 answer\(s\) got no video/);
});

await test("web pages listed in a reply's text count, not only cited ones (owner, Nov 23 2026: the shovel search found 0 pages)", () => {
  assert.deepEqual(linksInText("https://bg3.wiki/wiki/Shovel_%28familiar%29\n\nhttps://www.shacknews.com/article/136563/baldurs-gate-3-shovel."),
    ["https://bg3.wiki/wiki/Shovel_%28familiar%29", "https://www.shacknews.com/article/136563/baldurs-gate-3-shovel"]);
  assert.deepEqual(linksInText("no links here"), []);
});

await test("a where-question takes a guide page's location pictures, named or captioned ones first, never icons", () => {
  const html = '<meta property="og:image" content="https://site.com/cover.jpg">' +
    '<img src="https://site.com/author-avatar.jpg" width="80">' +
    '<img src="https://site.com/random-scene.jpg" width="1200">' +
    '<img data-src="https://site.com/bg3-shovel-location-map.jpg" alt="Shovel location on the map">' +
    '<img src="https://site.com/tiny.jpg" width="120"><img src="https://site.com/ui-icon.png">';
  const got = wherePictures(html, "Shovel", "https://site.com/page");
  assert.equal(got[0], "https://site.com/bg3-shovel-location-map.jpg");
  assert.equal(got[1], "https://site.com/cover.jpg");
  assert.equal(got.length, 3);
  assert.ok(!got.some((u) => /avatar|tiny|icon/.test(u)));
});

console.log(`\n${passed} passed`);
