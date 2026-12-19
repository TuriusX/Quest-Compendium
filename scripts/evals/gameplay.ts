// Synthetic, English fixtures. Keep expected answers out of the model prompt.
import { extractSteps } from '../../steps';
import { visiblePart } from '../../answerStream';
import { extractCombat } from '../../answerBar';
export const cases = [
  {"id":"pharm","game":"Silver Pines","place":"Garth's Pharmacy","question":"What should I do next?","screenshot":"Pharmacy shelf with Underpass Key prompt","reference":"https://www.gamespew.com/2026/10/silver-pines-walkthrough/"},
  {"id":"grove","game":"Baldur's Gate 3","place":"The Hollow","question":"I just got to the Emerald Grove. What should I do here before I leave? I want to save the kid by the water.","reference":"https://bg3.wiki/wiki/Ring_of_Colour_Spray"},
  {"id":"nere","game":"Baldur's Gate 3","place":"Grymforge","question":"Nere is trapped. How do I win the fight when he gets out, keep the gnomes alive and still get his head?","reference":"https://bg3.wiki/wiki/Nere%27s_Head"},
  {"id":"limgrave","game":"ELDEN RING","place":"Gatefront Ruins","question":"Margit keeps flattening me. I have barely explored Limgrave. Give me a useful prep route with weapon upgrades and optional items before I try him again.","reference":"https://tarnishedsaga.com/guides/upgrading-weapons/"},
  {"id":"ruins","game":"Baldur's Gate 3","place":"Chapel Entrance","question":"I see bandits and a block hanging from a rope. Is there a way to get past them without fighting? What happens if I shoot the rope and jump down?","reference":"https://bg3.wiki/wiki/Refectory"},
  {"id":"opera","game":"Final Fantasy VI Pixel Remaster","place":"Opera House","question":"I am controlling Celes at the opera. What are the three correct lyric choices and what do I do with the flowers?","reference":"https://gamercorner.net/ffvi/walkthrough/the-opera-house"},
  {"id":"back","game":"Silver Pines","place":"Garth's Pharmacy","question":"I already picked up the Underpass Key. How do I reach Rodney’s General Store from here? Going left is blocked.","reference":"https://www.gamespew.com/2026/10/silver-pines-walkthrough/"},
  {"id":"trap","game":"ELDEN RING","place":"Dragon-Burnt Ruins","question":"There are two cellars. Which chest has the Twinblade and how do I avoid getting teleported?","reference":"https://www.gamebyte.com/elden-ring-where-to-find-the-twinblade/"},
  {"id":"sellen","game":"ELDEN RING","place":"Waypoint Ruins","question":"I found Sellen chained up in Witchbane Ruins. Am I supposed to hit her to free her? Where can I actually learn sorcery from her?","reference":"https://www.rpgsite.net/feature/12487-elden-ring-sellen-questline-sorcerer-sellen-side-quest-walkthrough"},
  {"id":"desolate","game":"Hollow Knight","place":"Greenpath","question":"I just beat Hornet for the first time. What ability did I get and how do I get to the next traversal upgrade?","reference":"https://holdtoreset.com/mantis-village-hollow-knight-guide/"},
] as const;
export type CaseId = typeof cases[number]['id'];
// Smoke checks flag missing evidence for manual inspection. Finding a term alone
// never establishes a fact (especially negated claims or conditional advice).
const checks: Record<CaseId, Record<string, RegExp>> = {
  pharm: { key: /underpass key/i, exit: /right/i, turn: /left/i },
  back: { motel: /motel/i, exit: /right/i, turn: /left/i, gate: /underpass/i },
  grove: { rescue: /mirkon/i, threat: /harp(?:y|ies)/i, tactic: /calm emotions|sanctuary|silence|concentration/i },
  nere: { ally: /brithvar/i, hazard: /lava/i, release: /(?:release|free|spare|let).{0,60}(?:gnomes|slaves)/i },
  limgrave: { total: /(?:\b12x?\b|\btwelve\b).{0,40}(?:smithing|total)|smithing.{0,55}(?:\b12\b|twelve)/i, shackle: /shackle/i, knife: /whetstone knife/i },
  ruins: { dialogue: /persua|intimidat|deception/i, rope: /rope/i, encounter: /refectory/i },
  opera: { partner: /draco/i, flowers: /bouquet|flowers/i, balcony: /balcony|terrace/i },
  trap: { walls: /wall|enclosed/i, hazard: /rats?\b/i, reward: /twinblade/i },
  sellen: { restraint: /(?:never|don.t|do not|avoid|no[,.!]).{0,48}(?:hit|harm|attack|strike|hurt)/i, shop: /waypoint ruins/i, boss: /pumpkin head/i },
  desolate: { dash: /mothwing cloak/i, claw: /mantis claw/i, gate: /(?:lever|switch).{0,75}(?:gate|upper|above)|(?:gate|upper).{0,75}(?:lever|switch)/i },
};
export type Replay = {id: CaseId; raw: string; accepted: boolean; finalSearches: number; sources: number};
export function review(row: Replay) {
  if (!row.accepted) return ['withheld'];
  const text = visiblePart(row.raw).replace(/[*_]/g,'').replace(/\s+/g,' ');
  const steps = extractSteps(row.raw, {combat: extractCombat(row.raw).combat}).steps;
  const flags = Object.entries(checks[row.id]).filter(([,pattern])=>!pattern.test(text)).map(([key])=>key);
  if (!(row.finalSearches > 0 && row.sources > 0)) flags.push('no source');
  if (!steps.length) flags.push('no steps');
  if (row.id === 'limgrave' && !steps.some(s=> /(?:\b12x?\b|\btwelve\b)/i.test(s.text) && /smithing|\+3/i.test(s.text))) flags.push('log total');
  if (row.id === 'ruins' && /\b(?:six|6)\b.{0,30}\b(?:bandits|looters)\b/i.test(steps.map(s=>s.text).join(' '))) flags.push('check which looters gather');
  if (row.id === 'nere' && /(?:fire|burn).{0,90}(?:ruin|block|destroy|lose|prevent|cannot|unable|impossible)/i.test(text)) flags.push('check fire vs lava');
  if (['pharm','back'].includes(row.id) && /2311|freezer code/i.test(text+' '+steps.map(s=>s.text).join(' '))) flags.push('later puzzle');
  return flags;
}
