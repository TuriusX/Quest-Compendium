// Run: npm run test:sync   (or: node tests/links.test.cjs)
// Audit, Dec 21 2026: the app's windows only ever show the app; links go to the player's browser (electron/links.cjs).
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { guardLinks, isOwn, isWeb } = require('../electron/links.cjs');

const home = 'file:///C:/Program%20Files/Quest%20Compendium/resources/app.asar/dist/index.html';
assert.ok(isOwn(home, home) && isOwn(home + '#settings', home) && isOwn(home + '?x=1', home) && isOwn(home.replace('C:', 'c:'), home));
for (const other of ['file:///C:/Users/me/index.html', 'https://questcompendium.com/', 'http://localhost:3000/', 'about:blank', 'javascript:alert(1)', '', null]) assert.ok(!isOwn(other, home), String(other));
assert.ok(isOwn('http://localhost:3000/#settings', 'http://localhost:3000/'));
for (const other of ['http://localhost:3001/', 'https://localhost:3000/', 'http://localhost:3000.evil.example/', 'http://localhost:3000@evil.example/', 'http://x@localhost:3000/']) assert.ok(!isOwn(other, 'http://localhost:3000/'), other);
assert.ok(isWeb('https://eldenring.wiki.fextralife.com/Malenia') && isWeb('http://a.example/?q=1#x'));
for (const no of ['file:///C:/Windows/System32/calc.exe', 'javascript:alert(1)', 'ms-settings:x', 'data:text/html,hi', 'https://user:pw@a.example/', 'steam://run/1', '']) assert.ok(!isWeb(no), no);

function window(own) {
  const on = {}, opened = [];
  const wc = { on: (e, f) => { on[e] = f; }, setWindowOpenHandler: (f) => { on.open = f; } };
  guardLinks(wc, { home, openInBrowser: (u) => opened.push(u), own });
  const go = (event, url, more = {}) => { let stopped = false; on[event]({ url, ...more, preventDefault: () => { stopped = true; } }, url); return stopped; };
  return { go, open: (d) => on.open(d), opened };
}
const quiet = console.warn; console.warn = () => {};
const w = window((d) => (d.frameName === 'qc-log' ? { action: 'allow', log: true } : null));
assert.equal(w.go('will-navigate', 'https://wiki.example/boss'), true); // a link clicked in an answer
assert.deepEqual(w.opened, ['https://wiki.example/boss']);
assert.equal(w.go('will-navigate', home + '#settings'), false); // the app itself (a reload too)
assert.equal(w.go('will-navigate', 'file:///C:/Users/me/evil.html'), true); // a file dropped on the window
assert.equal(w.go('will-redirect', 'https://b.example/', { isMainFrame: true }), true);
assert.equal(w.go('will-redirect', 'https://video.example/', { isMainFrame: false }), false); // a video player inside the page
assert.deepEqual(w.open({ url: 'https://c.example/', frameName: '' }), { action: 'deny' });
assert.deepEqual(w.open({ url: 'file:///C:/x.exe', frameName: '' }), { action: 'deny' });
assert.deepEqual(w.open({ url: '', frameName: 'qc-log' }), { action: 'allow', log: true }); // the popped-out quest log
assert.deepEqual(w.opened, ['https://wiki.example/boss', 'https://b.example/', 'https://c.example/']);
console.warn = quiet;

// Every window that has the app's page is guarded, and none opens a page of its own.
const main = readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
assert.match(main, /guardLinks\(mainWindow\.webContents/);
assert.match(main, /guardLinks\(settingsWindow\.webContents/);
assert.match(main, /did-create-window[^\n]*guardLinks\(w\.webContents/);
assert.doesNotMatch(main, /setWindowOpenHandler/);
console.log('PASS links: the app stays in its windows, websites open in the browser');
