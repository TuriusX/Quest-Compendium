// Older models sometimes express a pickup as an errand. Only promote a named object
// with a pickup verb AND explicit progression evidence. Never infer an item from “use”.
export function pickupTip(p: string[]): string[] | null {
  const m = p[1]?.match(/^(?:collect|take|pick up|retrieve|grab|obtain|get) (?:the |a |an )?(.+?\b(?:key|keycard|pass|badge|fuse|crank|handle|lever|emblem|medallion|seal|crest|gear|tool|knife|hook|cutters?))(?: (?:from|in|on|at|inside) (.+?))?[.!]?$/i);
  if (!m || m[1].split(/\s+/).length > 7 || /\b(and|then|or)\b/i.test(m[1]) || !/\b(?:unlock|open|access|enter|repair|restore|activate|power|reach|progress|enable|required|needed)\w*\b/i.test(p[2] || '')) return null;
  return ['KEY', m[1], p[2], m[2] || '', p[1]];
}

// Existing sourced lists can show a pickup immediately, keeping the old record ID.
// The next ordinary import creates the canonical item and makes it eligible for a picture.
export function asPickup<T extends { type:string; name:string; fields:Record<string,unknown>; sources?:string[] }>(r:T):T {
  if (r.type !== 'tip' || !r.sources?.length) return r;
  const p = pickupTip(['DO', r.name, String(r.fields?.why || '')]);
  if (!p) return r;
  return {...r, type:'item', name:p[1], fields:{...r.fields,kind:'progression',why:p[2],effect:p[2],where:p[3],how:p[4],reason:'quest'}};
}
