import { createHash } from 'node:crypto';
import type { PickItem } from './questPicks';

// A pickup belongs to an area and a playthrough. The equipment itself belongs to the game.
// Retain punctuation, upgrades and variant names. Never use a fuzzy match for an item picture.
export const itemName = (name: string) => name.normalize('NFKC').trim().replace(/[‘’]/g, "'").replace(/\s+/g,' ').toLowerCase();
export const profileId = (name: string) => 'item.' + createHash('sha256').update(itemName(name)).digest('hex').slice(0,32);

export type ItemProfile = {
  name: string; rarity?: string; effect?: string; fit?: string; slot?: string;
  rid: string; pic?: string; picHidden?: boolean; progression?:boolean; icon?:boolean; disputed?:boolean;
  page?: { title: string; url: string; site: string };
};

// Before assetKind, cardFor stored the result of the same vision check in
// "what". Require explicit icon evidence AND the exact article title.
// A square image, a common noun or a title by itself proves nothing.
export function cardProfile(row:ItemProfile, card?:{
  name?: string; assetKind?: string; what?: string; pic?: string; picHidden?: boolean;
  page?: ItemProfile['page']; slot?:string; rarity?:string; uuid?:string; aliases?:string[];
}, src?:string): ItemProfile {
  if(!card) return row;
  const name=itemName(row.name);
  const base={...row,picHidden:!!card.picHidden};
  // An explicitly reviewed alternate spelling shares the original report
  // ID. Never guess aliases by dropping hyphens or other punctuation.
  if(card.name && itemName(card.name)!==name && !(row.rid===profileId(card.name) &&
    Array.isArray(card.aliases) && card.aliases.includes(name))) return base;
  const shared=row.rid===profileId(name);
  const title=itemName(card.page?.title || '').replace(/\s+[-|–]\s+(?:bg3\.wiki|[^ |]+ wiki)$/i,'');
  const description=String(card.what || '');
  const legacy=!card.assetKind && title===name && (
    // Older exact article imports stored a wiki UUID instead of a caption.
    (shared && !!card.name && !!card.uuid && card.page?.site==='bg3.wiki') ||
    (!shared && (/\b(?:icon|inventory sprite|(?:item|weapon) render)\b/i.test(description) || namedIconFile(name,src)) &&
      !/\b(?:not|no|map|marker|prompt|scene|location|screenshot|menu|dialog|interface|list|icons|hud|equipped)\b/i.test(description))
  );
  const icon=legacy || (card.assetKind==='icon' && !!card.name);
  return {...base,icon,pic:card.pic,page:card.page,slot:card.slot,rarity:card.rarity || row.rarity};
}

// Some old captions just name the item. A file explicitly tagged as an
// inventory icon can supply the missing evidence, never a random PNG.
function namedIconFile(name:string,src?:string) {
  if(!src)return false;
  try {
    const url=new URL(src);
    const file=itemName(decodeURIComponent(url.pathname.split('/revision/')[0].split('/').pop() || ''));
    if(url.protocol!=='https:' || !/(^|[_-])icon[_-]/.test(file) || /map|stat_|damage|skill_|location|screen/.test(file))return false;
    return file.replace(/\.(?:png|webp)$/,'').replace(/_/g,' ').endsWith(' '+name);
  } catch {return false;}
}

