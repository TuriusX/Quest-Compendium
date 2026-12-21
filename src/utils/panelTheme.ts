import type { AppSettings, ColorTheme } from '../types';

// Each accent is light enough to serve as both a label on charcoal and a button fill.
export const swatches: Record<ColorTheme, string> = {
  gold:'#efd097', amber:'#ffb56e', red:'#ff887f', pink:'#f5a5cd', purple:'#bb9bff',
  blue:'#8db7ff', cyan:'#72dce3', luigi:'#90d9a5', masterchief:'#bccb92', silver:'#c4ced9',
};

function palette(hex: string) {
  const rgb = [1,3,5].map(start => parseInt(hex.slice(start,start+2),16)).join(',');
  return {color:hex, dim:'rgba('+rgb+',.13)', border:'rgba('+rgb+',.36)', glow:'rgba('+rgb+',.16)'};
}

const accents = Object.fromEntries(Object.entries(swatches).map(([id, hex]) => [id, palette(hex)])) as Record<ColorTheme, ReturnType<typeof palette>>;

export function panelTheme(settings: Pick<AppSettings,'theme'|'themePicked'>, playing: boolean) {
  // Older versions stored the default violet even without a deliberate selection.
  const id = settings.theme;
  const theme = (playing && id==='purple' && !settings.themePicked) || !Object.prototype.hasOwnProperty.call(swatches,id) ? 'gold' : id;
  return { playing, theme, palette: accents[theme] };
}
