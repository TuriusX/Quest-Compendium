// Ordered English walkthroughs. Only these local definitions can select a file, switch or source host.
export const bg3 = {game:'baldur-s-gate-3', title:'Baldur’s Gate 3', folder:'act1', flag:'QC_BG3_ACT1', pilot:'nautiloid', minimum:59};
export const games = [
  bg3,
  {game:'elden-ring', title:'Elden Ring', folder:'elden-ring', flag:'QC_ER_ROUTES', pilot:'limgrave', minimum:29,
    hosts:['eldenring.wiki.gg','www.powerpyx.com','eldenring.wiki.fextralife.com','eldenring.fandom.com','www.pcgamer.com','www.shacknews.com','www.polygon.com','www.ign.com','en.bandainamcoent.eu']},
  {game:'final-fantasy-vi', title:'Final Fantasy VI Pixel Remaster', folder:'final-fantasy-vi', flag:'QC_FF6_ROUTES', minimum:64,
    hosts:['finalfantasy.fandom.com','www.cavesofnarshe.com','www.rpgsite.net','www.ign.com','gamefaqs.gamespot.com','www.square-enix-games.com']},
];

export function sourceLink(def, ref) {
  if (!Array.isArray(ref) || ref.length !== 2) throw Error('Expected [label, URL]');
  const [label, url] = ref;
  if (typeof label !== 'string' || label.length>300 || !label.trim() || /[<>"\x00-\x1f]/.test(label) || typeof url !== 'string' || url.length>1500 ||
      !/^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9_./():,%~+#-]+$/.test(url) || !def.hosts?.includes(new URL(url).hostname))
    throw Error('Invalid reference for '+def.game);
  return {label,url};
}
