import { captureSource } from './utils/source';
import { reloadOnNewVersion } from './utils/newVersionReload';
import { startAsGuest } from './utils/guestStart';
import { isCompanion } from './utils/companion';

captureSource(); // ?from= on links into the app (website, stores, Discord)
try {
  startAsGuest(localStorage, { desktop: !!(window as any).electronAPI, companion: isCompanion() }); // before the app reads who's here
} catch { /* no storage */ }
reloadOnNewVersion(); // a new web app version: reload once, before anything is asked on this page
// The offline helper (service worker), on the website only: in the desktop app (files, no server) it only failed to
// fetch on every start (Nov 24 2026 audit).
if (!(window as any).electronAPI && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {}); });
} else if ('serviceWorker' in navigator) {
  // One an older desktop version registered goes.
  navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister())).catch(() => {});
}


import { companionRoute } from './utils/companionRoute';
function usePhoneView(){
  if ((window as any).electronAPI) return false;
  try {
    const url=new URL(location.href), store='qc_companion_view';
    const choice=url.searchParams.get('companion');
    if(choice==='0'||choice==='1')localStorage.setItem(store,choice);
    return companionRoute(url,localStorage.getItem(store),localStorage.getItem('qcw_lang')||navigator.language,
      !!(localStorage.getItem('qcw_games')||localStorage.getItem('qcw_off')||sessionStorage.getItem('qcw_open')),
      matchMedia('(max-width: 820px)').matches);
  } catch {return false}
}
if(usePhoneView()) void import('./companion/main').catch(()=>import('./classic'));
else void import('./classic');
