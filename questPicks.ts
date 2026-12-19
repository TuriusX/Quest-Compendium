/** Read-only projection for the clients' area lists. Never changes a fill's state or creates records. */
export type PickItem = {
  id: string; name: string; kind?: string; rarity?: string; where?: string; why?: string; how?: string;
  lost?: string; lockout?: string; missable?: boolean; effect?: string; fit?: string; slot?: string;
  card?: { rid?: string; pic?: string; picHidden?: boolean; page?: { title: string; url: string; site: string } }; confirmed?: boolean;
  aliases?: string[]; origin?: 'guide' | 'walkthrough'; elsewhere?: boolean;
};
type Area = { key: string; slug: string; place: string; ranked: PickItem[]; guide: PickItem[]; localized?: boolean };
const norm = (x: string) => x.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

// The reviewed stop in scripts/guides/illustrated/limgrave.ts (not in the generic item feed).
// Stable keys survive changes to the order. Never invent an item picture from the chapter artwork.
const cellar: PickItem[] = [
  { id:'stop.gatefront.knife', name:'Whetstone Knife', where:'Gatefront Ruins · Cellar chest',
    why:'Change Ashes of War at a Site of Grace.', how:'Take the stairs in the southern ruins. Open the door and loot the chest.' },
  { id:'stop.gatefront.stomp', name:'Ash of War: Storm Stomp', where:'Gatefront Ruins · Same cellar chest', why:'Equip this skill on a compatible weapon at a Site of Grace.',
    how:'Loot the chest with the Whetstone Knife, then equip the skill at a Site of Grace.' },
  { id:'stop.gatefront.sword', name:'Lordsworn’s Greatsword', where:'Gatefront Ruins · Carriage near the gate', why:'Ride around the outside of camp if the horn sounds.', how:'Open the chest at the back of the black carriage.' },
  { id:'stop.gatefront.flail', name:'Flail', where:'Gatefront Ruins · Far carriage', how:'Open the rear chest on the carriage at the other end of camp.' },
];

export function buildAreaPicks({key,slug,place,ranked,guide,localized}:Area, disputed = new Set<string>()): PickItem[] {
  const result: PickItem[] = [];
  const add = (raw: PickItem) => {
    if (!raw.id || !raw.name?.trim() || disputed.has(raw.id) || disputed.has('name:'+norm(raw.name))) return;
    let hit = result.find(x => x.id === raw.id);
    // An independent ranked record can also occur in the guide. Don't coalesce two
    // guide entries just because they have the same name (two chests, for example).
    if (!hit && raw.origin && guide.filter(x => norm(x.name)===norm(raw.name)).length <= 1) {
      const matches = result.filter(x => norm(x.name)===norm(raw.name) && x.origin!==raw.origin);
      if (matches.length===1) hit=matches[0];
    }
    if (!hit) { result.push({...raw}); return; }
    if (raw.id !== hit.id) hit.aliases = [...(hit.aliases || []), raw.id];
    for (const field of ['where','why','how','lockout','lost','rarity','effect','fit','slot'] as const) {
      if (!hit[field] && raw[field]) hit[field]=raw[field];
    }
    if (raw.missable) hit.missable=true;
    if (raw.card?.picHidden || hit.card?.picHidden) hit.card = {...(hit.card || raw.card), picHidden:true, pic:undefined};
    else if (raw.card && (!hit.card || (raw.card.pic && !hit.card.pic))) hit.card=raw.card;
  };
  if (!localized) ranked.forEach(add);
  for (const g of guide) add({...g,origin:'guide'});
  const limgrave=key==='elden-ring' && slug==='limgrave' && !localized;
  if (limgrave) cellar.forEach(g=>add({...g,origin:'walkthrough'}));
  const context=norm(place);
  const grym=key==='baldur-s-gate-3' && slug==='grymforge';
  const gate=limgrave && /\bgatefront\b/.test(context);
  const nere=grym && /\b(nere|cave[- ]?in|abandoned refuge)\b/.test(context);
  const forge=grym && /\b(adamantine forge|ancient forge)\b/.test(context);
  const firstVisit=key==='final-fantasy-vi' && slug==='narshe' && !context.includes('world of ruin');
  const priority = (g:PickItem) => {
    const loc=norm([g.where,g.how].join(' '));
    if (firstVisit && loc.includes('world of ruin')) return 8;
    if (gate && /gatefront/.test(loc)) return loc.includes('cellar') ? 0 : 1;
    if (nere && /\b(nere|abandoned refuge)\b/.test(loc+' '+norm(g.name))) return 0;
    if (forge && /adamantine forge|mithral ore|mould/.test(loc)) return 0;
    if (gate || nere || forge) return 7;
    if (g.kind === 'progression') return 1;
    if (!g.origin && (g.lost || g.lockout)) return 2;
    if (!g.origin) return 3;
    if (g.lost || g.lockout) return 4;
    if (g.origin==='walkthrough' || g.missable) return 5;
    return 6;
  };
  return result.sort((a,b)=>priority(a)-priority(b)).map(g=>priority(g)>=7?{...g,elsewhere:true}:g);
}
