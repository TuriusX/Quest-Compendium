/**
 * Links in the app's own windows (audit, Dec 21 2026). Those windows can take screenshots, read settings and move the
 * overlay, so only the app itself is ever shown in them: a link to a website opens in the player's browser, whether it
 * was clicked in an answer, opened by the page or dropped on the window; anything else is refused.
 */

/** Whether `url` is the app's own page: the same file (or, in development, the same server), any #part or ?query. */
function isOwn(url, home) {
  try {
    const a = new URL(url), b = new URL(home);
    if (a.protocol !== b.protocol || a.host !== b.host || a.username || a.password) return false;
    return b.protocol === 'file:' ? decodeURIComponent(a.pathname).toLowerCase() === decodeURIComponent(b.pathname).toLowerCase() : true;
  } catch { return false; }
}

/** A web address that may be handed to the browser. */
function isWeb(url) {
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname && !u.username && !u.password;
  } catch { return false; }
}

/**
 * Keeps a window's page to the app. `home`: the page it shows. `openInBrowser(url)`. `own(details)`: options for a
 * window the app opens itself (the popped-out quest log), or null.
 */
function guardLinks(webContents, { home, openInBrowser, own }) {
  const hand = (url) => {
    if (isWeb(url)) openInBrowser(url);
    else console.warn('[links] refused', String(url || '').split(':')[0]);
  };
  const stay = (event, url) => {
    const to = event && event.url || url;
    if (isOwn(to, home)) return;
    event.preventDefault();
    hand(to);
  };
  webContents.on('will-navigate', stay);
  webContents.on('will-redirect', (event, url) => { if (event.isMainFrame !== false) stay(event, url); });
  webContents.setWindowOpenHandler((details) => {
    const mine = own ? own(details) : null;
    if (mine) return mine;
    hand(details.url);
    return { action: 'deny' };
  });
}

module.exports = { guardLinks, isOwn, isWeb };
