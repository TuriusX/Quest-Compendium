// Verified guide corrections for app reads. Match the original claim exactly so a
// subsequent editorial update always wins. No write to a published guide or a translation.
const corrections = [
  {
    key: 'baldur-s-gate-3', slug: 'grymforge', name: "True Soul Nere's Head",
    stale: 'burning the corpse with heavy fire/acid or dropping Nere into lava prevents harvesting the head',
    corrected: 'Keep Nere on solid ground. Burning to ash in lava destroys the head. Burning to ash outside lava prevents Speak with Dead but leaves the head intact.',
    source: 'https://bg3.wiki/wiki/Nere%27s_Head',
  },
];

export function reviewedItems<T extends { name?: string; lockout?: string }>(key: string, slug: string, items: T[]): T[] {
  const matches = corrections.filter(c => c.key === key && c.slug === slug);
  if (!matches.length || !Array.isArray(items)) return items;
  return items.map(item => {
    const fix = matches.find(c => c.name === item?.name && c.stale === item.lockout);
    return fix ? { ...item, lockout: fix.corrected } : item;
  });
}