// Firestore strings are case-sensitive. Only request spellings which are
// identical after normalization. Hyphens, numbers and upgrade suffixes stay.
export function lookupNames(name:string) {
  const key=itemName(name);
  const caps=key.replace(/(^|[\s-])(\p{L})/gu,(_,space,letter)=>space+letter.toUpperCase());
  const title=caps.replace(/ (Of|In|The|And|For|To|At|On|A) /g,s=>s.toLowerCase());
  return [...new Set([name,key,caps,title].flatMap(s=>[s,s.replace(/'/g,'’'),s.replace(/[‘’]/g,"'")]))]
    .filter(n=>itemName(n)===key);
}

// Generic keys often share a name. If the library disagrees about the
// image or the player has reported it, do not guess which icon to reuse.
export function verifiedIcon(name:string, candidates:ItemProfile[]) {
  const matches=candidates.filter(c=>itemName(c.name)===itemName(name));
  if(!matches.length || matches.some(c=>c.picHidden || c.disputed)) return;
  const icons=matches.filter(c=>c.icon && /^[a-f0-9]{24,40}$/.test(c.pic||'') && c.page?.site && /^https:\/\//i.test(c.page.url));
  if(new Set(icons.map(c=>c.pic)).size!==1) return;
  const c=icons[0];
  return {rid:c.rid,pic:'/api/wiki-pic/'+c.pic,page:c.page};
}

// Reviewed English equipment notes. Each key is the exact bg3.wiki article title.
// Keep these separate from pickup instructions (different shops can carry the same item).
const bg3Notes: [string, Pick<ItemProfile,'slot'|'rarity'|'effect'|'fit'>][] = [
  ["Hellrider's Pride", { slot:'Gloves', rarity:'Uncommon',
    effect:'Heal an ally to give them resistance to bludgeoning, piercing and slashing damage for 2 turns.',
    fit:'Give these to Shadowheart or another healer. Healing Word can protect a frontliner from across the room. Self-healing won’t trigger it.' }],
  ["Corellon's Grace", { slot:'Quarterstaff', rarity:'Uncommon',
    effect:'+1 to unarmed attack and damage rolls. Without armour, gain +2 to saving throws.',
    fit:'An unarmoured monk can carry the staff and still use Flurry of Blows. The bonus applies to punches, not staff strikes.' }],
  ['Ring of Flinging', { slot:'Ring', rarity:'Uncommon',
    effect:'Throw attacks deal an extra 1d4 damage.',
    fit:'Give it to Karlach if you use her as a thrower. A Berserker can follow a regular throw with Enraged Throw while frenzied.' }],
  ['Gloves of Missile Snaring', { slot:'Gloves', rarity:'Rare',
    effect:'Spend a reaction to reduce incoming ranged weapon damage by 1d10 + your Dexterity modifier.',
    fit:'Try these on Astarion or another high-Dexterity character. Save your reaction for the hardest hit. They won’t stop a spell.' }],
  ["Dragon's Grasp", { slot:'Handaxe', rarity:'Uncommon',
    effect:'Hits deal an extra 1d4 damage to Burning targets.',
    fit:'Use it on a melee fighter after an ally sets enemies alight. If you rarely inflict Burning, save your gold.' }],
  ['Rain Dancer', { slot:'Quarterstaff', rarity:'Uncommon',
    effect:'Cast Create Water once per short rest without spending a spell slot.',
    fit:'Give it to a support character who acts before your caster. Make enemies Wet, then hit them with lightning or cold for double damage.' }],
  ['Safeguard Shield', { slot:'Shield', rarity:'Uncommon',
    effect:'+2 Armour Class and +1 to all saving throws.',
    fit:'A shield-proficient caster such as Shadowheart can use the saving throw bonus to help maintain Concentration.' }],
];
const bg3 = new Map(bg3Notes.map(([name,info])=>[itemName(name),info]));

const hollowRoutes: (readonly [string, {where:string;how:string;lockout:string}])[] = [
  ["Hellrider's Pride", {where:'Zevlor · Secluded Chamber (−53, 67)',how:'Expose Kagha’s plot in Investigate Kagha, then speak to Zevlor for the reward. You can also pickpocket him.',lockout:'Talk to Zevlor before the refugees leave.'}],
  ["Corellon's Grace", {where:'Auntie Ethel · Stall (192, 546)',how:'Trade with Ethel while she is still in the Hollow.',lockout:'Buy before Ethel leaves for the wetlands.'}],
  ['Safeguard Shield',{where:'Dammon · Forge (177, 562)',how:'Look for the blacksmith’s anvil and open trade with Dammon.',lockout:'Shop before the tieflings leave the grove.'}],
  ...['Ring of Flinging','Gloves of Missile Snaring',"Dragon's Grasp",'Rain Dancer'].map(name =>
    [name,{where:'Arron · Silvanus statue (205, 516)',how:'Follow the path down from the entrance and trade with Arron by the statue.',lockout:'Buy before the grove closes or turns hostile.'}] as const),
];
const hollow = new Map(hollowRoutes.map(([name,info])=>[itemName(name),info]));

export function enrichPick(g: PickItem, key: string, slug: string, englishName: string, profiles: ItemProfile[], localized = false): PickItem {
  const name = itemName(englishName);
  if (!name || g.kind === 'secret') return g;
  // A key's screenshot and purpose belong to its room. Only a verified
  // inventory icon may follow that same key to a second location.
  if (g.kind === 'progression') {
    if(g.card?.pic || g.card?.picHidden) return g;
    const card=verifiedIcon(name,profiles);
    return card ? {...g,card} : g;
  }
  if (g.kind === 'spell') return localized ? g : {...g,why:[g.effect || g.why,g.fit].filter(Boolean).join(' ') || undefined};
  const matches = profiles.filter(p => !p.progression && !p.disputed && itemName(p.name) === name);
  const local = g.card;
  const shared = matches.find(p => p.rid === profileId(name));
  // Keep the actual picture's report ID. Never fall back around a takedown.
  const hidden = local?.picHidden || shared?.picHidden;
  const source = !hidden && !local?.pic && verifiedIcon(name,profiles);
  const card = hidden ? {...local,pic:undefined,picHidden:true} : source ? source
    : local || (shared?.page ? {rid:shared.rid, page:shared.page} : undefined);
  if (localized) return {...g,card};
  const checked = key === 'baldur-s-gate-3' ? bg3.get(name) : undefined;
  const route = checked && slug === 'hollow' ? hollow.get(name) : undefined;
  const effects = matches.filter(p => p.effect);
  const facts = new Set(effects.map(p=>p.effect)).size===1 ? effects[0] : undefined;
  const effect = checked?.effect || g.effect || g.why || facts?.effect;
  const fit = checked?.fit || g.fit || facts?.fit;
  return {
    ...g, card, effect, fit, slot:checked?.slot || g.slot || shared?.slot,
    rarity:checked?.rarity || g.rarity || shared?.rarity || facts?.rarity,
    // Existing Windows and Deck versions read only why.
    why:[effect,fit].filter(Boolean).join(' ') || undefined,
    ...(route ? {...route,missable:true,lost:undefined} : {}),
  };
}
