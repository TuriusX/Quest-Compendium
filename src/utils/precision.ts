export type Spot={x:number;y:number;label:string};
export type Precision={still:boolean;targets:Spot[]};
const spatial=/\b(?:where(?:'s| is| are| on| do| can| should| exactly)|which|what (?:do i|should i|to) (?:press|pick|click|shoot|equip|select|hit|use)|point (?:it|out|to)|show me|how (?:do i|can i|to) (?:open|solve|unlock|reach|get (?:through|past|out|in|up|down))|who (?:to|should i|do i) (?:hit|target|attack|talk)|find (?:this|that|the|it)|puzzle|where|d[oó]nde|cu[aá]l|señala|mu[eé]stra|onde|qual|mostr[ae]|wo|welche\w*|zeig\w*|quel\w*|montre\w*)\b|où|где|како[йеяую]|покажи|どこ|どれ|どの|示して|어디|어느|보여|哪里|哪[一裡个個]|指出|在哪/iu;
const sequence=/\b(puzzle|sequence|order|symbols?|runes?|switches|levers|secuencia|orden|ordem|s[ií]mbolos|reihenfolge|rätsel|ordre|énigme)\b|поряд|символ|順|順番|순서|顺序|谜题/iu;
// A request for directions or an explanation isn't always a request for a pointer.
const decline=/\b(?:no (?:more )?(?:markers?|circles?|arrows?|highlights?)|without (?:a )?(?:markers?|circles?|arrows?)|(?:do not|don['’]t|never) (?:mark|point|circle|highlight|draw|show|put|place|add)|mark .{0,40}(?:as )?(?:done|found|complete|completed)|sin marcadores?|no (?:marques|señales)|sem marcadores?|não marque|ohne markierung|nicht markieren|sans marqueur|ne marque pas)\b|не отмечай|без меток|印は不要|マーカーなし|표시하지 마|不要标|别标/iu;
const interfaceAction=/\b(?:how (?:do i|can i|to)|help me|what (?:button|key|option|icon|prompt|line|slot|switch|lever|symbol)) (?:.*?\b)?(?:press|click|choose|select|sort|toggle|equip|activate|tap|interact|use|pick)\b|\b(?:locate|point out|zoom in on|identify) (?:this|that|the|my)\b/iu;
// Direct requests may not contain a question word ("Mark it on my screen").
export function wantsPoint(question:unknown,quick?:unknown){
  const q=String(question||'').slice(0,1400).toLowerCase();
  return quick==='where'||/\b(?:show me|point (?:it|out|to|at)|(?:mark|circle|highlight|pinpoint) (?:it|this|that|the|which|where|one|on|exactly|them|a)|(?:put|place|drop|add|leave|draw|give me) (?:a |an |the |some )?(?:gold |yellow |screen |on-screen )?(?:markers?|circles?|arrows?|pins?)|(?:mark|marker|circle|highlight)\b.{0,40}\bscreen|señala|marca|destaca|marque|assinale|markiere|zeige?|indique|entoure|marque)\b|отметь|обведи|покажи|示して|印を|丸で|표시해|보여|标记|标出|圈出|指出/iu.test(q);
}
export function scope(question:unknown,quick?:unknown){
  const q=String(question||'').slice(0,1400).toLowerCase();
  if(decline.test(q))return 0;
  if(quick!=='where'&&(/\b(?:walkthrough|farm|build guide|best build|lore|all (?:locations|items|quests)|where (?:am i|to start)|what (?:next|should i do next)|do i go next)\b/.test(q)||(!spatial.test(q)&&!wantsPoint(q)&&!interfaceAction.test(q))))return 0;
  return sequence.test(q)?3:1;
}
export function instruction(limit:number){
  return '\nOnly point if useful and uniquely visible NOW. Match text, shape or a specific clue. Never infer hidden contents from proximity or guide coordinates. If ambiguous, moving or absent, omit and give a framing tip. Append <qc-spot>["scene",[Y,X,"action"]]</qc-spot> integer center 0–1000 from top left, short localized action. Use "still" for maps, menus, dialogue or paused puzzles.'+(limit===3?' For a known sequence only, add up to 3 rows total in order.':'');
}
export function parseSpot(raw:string,limit:number){
  let precision:Precision|undefined;
  const matches=Array.from(raw.matchAll(/<qc-spot>([\s\S]*?)<\/qc-spot>/gi));
  const text=raw.replace(/(\x60{3}(?:json)?\s*)?<qc-spot>[\s\S]*?(?:<\/qc-spot>|(?=<qc-(?!spot))|$)(?:\s*\x60{3})?/gi,'').trimEnd();
  if(!limit||matches.length!==1||matches[0][1].length>640||!text.trim())return {text,precision};
  try{
    const values=JSON.parse(matches[0][1]);
    if(!Array.isArray(values))return {text,precision};
    const [mode,...items]=values;
    if(!['still','scene'].includes(mode)||!items.length||items.length>limit)return {text,precision};
    const targets:Spot[]=[];
    for(const row of items){
      if(!Array.isArray(row)||row.length!==3)return {text,precision};
      const [y,x,label]=row;
      if(![x,y].every(n=>Number.isInteger(n)&&n>=6&&n<=994)||typeof label!=='string'||!label.trim()||label.length>44||/[<>\x00-\x1f]|https?:|^(?:short action|unknown|uncertain|target|here)$/i.test(label.trim()))return {text,precision};
      if(targets.some(p=>Math.hypot(p.x-x/1000,p.y-y/1000)<0.045))return {text,precision};
      targets.push({x:x/1000,y:y/1000,label:label.trim()});
    }
    precision={still:mode==='still'&&targets.length===1,targets};
  }catch{/* An unparseable annotation never invalidates the answer. */}
  return {text,precision};
}
