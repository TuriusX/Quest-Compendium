// Keep existing guest libraries and account / checkout deep links in their original view.
export function companionRoute(url:URL, preference:string|null, locale:string, hasLibrary:boolean, phone:boolean) {
  const q=url.searchParams;
  if(url.pathname!=='/' || url.hash || [...q.keys()].some(k=>!['companion','from','utm_source','utm_campaign','utm_medium'].includes(k)))return false;
  const explicit=q.get('companion')??preference;
  if(explicit==='1'||explicit==='0')return explicit==='1';
  return phone && /^en(-|$)/i.test(locale) && !hasLibrary;
}
