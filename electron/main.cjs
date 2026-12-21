process.noDeprecation = true;

let globalPercentagesCache = {};

async function getGlobalRarities(appId) {
  if (globalPercentagesCache[appId]) return globalPercentagesCache[appId];
  try {
    const fetch = require('cross-fetch');
    const res = await fetch(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/?gameid=${appId}&format=json`);
    const data = await res.json();
    const list = data?.achievementpercentages?.achievements || [];
    const map = {};
    // Lower case: the profile's XML gives api names in lower case, Steam's percentages in their own case.
    list.forEach(a => { map[String(a.name).toLowerCase()] = parseFloat(a.percent); });
    globalPercentagesCache[appId] = map;
    return map;
  } catch (e) {
    return {};
  }
}

// A player's achievements: their public Steam profile when linked, else (no Steam ID, or the profile is private) Steam's
// own files on this PC (achievement help, step 4, owner Dec 2 2026: electron/steamLocalStats.cjs).
async function fetchFullAchievementDetails(appId, steamId) {
  if (!appId) return null;
  const fromProfile = steamId ? await fetchProfileAchievements(appId, steamId) : null;
  if (fromProfile) return fromProfile;
  try {
    return await require('./steamLocalStats.cjs').readLocalAchievements(appId, steamId, await getGlobalRarities(appId));
  } catch {
    return null;
  }
}

async function fetchProfileAchievements(appId, steamId) {
  if (!steamId || !appId) return null;
  try {
    const fetch = require('cross-fetch');
    
    // Check if it's a numeric 64-bit ID or a vanity URL
    let url = '';
    const cacheBuster = `_t=${Date.now()}`;
    // Always English (l=english plus Steam's language cookie): the achievement guide's tips are matched by English name,
    // and Steam otherwise answers in whatever language it picks for the request.
    if (/^\d{17}$/.test(steamId)) {
      url = `https://steamcommunity.com/profiles/${steamId}/stats/${appId}/?xml=1&l=english&${cacheBuster}`;
    } else {
      url = `https://steamcommunity.com/id/${steamId}/stats/${appId}/?xml=1&l=english&${cacheBuster}`;
    }

    const profileRes = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', Cookie: 'Steam_Language=english', 'Accept-Language': 'en-US,en;q=0.9' }
    });
    
    if (!profileRes.ok) return null;
    let xml = await profileRes.text();
    if (xml.includes('<error>') || !xml.includes('<achievements>')) return null;

    const rarities = await getGlobalRarities(appId);

    // Parse each <achievement> node
    const achievementBlocks = [...xml.matchAll(/<achievement closed="([01])">([\s\S]*?)<\/achievement>/gi)];
    if (achievementBlocks.length === 0) return null;

    const achievements = achievementBlocks.map(match => {
      const isUnlocked = match[1] === "1";
      const block = match[2];

      const apiname = (block.match(/<apiname>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/apiname>/i) || [])[1] || '';
      const name = (block.match(/<name>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/name>/i) || [])[1] || apiname;
      const description = (block.match(/<description>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/description>/i) || [])[1] || '';
      const icon = (block.match(/<iconClosed>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/iconClosed>/i) || 
                    block.match(/<iconOpen>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/iconOpen>/i) || [])[1] || '';
      const unlockTimestamp = (block.match(/<unlockTimestamp>(\d+)<\/unlockTimestamp>/i) || [])[1];

      let unlockDate = null;
      if (isUnlocked && unlockTimestamp) {
        const d = new Date(parseInt(unlockTimestamp, 10) * 1000);
        unlockDate = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      }

      const rarity = rarities[apiname.toLowerCase()] !== undefined ? Math.round(rarities[apiname.toLowerCase()] * 10) / 10 : null;

      let tier = 'bronze';
      if (rarity !== null) {
        if (rarity < 10) tier = 'gold';
        else if (rarity <= 30) tier = 'silver';
      }

      return {
        apiname,
        name,
        description,
        icon,
        unlocked: isUnlocked,
        unlockDate,
        rarity,
        tier
      };
    });

    return achievements;
  } catch (err) {
    return null;
  }
}

const { app, BrowserWindow, ipcMain, shell, globalShortcut, screen, desktopCapturer, Tray, Menu, nativeImage, powerMonitor } = require('electron');
app.setName('Quest Compendium');
const path = require('path');
const { spawn } = require('child_process');
const { createControllerService } = require('./controller.cjs');
const { createWheel } = require('./wheel.cjs');
const { watchKey, vkOfAccelerator, isDown } = require('./keyHeld.cjs');
// The game quieter while Talk listens and speaks (Dec 1 2026): every other app's volume, not ours (the narrator).
const gameVolume = require('./gameVolume.cjs').createGameVolume({ exclude: [path.parse(process.execPath).name] });
const { createAnswerCard, logMarkerResult } = require('./answerCard.cjs');
const { createSonyPads } = require('./sonyPads.cjs');
const { createHidPads } = require('./hidPads.cjs');
const { createDrawLayer } = require('./drawLayer.cjs');
const { createGuideBrowser, PARTITION: GUIDE_PARTITION } = require('./guideBrowser.cjs');
const { createFocusHelper } = require('./focus.cjs');
const { pickCaptureDisplay } = require('./gameScreen.cjs');
const tracker = require('./tracker.cjs');
const logWindow = require('./logWindow.cjs');
// Only the app itself is shown in its windows; links go to the player's browser (electron/links.cjs).
const { guardLinks } = require('./links.cjs');
const appHome = () => (isDev ? 'http://localhost:3000/' : require('url').pathToFileURL(path.join(__dirname, '../dist/index.html')).href);
const openInBrowser = (url) => { shell.openExternal(url).catch(() => {}); };
/** Around a screenshot for the AI: the quest log (popped out or its ribbon) out of the picture, then back. */
// Our windows kept out of every screenshot the app takes for the AI (the quest logs; the pop-up card and the quick menu
// when the player lets them into their own screenshots: owner, Nov 24 2026).
const hideLogsForCapture = () => {
  const a = tracker.hideForCapture();
  const b = logWindow.hideForCapture();
  const c = !!answerCard && answerCard.hideForCapture();
  const d = !!quickWheel && quickWheel.hideForCapture();
  return a || b || c || d;
};
const showLogsAfterCapture = () => {
  tracker.showAfterCapture();
  logWindow.showAfterCapture();
  if (answerCard) answerCard.showAfterCapture();
  if (quickWheel) quickWheel.showAfterCapture();
};
// Pin beside the game (roadmap item 30, step 3): a video or picture in a small always-on-top window.
require('./pin.cjs').register();
const { initUpdater } = require('./updater.cjs');
const spine = require('./spine.cjs');
const focusHelper = createFocusHelper();
const http = require('http');

const isDev = !app.isPackaged;
let mainWindow = null;
let tray = null;

// Start with Windows (electron/startWithWindows.cjs, Dec 6 2026): started by Windows at sign-in, the app starts away
// (the orb) instead of opening the panel over the desktop.
const startWithWindows = require('./startWithWindows.cjs');
const startAwayAtLogin = startWithWindows.launchedAtLogin();
// One app at a time (installed builds): opening it again while it runs (say it started with Windows) brings the panel
// in instead of starting a second copy.
if (!isDev && !app.requestSingleInstanceLock()) {
  app.exit(0);
} else if (!isDev) {
  app.on('second-instance', () => { if (mainWindow && !mainWindow.isDestroyed()) slideIn(); });
}

let localAuthPort = null;

let currentUiScale = 1.0;
let baseLogicalWidth = 550;
let baseLogicalHeight = 800;
const logicalWidth = () => baseLogicalWidth;
const logicalHeight = () => baseLogicalHeight;

// Auth Server
const authServer = http.createServer((req, res) => {
  // CORS Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS'
    });
    res.end();
    return;
  }

  
  
  if (req.url === '/desktop-login') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end([
      "<!DOCTYPE html>",
      "<html>",
      "<head>",
      "  <title>Quest Compendium - Desktop Login</title>",
      "  <style>",
      "    body { background: #070709; color: white; font-family: sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0; }",
      "    .spinner { width: 40px; height: 40px; border: 3px solid #a87ffb; border-top-color: transparent; border-radius: 50%; animation: spin 1s linear infinite; margin-bottom: 20px; display: none; }",
      "    @keyframes spin { to { transform: rotate(360deg); } }",
      "    h1 { margin-bottom: 10px; }",
      "    p { color: #a1a1aa; margin-bottom: 24px; text-align: center; max-width: 400px; }",
      "    button { background: white; color: black; border: none; padding: 12px 24px; border-radius: 24px; font-weight: bold; font-size: 16px; cursor: pointer; transition: background 0.2s; }",
      "    button:hover { background: #e4e4e7; }",
      "  </style>",
      "</head>",
      "<body>",
      "  <div class=\"spinner\" id=\"spinner\"></div>",
      "  <h1 id=\"status\">Quest Compendium Auth</h1>",
      "  <p id=\"desc\">Click the button below to sign in securely with Google.</p>",
      "  <button id=\"loginBtn\">Sign in with Google</button>",
      "  ",
      "  <script type=\"module\">",
      "    import { initializeApp } from \"https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js\";",
      "    import { getAuth, signInWithPopup, GoogleAuthProvider } from \"https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js\";",
      "    ",
      "    const firebaseConfig = {",
      "      apiKey: \"AIzaSyBrS5_3mBHz-defFcezhBFinNgA38KqsfY\",",
      "      authDomain: \"quest-compendium-1bccf.firebaseapp.com\",",
      "      projectId: \"quest-compendium-1bccf\",",
      "      storageBucket: \"quest-compendium-1bccf.firebasestorage.app\",",
      "      messagingSenderId: \"890629309063\",",
      "      appId: \"1:890629309063:web:87293cf13f922fd3edee22\",",
      "      measurementId: \"G-XX6RW18GHY\"",
      "    };",
      "    ",
      "    const app = initializeApp(firebaseConfig);",
      "    const auth = getAuth(app);",
      "    const provider = new GoogleAuthProvider();",
      "    provider.addScope('openid');",
      "    provider.addScope('email');",
      "    provider.addScope('profile');",
      "    provider.setCustomParameters({ prompt: 'select_account' });",
      "    ",
      "    document.getElementById('loginBtn').addEventListener('click', async () => {",
      "      document.getElementById('loginBtn').style.display = 'none';",
      "      document.getElementById('desc').style.display = 'none';",
      "      document.getElementById('spinner').style.display = 'block';",
      "      document.getElementById('status').innerText = 'Opening Google Login...';",
      "      ",
      "      try {",
      "        const result = await signInWithPopup(auth, provider);",
      "        const credential = GoogleAuthProvider.credentialFromResult(result);",
      "        const user = result.user;",
      "        const firebaseIdToken = await user.getIdToken(true);",
      "        const googleIdToken = credential ? credential.idToken : null;",
      "        const googleAccessToken = credential ? credential.accessToken : null;",
      "        document.getElementById('status').innerText = 'Login successful! Syncing...';",
      "        await fetch('http://localhost:' + window.location.port + '/auth-callback', {",
      "          method: 'POST',",
      "          headers: { 'Content-Type': 'application/json' },",
      "          body: JSON.stringify({",
      "            idToken: googleIdToken || firebaseIdToken,",
      "            googleIdToken: googleIdToken,",
      "            googleAccessToken: googleAccessToken,",
      "            firebaseIdToken: firebaseIdToken",
      "          })",
      "        });",
      "        document.getElementById('status').innerText = 'Done! You can close this window.';",
      "        document.getElementById('spinner').style.display = 'none';",
      "        setTimeout(() => window.close(), 1200);",
      "      } catch(err) {",
      "        console.error(err);",
      "        document.getElementById('spinner').style.display = 'none';",
      "        document.getElementById('loginBtn').style.display = 'block';",
      "        document.getElementById('desc').style.display = 'block';",
      "        document.getElementById('status').innerText = 'Login Failed';",
      "        document.getElementById('desc').innerText = err.message || 'Please complete the sign-in popup.';",
      "      }",
      "    });",
      "  </script>",
      "</body>",
      "</html>"
    ].join('\n'));
    return;
  }

  if (req.url === '/auth-callback' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const creds = JSON.parse(body);
        if (mainWindow && (creds.idToken || creds.googleIdToken || creds.firebaseIdToken)) {
          mainWindow.webContents.send('desktop-auth-success', creds);
        }
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ success: true }));
      } catch(e) {
        res.writeHead(500); res.end();
      }
    });
  } else if (req.url.startsWith('/steam-return')) {
    const urlObj = new URL(req.url, `http://localhost:${localAuthPort}`);
    const claimedId = urlObj.searchParams.get('openid.claimed_id');
    let steamId = null;
    if (claimedId) {
      const match = claimedId.match(/\/id\/(\d+)/);
      if (match) steamId = match[1];
    }
    
    if (settingsWindow) {
      settingsWindow.webContents.send('desktop-steam-success', steamId);
    } else if (mainWindow) {
      mainWindow.webContents.send('desktop-steam-success', steamId);
    }
    
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html><body><script>window.close();</script>Authentication successful. You may close this window.</body></html>');
    
    if (steamAuthWindow) {
      steamAuthWindow.close();
    }
    return;
  } else {
    res.writeHead(404); res.end();
  }
});

let steamAuthWindow = null;
authServer.listen(0, 'localhost', () => {
  localAuthPort = authServer.address().port;
});

// Disable features that break Firebase Auth popups (legacy)
app.commandLine.appendSwitch('disable-site-isolation-trials');
app.commandLine.appendSwitch('disable-features', 'CrossOriginOpenerPolicy');
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('allow-file-access-from-files');

app.userAgentFallback = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

let isAppVisible = true;
let controllerService = null;
let sonyPads = null; // PlayStation controllers read directly (sonyPads.cjs)
let hidPads = null; // D-input controllers read directly (hidPads.cjs; Dec 2 2026)
let quickWheel = null; // the quick menu over the game (wheel.cjs)
let answerCard = null; // the answer card over the game (answerCard.cjs), and the orb while the panel is away
let quickMenuKeysNow = ''; // the quick menu's keyboard shortcut, registered ('' = none): the orb's how-to-ask line names it
// When something was asked from the quick menu with the panel away: its answer goes on the answer card, and nothing
// brings the panel in or takes focus from the game (owner, Nov 17 2026).
let quietAskAt = 0;
// The card's own: a quiet ask from a keyboard shortcut, and "open the answer on the card" (set once the card exists).
let cardAsk = () => {};
let cardOpen = () => false;
const cardWord = (k) => (((quickWheel && quickWheel.strings()) || {}).card || {})[k] || '';
const quietAsk = (ms = 120000) => !!quietAskAt && Date.now() - quietAskAt < ms;
// The window (usually the game) that had focus before the overlay opened, so focus can be handed back.
let focusBeforeOverlay = null;
// Snapshot on open: some games pause as soon as they lose focus, so the overlay grabs a screenshot of the game
// *before* it opens and takes focus. Questions asked during that visit use this clean snapshot.
let snapshotOnOpen = true;
let stickyPointers = true; // markers follow what they point at as the game scrolls
let markerNoFollowText = '';
let markersInRecordings = true; // markers show up in screenshots / OBS / Game Bar
let overlaySession = 0;
let openSnapshot = null; // { image: dataUrl, session, at }
let openingInProgress = false;
let lastSlideInAt = 0;
// On-screen pointers: markers drawn over the game on the monitor the screenshot came from.
let lastCaptureDisplay = null;
let lastCaptureSourceId = null; // the screen the last screenshot came from (for sticky markers)
let lastCaptureImage = null; // that screenshot, used as the reference when markers track
let pointerWindow = null;
let pointerTimer = null;
// The marker session currently on screen: which answer it belongs to, and the nearby-item checks it has made.
let pointerSession = null;
const LOCATE_MIN_INTERVAL_MS = 4000;
const LOCATE_MAX_PER_SESSION = 20;
let markerLifetimeMs = 120000; // how long markers stay on screen (0 = until hidden or the scene changes)
const COMBAT_MARKERS = 8;
const COMBAT_MARKER_MS = 3 * 60_000;
/** A fight's markers: the player's display time, but never more than 3 minutes. */
const combatLifetime = (ms) => (ms > 0 ? Math.min(ms, COMBAT_MARKER_MS) : COMBAT_MARKER_MS);
let currentDockPosition = "top-right";
let animationInterval = null;

function getDockCoords(isHidden = false) {
  if (!mainWindow) return { x: 0, y: 0 };
  const primaryDisplay = screen.getPrimaryDisplay();
  const sWidth = primaryDisplay.workAreaSize.width;
  const sHeight = primaryDisplay.workAreaSize.height;
  const bounds = mainWindow.getBounds();
  
  let targetX = bounds.x;
  let targetY = bounds.y;
  
  if (currentDockPosition === 'top-right') {
    targetX = isHidden ? sWidth - 8 : sWidth - bounds.width;
    targetY = 0;
  } else if (currentDockPosition === 'bottom-right') {
    targetX = isHidden ? sWidth - 8 : sWidth - bounds.width;
    targetY = sHeight - bounds.height;
  } else if (currentDockPosition === 'top-left') {
    targetX = isHidden ? 8 - bounds.width : 0;
    targetY = 0;
  } else if (currentDockPosition === 'bottom-left') {
    targetX = isHidden ? 8 - bounds.width : 0;
    targetY = sHeight - bounds.height;
  }
  return { x: targetX, y: targetY };
}

function animateWindow(targetX, targetY, durationMs = 200) {
  return new Promise((resolve) => {
    if (!mainWindow) return resolve();
    
    const bounds = mainWindow.getBounds();
    const startX = bounds.x;
    const startY = bounds.y;
    const distanceX = targetX - startX;
    const distanceY = targetY - startY;
    
    if (distanceX === 0 && distanceY === 0) return resolve();

    const steps = 15;
    const stepTime = durationMs / steps;
    let currentStep = 0;

    if (animationInterval) clearInterval(animationInterval);

    animationInterval = setInterval(() => {
      currentStep++;
      const progress = currentStep / steps;
      const easeOut = 1 - Math.pow(1 - progress, 3);
      const newX = Math.round(startX + (distanceX * easeOut));
      const newY = Math.round(startY + (distanceY * easeOut));
      
      const currentBounds = mainWindow.getBounds();
      mainWindow.setBounds({ x: newX, y: newY, width: currentBounds.width, height: currentBounds.height });

      if (currentStep >= steps) {
        clearInterval(animationInterval);
        mainWindow.setBounds({ x: targetX, y: targetY, width: currentBounds.width, height: currentBounds.height });
        resolve();
      }
    }, stepTime);
  });
}

async function slideIn(opts = {}) {
  if (!mainWindow) return;
  // The quest log (tracker.cjs) is independent: opening the panel never hides it; it steps off the panel instead.
  let slid = false;
  // How long opening takes, step by step (owner, Nov 20 2026: it felt slow): in the log as [open].
  const openT0 = Date.now();
  const openAt = () => `+${Date.now() - openT0}ms`;
  if (!isAppVisible) {
    if (opts.snapshot) {
      openSnapshot = { image: opts.snapshot, session: overlaySession + 1, at: Date.now() };
    } else if (snapshotOnOpen && !openingInProgress) {
      // Capture the game while it's still focused and running (a fraction of a second, capped at 700 ms). The panel
      // doesn't wait for it (owner, Nov 20 2026: opening took ~2 s; the capture alone is 0.5-0.65 s on an ultrawide):
      // it slides in at once without taking focus, kept out of captures meanwhile, so the snapshot is still the game
      // alone and a game that pauses on losing focus hasn't paused yet. Focus is taken once the capture is done.
      openingInProgress = true;
      isAppVisible = true;
      lastSlideInAt = Date.now();
      try { mainWindow.setContentProtection(true); } catch {}
      mainWindow.showInactive();
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
      spine.hide();
      if (answerCard) answerCard.setAway(false);
      console.log(`[open] showing ${openAt()}`);
      // The slide first, then the snapshot: taking it keeps this process busy, and the slide's steps stalled behind it
      // (measured Nov 20 2026: still moving at 0.73 s instead of 0.15 s).
      if (currentDockPosition !== 'undocked') {
        const c0 = getDockCoords(false);
        // (an animation cut short by another never resolves: at most 400 ms here)
        await Promise.race([animateWindow(c0.x, c0.y, 150), new Promise((r) => setTimeout(r, 400))]);
        slid = true;
        console.log(`[open] in place ${openAt()}`);
      }
      try {
        // Don't start a fallback after the panel is visible, or let a late
        // snapshot replace the reference for a newer question.
        const deadline = new AbortController();
        const image = await Promise.race([
          captureScreenImage(deadline.signal),
          new Promise((resolve) => setTimeout(() => { deadline.abort(); resolve(null); }, 700)),
        ]);
        openSnapshot = image ? { image, session: overlaySession + 1, at: Date.now() } : null;
      } catch (err) {
        openSnapshot = null;
      } finally {
        openingInProgress = false;
        // (seen in recordings and the player's own screenshots again)
        try { if (mainWindow && !mainWindow.isDestroyed() && !liveWatching) mainWindow.setContentProtection(false); } catch {}
      }
      console.log(`[open] snapshot ${openSnapshot ? 'taken' : 'none'} ${openAt()}`);
      if (!mainWindow || mainWindow.isDestroyed()) return;
      // Sent away again while the snapshot was being taken (slideOut cleared isAppVisible): it stays away.
      if (!isAppVisible) { overlaySession++; return; }
    }
    overlaySession++;
  }
  lastSlideInAt = Date.now();
  isAppVisible = true;
  spine.hide();
  if (answerCard) answerCard.setAway(false); // the orb goes with the spine
  // The window the player was in (the game), recorded before show()/focus() hand focus to the panel: by the time
  // take() looks, the panel usually has it already, so take() alone can't say where to give focus back on hide.
  const focusedBefore = focusHelper.other();
  mainWindow.show();
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.focus();
  // Take focus from the game (Windows won't let a background app do this on its own when the overlay was
  // opened with a controller), so the game stops reacting to controller input while the overlay is open.
  const takeT0 = Date.now();
  const previous = focusHelper.take(mainWindow) || focusedBefore;
  console.log(`[open] focused ${openAt()} (taking focus: ${Date.now() - takeT0}ms)`);
  if (previous) focusBeforeOverlay = previous;
  console.log(`[focus] open: recorded ${focusHelper.describe ? focusHelper.describe(focusBeforeOverlay) : focusBeforeOverlay} (before the panel: ${focusHelper.describe ? focusHelper.describe(focusedBefore) : focusedBefore})`);
  // macOS equivalent
  app.focus({ steal: true });
  
  if (currentDockPosition !== 'undocked' && !slid) {
    const coords = getDockCoords(false);
    animateWindow(coords.x, coords.y, 150).then(() => tracker.panelShown());
  } else {
    tracker.panelShown();
  }
}

/**
 * Where the open panel is (its final spot at the dock, even mid-slide), or null while it's away: the quest log steps
 * just outside it rather than being covered.
 */
function panelRect() {
  if (!isAppVisible || !mainWindow || mainWindow.isDestroyed()) return null;
  const b = mainWindow.getBounds();
  if (currentDockPosition === 'undocked') return b;
  const c = getDockCoords(false);
  return { x: c.x, y: c.y, width: b.width, height: b.height };
}

/**
 * The docked panel has slid away: hide its window (nothing of it stays on screen to catch the game's clicks) and show
 * the book spine on the dock edge instead. Skipped if the panel was opened again meanwhile.
 */
function parkPanel() {
  if (isAppVisible || !mainWindow || mainWindow.isDestroyed() || currentDockPosition === 'undocked') return;
  mainWindow.hide();
  showAway();
}

/**
 * The panel is away: the orb in the pop-up card's corner (answerCard.cjs; owner, Nov 19 2026: in place of the side tab
 * at the screen edge), or with the orb off in Settings, the book spine as before.
 */
function showAway() {
  console.log(`[orb] panel away: ${!answerCard ? 'no card window yet' : answerCard.orbOn() ? 'orb' : 'spine (orb off)'}`);
  if (answerCard) answerCard.setAway(true);
  if (answerCard && answerCard.orbOn()) {
    spine.hide();
    tracker.anchorChanged(); // an attached log's heads-ups go beside the orb
  } else spine.show();
}

/** Started with Windows: the panel never shows; it waits at its dock, away, with the orb (or the spine) out. */
function startAway() {
  if (!mainWindow || mainWindow.isDestroyed() || !isAppVisible) return;
  isAppVisible = false;
  if (currentDockPosition !== 'undocked') {
    const c = getDockCoords(true);
    const b = mainWindow.getBounds();
    mainWindow.setBounds({ x: c.x, y: c.y, width: b.width, height: b.height });
  }
  mainWindow.hide();
  showAway();
  mainWindow.webContents.send('panel-hidden');
  console.log('[startup] started with Windows: panel away');
}

function slideOut() {
  if (!mainWindow) return;
  isAppVisible = false;
  // Hand focus back to the game so it gets the controller again: the window recorded when the panel opened, else (the
  // panel opened itself at startup) the detected running game's window. Done once the panel has slid away, not before
  // (Noah, Nov 15 2026: about half a second before the slide started): finding and focusing the game's window blocks
  // this process, which held up the animation. The panel keeps focus while it slides, so the hand-back works the same.
  const recorded = focusBeforeOverlay;
  const giveBack = () => {
    if (isAppVisible || !mainWindow || mainWindow.isDestroyed()) return; // opened again meanwhile
    let handBack = recorded;
    const detected = !handBack ? focusHelper.windowInFolder(gameInstallDir(lastRunningAppId)) : null;
    if (detected) handBack = detected;
    focusHelper.restore(mainWindow, handBack, { detected: !!detected });
    // A player can keep Ask open to read. Verify the screenshot when focus returns.
    if (pendingRing) {
      const pending = pendingRing;
      setTimeout(() => {
        if (pendingRing !== pending || isAppVisible) return;
        pendingRing = null;
        if (Date.now() < pending.until) tryPrecisionRing(pending.picture);
      }, 140);
    }
  };
  // The panel keeps focus (out of sight) until every controller button is let go, so the press that closed it never
  // reaches the game (owner, Nov 17 2026: the controller must never fight the game).
  const released = () => (controllerService && controllerService.whenReleased ? controllerService.whenReleased() : Promise.resolve());
  focusBeforeOverlay = null;
  openSnapshot = null; // the snapshot only lives for one visit
  if (currentDockPosition !== 'undocked') {
    const coords = getDockCoords(true);
    animateWindow(coords.x, coords.y, 150).then(released).then(() => { giveBack(); parkPanel(); });
  } else {
    // Undocked: the panel goes and the book spine stays where it was (a click brings the panel back there).
    mainWindow.setOpacity(0);
    released().then(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      giveBack();
      if (!isAppVisible) mainWindow.hide();
      mainWindow.setOpacity(1);
      if (!isAppVisible) showAway();
    });
  }
  // The quest log stays as it is; one that stepped off the panel goes back to its own spot.
  tracker.panelHidden();
  if (!mainWindow.isDestroyed()) {
    mainWindow.webContents.send('panel-hidden');
    // The game is in view: an automatic Locate me that waited for it runs now.
    mainWindow.webContents.send('game-in-view', { returned: false });
    console.log('[panel] hidden: sent panel-hidden to the app');
  }
}

function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const screenWidth = primaryDisplay.workAreaSize.width;
  const windowWidth = 550;
  
  mainWindow = new BrowserWindow({
    width: windowWidth,
    height: 800,
    x: screenWidth - windowWidth,
    y: 0,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    icon: path.join(__dirname, isDev ? '../public/app-icon.ico' : '../dist/app-icon.ico'),
    alwaysOnTop: true,
    skipTaskbar: true,
    show: !startAwayAtLogin,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      // The Guides tab's web pages are their own locked-down views (guideBrowser.cjs), not <webview> tags.
      webviewTag: false,
      webSecurity: false,
      // Hidden while the panel is away (the spine shows instead): its timers (game detection, the tracker's updates)
      // must keep their pace.
      backgroundThrottling: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  attachEditMenu(mainWindow);
  // The app's "[panel] ..." diagnostics go to the desktop:dev output too.
  mainWindow.webContents.on('console-message', (event, level, message) => {
    if (typeof message === 'string' && message.startsWith('[panel]')) console.log(message);
  });

  // If the player clicks back into the game while the overlay stays open, the opening snapshot is stale:
  // the next question takes a fresh screenshot instead. (Focus changes right after opening are ignored.)
  mainWindow.on('blur', () => {
    if (isAppVisible && Date.now() - lastSlideInAt > 1000) openSnapshot = null;
  });

  mainWindow.on('resize', () => {
    if (mainWindow) {
      const bounds = mainWindow.getBounds();
      baseLogicalHeight = bounds.height / currentUiScale;
    }
    tracker.follow(); // an attached quest log keeps to the panel (UI scale, the achievements drawer)
  });
  // The panel moved (sliding to its dock, a new dock, dragged while undocked, onto another screen): an attached quest
  // log goes with it.
  mainWindow.on('move', () => tracker.follow());

  // The popped-out quest log: the app draws it into a window of its own (electron/logWindow.cjs).
  mainWindow.webContents.on('did-create-window', (w, details) => { logWindow.adopt(w, details); guardLinks(w.webContents, { home: 'about:blank', openInBrowser }); });
  guardLinks(mainWindow.webContents, { home: appHome(), openInBrowser, own: (details) => logWindow.openOptions(details) });

  if (startAwayAtLogin) mainWindow.webContents.once('did-finish-load', startAway);

  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}


// Right-click in a text box: spelling suggestions for a misspelled word (Windows' own spell checker), Add to dictionary,
// then Cut, Copy, Paste and Select all; on selected text elsewhere, Copy (owner, Nov 6 2026). Words in the app's language.
let editLabels = { cut: 'Cut', copy: 'Copy', paste: 'Paste', selectAll: 'Select all', addWord: 'Add to dictionary', noSuggestions: 'No spelling suggestions' };
ipcMain.on('set-edit-labels', (event, labels) => {
  if (labels && typeof labels === 'object') for (const k of Object.keys(editLabels)) if (typeof labels[k] === 'string' && labels[k]) editLabels[k] = labels[k].slice(0, 60);
});
function editMenuItems(wc, p) {
  const items = [];
  if (p.isEditable && p.misspelledWord) {
    for (const w of (p.dictionarySuggestions || []).slice(0, 6)) items.push({ label: w, click: () => wc.replaceMisspelling(w) });
    if (!items.length) items.push({ label: editLabels.noSuggestions, enabled: false });
    items.push({ label: editLabels.addWord, click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
    items.push({ type: 'separator' });
  }
  const f = p.editFlags || {};
  if (p.isEditable) {
    items.push({ label: editLabels.cut, role: 'cut', enabled: !!f.canCut });
    items.push({ label: editLabels.copy, role: 'copy', enabled: !!f.canCopy });
    items.push({ label: editLabels.paste, role: 'paste', enabled: !!f.canPaste });
    items.push({ type: 'separator' });
    items.push({ label: editLabels.selectAll, role: 'selectAll', enabled: !!f.canSelectAll });
  } else if (p.selectionText && p.selectionText.trim()) {
    items.push({ label: editLabels.copy, role: 'copy' });
  }
  return items;
}
function attachEditMenu(win) {
  win.webContents.on('context-menu', (event, p) => {
    const items = editMenuItems(win.webContents, p);
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
}

app.whenReady().then(() => {
  // Setup System Tray
  // Windows picks the right size from the .ico (a crisp 16 px in the tray); other systems use the PNG.
  const trayFile = process.platform === 'win32' ? 'app-icon.ico' : 'app-icon.png';
  const iconPath = path.join(__dirname, isDev ? `../public/${trayFile}` : `../dist/${trayFile}`);
  tray = new Tray(nativeImage.createFromPath(iconPath));
  tray.setToolTip('Quest Compendium');
  
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Show App', click: () => { slideIn(); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuiting = true; tracker.hide(); app.quit(); } }
  ]);
  tray.setContextMenu(contextMenu);
  
  tray.on('click', () => {
    if (isAppVisible) {
      slideOut();
    } else {
      slideIn();
    }
  });
  const { session } = require('electron');

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(true);
  });
  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    return true;
  });

  // The Guides tab's browser (guideBrowser.cjs): web tabs laid over the panel.
  createGuideBrowser({ getWindow: () => mainWindow });

  // Ads and trackers blocked in the Guides tab's browser (owner, Nov 17 2026: "with adblocker implemented").
  try {
    const { ElectronBlocker } = require('@ghostery/adblocker-electron');
  const fetch = require('cross-fetch');
  // Filter lists are cached on disk, so ads stay blocked even when the list download fails (offline, slow network).
  const fsp = require('fs').promises;
  ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
    path: path.join(app.getPath('userData'), 'adblocker-engine.bin'),
    read: fsp.readFile,
    write: fsp.writeFile,
  }).then((blocker) => {
    // blocker.enableBlockingInSession(session.defaultSession); // Removed to prevent double IPC registration crash
    blocker.enableBlockingInSession(session.fromPartition(GUIDE_PARTITION));
    console.log("Adblocker enabled for the Guides browser");
  }).catch((err) => console.error("Adblocker failed:", err));
  } catch(e) { console.error("Adblocker module missing, skipping adblocker initialization."); }

  
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = Object.assign({}, details.responseHeaders);
    Object.keys(responseHeaders).forEach((key) => {
      if (key.toLowerCase() === 'cross-origin-opener-policy' || key.toLowerCase() === 'cross-origin-embedder-policy') {
        delete responseHeaders[key];
      }
    });
    responseHeaders['Cross-Origin-Opener-Policy'] = ['unsafe-none'];
    responseHeaders['Cross-Origin-Embedder-Policy'] = ['unsafe-none'];
    callback({ responseHeaders });
  });

  // Visual answers (Nov 14 2026): YouTube's embedded player refuses pages without a web address ("Error 153: Video
  // player configuration error"), and the installed app's pages are files. Its player requests say they come from the
  // site, as the website's own player does; nothing else is changed.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/embed/*'] }, (details, callback) => {
    const requestHeaders = Object.assign({}, details.requestHeaders);
    if (!requestHeaders.Referer && !requestHeaders.referer) requestHeaders.Referer = 'https://questcompendium.com/';
    callback({ requestHeaders });
  });

  if (!isDev) {
    createWindow();
  } else {
    createWindow();
  }

  // The "free your mouse" tips (settings.mouseTips, sent by the app): many games lock the cursor to steer the camera, and
  // the show/hide shortcut is how players get it back. The quest log and the book spine name the shortcut, prominently
  // for the first 10 times the log appears, then as a subtle line, until dismissed. The app keeps the counts: the log's
  // appearances (at most one a minute) and dismissals are reported to it, and it sends the new state back.
  const tipMode = () => (mouseTips.dismissed ? 'off' : (mouseTips.logSeen || 0) < MOUSE_TIP_STRONG ? 'strong' : 'subtle');
  const tellApp = (payload) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('tracker-event', payload); };
  let lastTipSeenAt = 0;
  const onLogAppear = () => {
    if (tipMode() !== 'strong' || !hideKeysNow || Date.now() - lastTipSeenAt < 60_000) return;
    lastTipSeenAt = Date.now();
    tellApp({ type: 'mouse-tip', what: 'seen' });
  };
  ipcMain.on('set-mouse-tips', (event, tips) => {
    const t = tips && typeof tips === 'object' ? tips : {};
    const before = tipMode();
    mouseTips = { logSeen: Math.max(0, Number(t.logSeen) || 0), dismissed: t.dismissed === true };
    if (tipMode() === before) return;
    tracker.setMouseTip(tipMode());
  });

  // The objectives tracker drawn over the game (electron/tracker.cjs).
  tracker.init({
    app, ipcMain, screen, globalShortcut,
    getMainWindow: () => mainWindow,
    // The book icon opens the panel at its dock; the quest log stays where it is.
    onOpenPanel: () => { if (!isAppVisible) slideIn(); },
    getPanelRect: () => panelRect(),
    // Attached quest log: which side of the panel it goes on.
    getDock: () => currentDockPosition,
    // With the panel away: the spine the attached log (or its bookmark) sticks out of.
    getSpineAnchor: () => spine.anchor() || (answerCard && answerCard.anchor()),
    // The orb on: no ribbon at the screen edge for a popped-out log that's put away.
    hideRibbon: () => !!answerCard && answerCard.orbOn(),
    // A new tracker opens on the game's screen: the one the last screenshot came from.
    getDisplay: () => lastCaptureDisplay,
    // Processor share while it's open, next to the markers' (startPerfLog).
    onWindow: (w) => watchPerf('tracker', w),
    // The mouse tip: the log appeared (counted toward the prominent hint), or its × was clicked.
    onAppear: onLogAppear,
    onTipDismiss: () => tellApp({ type: 'mouse-tip', what: 'dismiss' }),
    // The tick / cycle shortcuts are registered while the quest log is on screen, and only then.
    onLogVisible: (visible) => syncTrackerKeys(visible),
  });
  tracker.setMouseTip(tipMode());
  tracker.setVisibleInRecordings(markersInRecordings);
  logWindow.init({ app, screen, getPanelRect: () => panelRect(), tell: tellApp });
  logWindow.setVisibleInRecordings(markersInRecordings);
  // Updates for the direct-download app (electron/updater.cjs; the Store updates its own package).
  initUpdater({ app, ipcMain });
  tracker.setScale(currentUiScale);
  // The hidden panel's spine on the dock edge (electron/spine.cjs): a click opens the panel. Its look (the theme's accent
  // and its label) comes from the app (set-look), so it follows the theme even when no quest log has been shown.
  let appLook = null;
  ipcMain.on('set-look', (event, look) => {
    const l = look && typeof look === 'object' ? look : {};
    const next = {
      accent: /^#[0-9a-fA-F]{3,8}$/.test(String(l.accent || '')) ? String(l.accent) : undefined,
      label: typeof l.label === 'string' && l.label.trim() ? l.label.trim().slice(0, 80) : undefined,
      tuckLabel: typeof l.tuckLabel === 'string' && l.tuckLabel.trim() ? l.tuckLabel.trim().slice(0, 80) : undefined,
    };
    if (JSON.stringify(next) === JSON.stringify(appLook)) return;
    appLook = next;
    spine.refresh();
    // The orb and the card take the theme's colour too (owner, Nov 19 2026: a green theme, a green orb).
    if (answerCard) answerCard.restyle();
  });
  spine.init({
    ipcMain, screen,
    onOpen: () => { if (!isAppVisible) slideIn(); },
    getDock: () => {
      const wa = screen.getPrimaryDisplay().workArea;
      const b = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null;
      return { position: currentDockPosition, panelHeight: b ? b.height : wa.height, workArea: wa, panelRect: b };
    },
    getTrackerBounds: () => tracker.getBounds(),
    raiseTracker: () => { tracker.raise(); logWindow.raise(); },
    onShown: () => tracker.anchorChanged(),
    // The attached quest log tucked in: its uncollected count on the book.
    getBadge: () => tracker.badgeCount(),
    getLook: () => {
      const t = tracker.getLook();
      return { accent: (appLook && appLook.accent) || t.accent, label: (appLook && appLook.label) || t.label };
    },
  });

  // The quick menu over the game (wheel.cjs): the controller's open combo always shows this ring, over the game or the
  // panel (owner, Nov 17 2026: wheel first). Asking from it with the panel away keeps the game in front: the answer
  // goes on the answer card (answerCard.cjs, never focused). Only the panel's own items bring the panel in.
  // The answer on the card, in the panel ("Open" on the card, Ctrl+Space with a card up, or the quick menu).
  const openAnswerInPanel = (a) => {
    answerCard.hide();
    Promise.resolve(slideIn()).then(() => {
      if (a && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('quick-action', `answer:${a.id}`);
    });
  };
  answerCard = createAnswerCard({
    display: () => gameDisplay() || screen.getDisplayNearestPoint(screen.getCursorScreenPoint()),
    onDismiss: () => { if (precisionProcess) endPrecision(); },
    // The card's words come with the quick menu's (the app sends both, in the player's language).
    strings: () => {
      const s = (quickWheel && quickWheel.strings()) || {};
      const card = s.card || {};
      // The keyboard hint names the player's own show / hide shortcut.
      // The theme's colour: the app's look (set-look, sent when the theme changes), else the quick menu's.
      // The orb's how-to-ask line names the quick menu's keys (none: the controller's combo only).
      return { ...card, keysOpen: String(card.keysOpen || '').replace('{keys}', hideKeysNow ? formatAccelerator(hideKeysNow) : 'Ctrl+Space'), askKeys: quickMenuKeysNow ? formatAccelerator(quickMenuKeysNow) : '', accent: (appLook && appLook.accent) || s.accent };
    },
    onAction: (what, a) => {
      if (what === 'open') openAnswerInPanel(a);
      // Go deeper from the Talk caption's own button (owner, Dec 1 2026: "a way to click go deeper with the orb"), as the
      // quick menu's Go deeper: the last thing said in Talk, as a full answer with a screenshot, on the answer card.
      if (what === 'deeper') goDeeper();
    },
    // The summary read aloud by the app (its voice setting), or stopped (null); the speaker button's choice is kept.
    onSpeak: (s) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('card-speak', s); },
    onSpeakPref: (on) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('card-speak-pref', !!on); },
    // The orb's menu (owner, Nov 19 2026): the panel, the quest log (as its shortcut does), the quick menu (as Alt+Q).
    // Step 2 (owner, Nov 19 2026): "Open the wheel" and the mouse resting on the orb open the quick menu's fan from it
    // (only open it: nothing in it is picked until the player picks); a click or the menu on the orb closes a fan the
    // mouse opened.
    // Talk listening, thinking or speaking over the game (Dec 1 2026): the game quieter meanwhile ('' = back to normal).
    onTalkMode: (m) => { if (m) gameVolume.duck(); else gameVolume.restore(); },
    // A Talk reply read to its end (step 2, Dec 1 2026): back and forth, listening 8 s for the player's answer.
    // Live's face (Dec 7 2026): its state back to the app (a real face speaking Live's voice: the app's own goes quiet).
    onFaceStatus: (st) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('live-face-status', st); },
    onTalkDone: () => {
      if (isAppVisible || pushTalking || talkListeningNow || (quickWheel && quickWheel.isOpen())) return;
      talkFromOrb('tauto', true);
    },
    onOrb: (what) => {
      console.log(`[orb] ${what} (panel ${isAppVisible ? 'shown' : 'away'}, menu ${quickWheel && quickWheel.isOpen() ? 'open' : 'closed'}, items ${quickWheel && quickWheel.hasItems() ? 'yes' : 'none'})`);
      // (A double click on the orb too: its first click opened the fan, which goes.)
      if (what === 'open') { if (quickWheel && quickWheel.isOpen()) quickWheel.close(); if (!isAppVisible) slideIn(); return; }
      if (what === 'log') return void tracker.toggle(null).then((r) => { if (r === 'empty' && !isAppVisible) slideIn(); }).catch(() => {});
      if (what === 'ask') return void openQuickMenu({ mode: 'mouse', from: 'menu' });
      // The orb's right-click: its menu (Dec 7 2026), in the quick menu's window, the mouse's or the keys'.
      if (what === 'menu') {
        if (quickWheel.isOpen()) return void quickWheel.showMenu();
        return void openQuickMenu({ mode: 'mouse', from: 'menu', view: 'menu' });
      }
      // Live from the orb's menu (Dec 3 2026): started or ended in the app (it has the game and the conversation).
      if (what === 'live') { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('quick-action', 'live-toggle'); return; }
      if (what === 'fan') return void openQuickMenu({ mode: 'mouse', from: 'hover' });
      // A click on the orb with no card to bring back: the fan (already open from resting on it: it stays).
      if (what === 'fan-click') { if (!quickWheel.isOpen()) openQuickMenu({ mode: 'mouse', from: 'hover' }); return; }
      if (what === 'busy' && quickWheel && quickWheel.fanMode() === 'mouse') quickWheel.close();
      // The orb HELD (owner, Dec 6 2026: "single mouse clicking the orb doing a quick question ... makes too many
      // accidental clicks that waste questions"): Talk while it's held, sent when it's let go, as the Quest Compendium
      // button held. A click: the fan (Talk is one pick away; opening it asks nothing), or, while Talk listens, send now.
      if (what === 'hold') {
        if (quickWheel && quickWheel.isOpen()) quickWheel.close();
        return void talkFromOrb('tstart');
      }
      if (what === 'hold-end') return void talkFromOrb('end');
      // A click on the face (owner, Dec 7 2026: "click the expanded circle when it pops up to ask another question"):
      // Live, or Quick with its face, listens until the player stops talking (a click while it listens sends now). Never
      // the fan over a face (owner, Dec 7 2026: "whenever he's up the radial wheel should go away").
      if (what === 'face') return void talkFromOrb(talkListeningNow ? 'end' : 'tauto');
      if (what === 'click') {
        if (talkListeningNow) return void talkFromOrb('end');
        if (!quickWheel.isOpen()) openQuickMenu({ mode: 'mouse', from: 'hover' });
      }
    },
  });
  /**
   * Talk over the game (owner, Dec 1 2026, "Desktop Orb Talk"): the app records and sends it (ChatArea 'qc-talk'),
   * the orb turns green while it listens (the app says when: talk-listening), and the reply is a caption under the orb.
   * 'tauto' listens until the player stops talking; 'tstart' until the button is let go ('end').
   */
  let talkListeningNow = false;
  /** A face (Live's or Quick's) is up in the orb's place: no fan from the orb meanwhile. */
  let faceUpNow = false;
  /** The listen now going keeps the Talk caption up (back and forth: talkFromOrb('tauto', true)). */
  let talkKeepCard = false;
  /** Live mode's state as the app last sent it ({on, listening, speaking, left}). */
  let liveOrbNow = { on: false };
  /** Go deeper (the quick menu's, or the Talk caption's button): the last Talk question as a full answer, on the card. */
  function goDeeper() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    // The question on the caption goes with it (owner, Dec 6 2026: "clicking go deeper in the answer card should
    // activate go deeper"): the full answer is to what the card shows, not whatever Talk message the app has last.
    const q = answerCard.lastTalkQuestion();
    askedQuietly(q || (quickWheel.strings() || {}).goDeeper || '');
    mainWindow.webContents.send('quick-action', q ? `talk-deeper|${q}` : 'talk-deeper');
  }
  function talkFromOrb(state, keepCard = false) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (state !== 'end') talkKeepCard = keepCard;
    // The renderer confirms when the mic actually opens. A denied or busy mic must leave the orb idle.
    mainWindow.webContents.send('quick-action', `talk-${state}`);
  }
  // The voices' loudness for the orb (Dec 1 2026: it moves with them), 20 a second while one is going.
  ipcMain.on('orb-level', (event, v) => {
    if (!answerCard || !mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    answerCard.level(Number(v) || 0);
  });
  ipcMain.on('talk-listening', (event, on) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    talkListeningNow = !!on;
    // (Back and forth keeps the reply's caption up while it listens, as talkFromOrb asked: it used to go the moment
    // the app said it was listening, taking Go deeper away from under the mouse. Owner, Dec 6 2026.)
    if (answerCard) answerCard.listening(!!on, !!on && talkKeepCard);
    if (!on) talkKeepCard = false;
  });
  // Live on the orb (owner, Dec 3 2026: "we also need the orb to do something to show that it's in live mode"): its
  // ring, and Live in the orb's menu when this account has it.
  ipcMain.on('live-orb', (event, o) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    liveOrbNow = o && typeof o === 'object' ? o : { on: false };
    if (answerCard) answerCard.live(liveOrbNow);
  });
  // Live's face in the orb (Dec 7 2026, owner-only test; the server only gives a real face's session to the owner).
  ipcMain.on('live-face', (event, m) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    // A face coming up takes the wheel away (it sits over the face's corner).
    if (m && m.type === 'start') { faceUpNow = true; if (quickWheel && quickWheel.isOpen()) quickWheel.close(); }
    else if (m && m.type === 'off') faceUpNow = false;
    if (answerCard) answerCard.face(m);
  });
  ipcMain.on('live-offered', (event, on) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    if (answerCard) answerCard.liveOffered(!!on);
  });
  answerCard.setRecordable(markersInRecordings); // in the player's own screenshots with the setting on (Nov 24 2026)
  // Asked over the game (the quick menu, or a keyboard shortcut with the panel away): the card shows the question,
  // thinking, and the answer lands there; the panel never comes in by itself (owner, Nov 17-18 2026).
  const askedQuietly = (label, mode = 'pad') => {
    if (isAppVisible) return;
    quietAskAt = Date.now();
    answerCard.thinking({ question: label, mode });
  };
  cardAsk = askedQuietly;
  cardOpen = () => {
    const a = answerCard.recent();
    if (!a || isAppVisible) return false;
    openAnswerInPanel(a);
    return true;
  };
  const showPanelFromPad = () =>
    Promise.resolve(slideIn()).then(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('controller-activated');
    });
  // From the wheel to the panel: the panel learns the game's window (the wheel had focus last, so slideIn can't tell).
  const wheelToPanel = () =>
    quickWheel.close(true).then((game) => {
      if (game) focusBeforeOverlay = game;
      return showPanelFromPad();
    });
  quickWheel = createWheel({
    focusHelper,
    // The pop-up answer's time runs again once the menu closes (and the orb stops glowing for the fan).
    onClose: () => { if (answerCard) { answerCard.readerFocus(false); answerCard.setFan(false); answerCard.resume(); } },
    onReaderFocus: (on) => answerCard.readerFocus(on),
    onReaderInput: (key) => answerCard.readerInput(key),
    display: () => gameDisplay() || screen.getDisplayNearestPoint(screen.getCursorScreenPoint()),
    whenReleased: () => (controllerService && controllerService.whenReleased ? controllerService.whenReleased() : Promise.resolve()),
    onChoose: (key) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (key === 'panel') return void wheelToPanel();
      // More of the answer on the card, right there (the game gets its focus back as the menu closes).
      if (key === 'more') {
        answerCard.more();
        return void quickWheel.close();
      }
      // Talk first on the fan (step 2, Dec 1 2026).
      if (key === 'talkback') return void quickWheel.close().then(() => talkFromOrb('tauto'));
      if (key === 'again') {
        answerCard.sayAgain();
        return void quickWheel.close();
      }
      if (key === 'tmute') {
        answerCard.stopReading();
        return void quickWheel.close().then(() => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('quick-action', 'talk-mute'); });
      }
      // Go deeper: the last thing said in Talk, asked as a full answer with a screenshot, on the answer card.
      if (key === 'deeper') return void quickWheel.close().then(() => goDeeper());
      // The last answer back on the card (Dec 1 2026: clicking the orb talks now, so this moved to the fan).
      if (key === 'last') {
        answerCard.recallLast();
        return void quickWheel.close();
      }
      // The orb's own two (its menu, Dec 7 2026): reading aloud off or on, and the orb away until the next answer.
      if (key === 'mute') {
        answerCard.toggleReadAloud();
        return void quickWheel.close();
      }
      if (key === 'hide') {
        answerCard.hideOrb();
        return void quickWheel.close();
      }
      // The next part of the answer read aloud (owner, Nov 23 2026).
      if (key === 'keep') {
        answerCard.keepReading();
        return void quickWheel.close();
      }
      // Back to the game (the wheel opened over the panel): the panel slides away and the game gets focus back.
      if (key === 'back') return void quickWheel.close(true).then(() => slideOut());
      // The answer on the card, in the panel.
      if (key === 'answer') {
        const a = answerCard.recent();
        answerCard.hide();
        return void wheelToPanel().then(() => {
          if (a && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('quick-action', `answer:${a.id}`);
        });
      }
      // These need the panel: it opens, then does them.
      if (key === 'type' || key === 'games') {
        return void wheelToPanel().then(() => mainWindow.webContents.send('quick-action', key));
      }
      // The rest happen where they are; asking ones (with the panel away) put their answer on the card.
      const label = (k) => ((quickWheel.items().find((i) => i.key === k) || {}).label || '');
      let action = key;
      if (key.startsWith('q:')) {
        const id = key.slice(2);
        const qs = quickWheel.strings().questions;
        const q = (Array.isArray(qs) ? qs : []).find((x) => x && x.key === id);
        askedQuietly(q ? q.label : '');
        action = `ask:${id}`;
      } else if (key === 'help' || key === 'shot') askedQuietly(label(key));
      quickWheel.close().then(() => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('quick-action', action);
      });
    },
    onTalk: (state) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (state === 'end') askedQuietly((quickWheel.strings() || {}).spoken || '');
      mainWindow.webContents.send('quick-action', `talk-${state}`);
    },
  });
  quickWheel.setRecordable(markersInRecordings); // in the player's own screenshots with the setting on (Nov 24 2026)
  // Voice from the quick menu ended by itself (the player stopped talking: it's sent; or it never got going): the menu
  // closes, and a sent question shows on the card as asking.
  // A spoken question with no words in it (owner, Dec 6 2026: never count a question that heard no words): the app
  // didn't send it; over the game, the card says so (and a "thinking" card for it goes).
  ipcMain.on('voice-nothing', (event) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || !answerCard || isAppVisible) return;
    quietAskAt = 0;
    if (answerCard.isThinking()) answerCard.hide();
    answerCard.note({
      title: cardWord('notHeard') || 'Didn\u2019t catch that',
      text: cardWord('notHeardBody') || 'No words were heard, so nothing was sent and no question was used.',
    });
  });
  ipcMain.on('voice-done', (event, state) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    if (quickWheel.voiceDone() && state === 'end') askedQuietly((quickWheel.strings() || {}).spoken || '');
  });

  // Dev builds only: tests drive the quick menu and the controller through this (scratchpad harness).
  if (isDev) global.__qcDev = {
    // The keyboard's Screenshot and ask / Help me here / show-hide shortcuts, as if pressed (the same code paths).
    keys: (k) => {
      if (k === 'hide') return toggleFromShortcut('CommandOrControl+Space');
      if (!isAppVisible) cardAsk(cardWord(k === 'shot' ? 'askShot' : 'askHelp'), 'keys');
      mainWindow.webContents.send(k === 'shot' ? 'trigger-auto-screenshot' : 'locate-key');
    },
    wheel: () => quickWheel, card: () => answerCard, controller: () => controllerService, openMenu: (how) => openQuickMenu(how), toggle: () => controllerService && controllerService._toggle && controllerService._toggle(), input: (evt) => controllerService && controllerService._input && controllerService._input(evt) };

  // Controller support: show/hide with a held button chord (even while a game is focused), and drive the
  // overlay with the controller while it's visible. See controller.cjs.
  // PlayStation controllers, wired or Bluetooth, read directly (XInput sees only Xbox-style pads): merged with them.
  sonyPads = createSonyPads();
  sonyPads.onKind((kind) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('controller-kind', kind); });
  sonyPads.start();
  // D-input controllers (an 8BitDo in D-input mode, most non-Xbox pads): read directly too, merged the same way.
  hidPads = createHidPads();
  hidPads.start();
  // Settings' button test (owner, Dec 2 2026: "Press the button you want to use"): an extra button pressed on a D-input
  // controller is reported there, so the player can make it the Quest Compendium button.
  hidPads.onExtra((button, key) => {
    qcButtonReport({ via: 'pad-button', button, fromPad: true, ...(hidPads.info(key) || {}) });
  });
  controllerService = createControllerService({
    extraPads: () => [...sonyPads.states(), ...hidPads.states()],
    isVisible: () =>
      (!!mainWindow && !mainWindow.isDestroyed() && isAppVisible && mainWindow.isVisible()) ||
      quickWheel.isOpen() ||
      // The Settings window, while it has focus (controller mode step 6: it's driven by the controller too).
      (!!settingsWindow && !settingsWindow.isDestroyed() && settingsWindow.isFocused()),
    // The quest log's tick / cycle buttons (Settings), while a game is focused: no mouse needed.
    // Locate me's button goes to the app; the tick and cycle buttons to the quest log.
    // (The controller's Help me here press is gone since Dec 2 2026, owner: "get rid of the help me here function
    // altogether"; that combo does nothing now.)
    onTrackerKey: (action) => {
      if (action === 'locate') return;
      tracker.key(action);
    },
    onToggle: () => toggleQuickMenu('pad'),
    // Hold B to go back to the game (owner, Nov 22 2026): only on the panel itself (the quick menu and Settings keep
    // B as it is). Held long enough, the panel slides away and the orb comes back.
    canHoldB: () => !!mainWindow && !mainWindow.isDestroyed() && isAppVisible && mainWindow.isVisible() && !quickWheel.isOpen() &&
      !(settingsWindow && !settingsWindow.isDestroyed() && settingsWindow.isFocused()),
    onHoldB: () => { if (isAppVisible) slideOut(); },
    onInput: (evt) => {
      if (quickWheel.isOpen()) return quickWheel.input(evt);
      if (settingsWindow && !settingsWindow.isDestroyed() && settingsWindow.isFocused()) return settingsWindow.webContents.send('controller-input', evt);
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('controller-input', evt);
    },
  });

  /**
   * The quick menu, from the controller's combo ('pad') or the keyboard's quick menu shortcut ('keys', Settings:
   * quickMenuShortcut, default Alt+Q; owner Nov 18 2026: the wheel helps immersion with or without a controller).
   * Open: it closes. With the keyboard, `keys` names the shortcut's keys: holding them, the mouse points (from where
   * the cursor was) and letting go picks; a tap leaves it open to pick with the arrows and Enter, or a click.
   */
  const QC_DOUBLE_MS = 500;
  let quickMenuOpenedAt = 0;
  function toggleQuickMenu(mode, keys) {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      // The Quest Compendium button's test in Settings (owner, Nov 22 2026): the press is reported there, nothing opens.
      // 'button': the Quest Compendium button's own key (Settings: qcButtonKey, default Scroll Lock), always the controller.
      const fromPad = mode === 'button' || (mode === 'keys' && padUsedRecently());
      if (qcButtonReport({ via: mode, keys: keys || '', fromPad: mode === 'pad' || fromPad })) return;
      // A double press of the Quest Compendium button (owner, Dec 12 2026: "make a double press of the QC button
      // also bring up the full window"): pressed again within QC_DOUBLE_MS of opening the menu, the menu goes and the
      // panel opens. (Not the keyboard's shortcut, nor the controller combo, which is itself a double-tap.)
      const doubleable = mode === 'button';
      if (quickWheel.isOpen() && doubleable && Date.now() - quickMenuOpenedAt < QC_DOUBLE_MS) {
        quickMenuOpenedAt = 0;
        console.log(`[wheel] double press (${mode}): the panel`);
        void wheelToPanel();
      } else if (quickWheel.isOpen()) {
        quickWheel.close();
      } else if (quickWheel.hasItems()) {
        // The shortcut sent by a controller's macro button (a back paddle set to Alt+Q, the controller used a moment
        // ago): the quick menu for the controller, driven by the sticks, not the hold-and-point of the keyboard.
        openQuickMenu(mode === 'keys' && !fromPad ? { mode: 'keys', keys: acceleratorKeys(keys) } : { mode: 'pad' });
        if (doubleable) quickMenuOpenedAt = Date.now();
      } else if (isAppVisible) {
        slideOut();
      } else {
        // The app hasn't sent the menu yet: the panel, as before.
        showPanelFromPad();
      }
  }
  /**
   * Opens the quick menu (never toggles, never picks: owner, Nov 19 2026, "the radial wheel is how players will select
   * actions when the main overlay is away", and opening it must never ask anything by itself). `how`: { mode: 'pad' },
   * { mode: 'keys', keys } or { mode: 'mouse', from: 'hover' | 'menu' } (the orb). With the orb on and the panel away
   * it's the fan from the orb's corner (wheel.cjs); otherwise the full ring in the middle, as before. The mouse opens
   * only the fan.
   */
  /**
   * What the quick menu holds now (owner, Dec 7 2026): the wheel (Quick, Full, Type; after a Quick reply, Go deeper as a
   * small fourth) and the menu, in groups: this answer's own actions, then Live, Suggested questions and the quest log,
   * then the panel, Mute read-aloud, Settings and Hide. Labels come from the app (localized).
   */
  function quickMenuParts() {
    const s = quickWheel.strings() || {};
    const all = quickWheel.items();
    const pick = (k) => all.find((i) => i.key === k);
    const overGame = !isAppVisible;
    const talkReply = overGame && answerCard.orbOn() && answerCard.talkRecent() && !!s.goDeeper;
    const wheel = ['talk', 'speak', 'type'].map(pick).filter(Boolean);
    // (Not on the wheel after a Quick reply: owner, Dec 7 2026, "the full answer pops up as equal to the other choices.
    // What if you just put it where the go deeper button used to be?": the reply's caption, and first in the menu.)
    const menu = [];
    const add = (group, it) => { if (it && it.label) menu.push({ key: it.key, label: it.label, group, ...(it.on !== undefined ? { on: it.on } : {}) }); };
    if (talkReply) {
      add('answer', { key: 'deeper', label: s.goDeeper });
      add('answer', { key: 'again', label: s.sayAgain });
      add('answer', { key: 'tmute', label: answerCard.talkVoiceOn() ? s.talkMute : s.talkUnmute });
    } else if (overGame && (answerCard.recent() || (answerCard.orbOn() && answerCard.hasLast()))) {
      // Keep reading first (owner, Nov 23 2026): the answer is read a part at a time, and this reads the next.
      if (answerCard.canKeepReading()) add('answer', { key: 'keep', label: s.keepReading });
      if (answerCard.canMore()) add('answer', { key: 'more', label: s.moreAnswer });
      if (answerCard.recent()) add('answer', { key: 'answer', label: s.openAnswer });
      else if (answerCard.hasLast()) add('answer', { key: 'last', label: s.lastCard });
    }
    // Live was first here on Dec 3 2026. The owner paused that trial for 1.2.
    for (const k of ['questions','log']) add('go', pick(k));
    const panel = pick('panel');
    if (panel) add('go', isAppVisible ? { key: 'back', label: s.backToGame || panel.label } : panel);
    if (overGame && answerCard.orbOn()) add('app', { key: 'mute', label: s.mute, on: answerCard.readAloudOn() });
    add('app', pick('settings'));
    if (overGame && answerCard.orbOn()) add('visibility', { key: 'hide', label: s.hide });
    return { wheel, menu };
  }
  function openQuickMenu(how) {
      if (!mainWindow || mainWindow.isDestroyed() || quickWheel.isOpen() || !quickWheel.hasItems()) {
        console.log(`[wheel] not opened (${how.mode}): ${quickWheel.isOpen() ? 'already open' : !quickWheel.hasItems() ? 'no items from the app yet' : 'no window'}`);
        return;
      }
      // No fan while a face is up (owner, Dec 7 2026: "sometimes the radial wheel is covering his face a bit so
      // whenever he's up the radial wheel should go away"); the orb's right-click menu still opens.
      if (faceUpNow && how.from === 'hover') { console.log('[wheel] no fan: a face is up'); return; }
      const fanAt = !isAppVisible && answerCard.orbOn() ? answerCard.fanAnchor() : null;
      if (how.mode === 'mouse' && !fanAt) {
        console.log(`[wheel] no fan from the orb: panel ${isAppVisible ? 'shown' : 'away'}, orb ${answerCard.orbOn() ? 'on' : 'off'}`);
        return;
      }
      // The controller's combo (or the keyboard's shortcut) stops the voice at once (owner, Nov 23 2026: "we will need
      // to be able to mute immediately"; holding B would press B in the game too). Keep reading then starts that part
      // again. (The mouse resting on the orb doesn't: it opens the fan without meaning to stop anything.)
      // In the controller menu stop the voice but keep the text in view for paging.
      if (how.mode !== 'mouse') answerCard.stopReading(how.mode === 'pad' && !isAppVisible);
      // Always the quick menu, over the game or the panel (owner, Nov 17 2026: wheel first), split in two (owner, Dec 7
      // 2026: "make the radial wheel just show quick and full questions and then some way to bring up the keyboard ...
      // Everything else can be placed in a right click on the orb"): the wheel is Quick, Full and Type, always in the
      // same places; the rest is the menu (Y, Tab, or a right-click on the orb). After a Quick reply, Full answer is the
      // reply caption's button and first in the menu, never on the wheel ("not front and center anymore").
      const { wheel: items, menu } = quickMenuParts();
      // The card stays where it is (it's in a corner); its time stops while the menu is open. With a card out, the
      // fan flares from the card's inner corner instead of folding it (its first items act on it).
      answerCard.pause();
      if (fanAt) answerCard.setFan(true);
      // A controller that's only a controller while the game has focus (seen this session, below): the menu leaves the
      // game focused, or the controller would stop working the moment it opened. No controller the app can read at all
      // (owner, Dec 2 2026: an 8BitDo in DirectInput mode with a game that talks to Steam Input itself, so Windows never
      // shows it as a controller; only its back button works, as the \ key Steam sends): the game keeps focus too, so
      // that button still closes the menu, and the menu is picked from with the mouse.
      const pad = how.mode === 'pad' && !isAppVisible;
      const padsBefore = controllerService && controllerService.padCount ? controllerService.padCount() : 0;
      const shown = pad && padsBefore === 0 ? { ...how, noFocus: true, noPad: true }
        : pad && padOnlyWithGame ? { ...how, noFocus: true } : { ...how };
      if (pad && padsBefore === 0) console.log('[wheel] no controller the app can read: the game keeps focus, pick with the mouse');
      // One ring, all of it out at once (owner, Dec 2 2026). Pointed at as it opens (how.point: the voice shortcut's tap
      // points at Quick, Dec 6 2026).
      const pointAt = how.point ? items.findIndex((i) => i.key === how.point) : -1;
      // The key that talks when held, for the menu's hint (owner, Dec 6 2026: "include the keyboard shortcut ... in the
      // prompt").
      shown.talkKey = qcTalkKeyName();
      // The menu goes along; how.view 'menu' (the orb's right-click) opens on it.
      shown.reader = pad && !shown.noFocus && answerCard.hasReader();
      shown.menu = menu;
      if (how.view === 'menu') shown.view = 'menu';
      const s = quickWheel.strings() || {};
      quickWheel.show(items, fanAt
        ? { ...shown, fan: { ...fanAt, accent: (appLook && appLook.accent) || s.accent || '', oneLevel: true, inner: items.length, ...(pointAt >= 0 ? { point: pointAt } : {}) } }
        : { ...shown, ...(pointAt >= 0 ? { select: pointAt } : {}) });
      if (pad && !padOnlyWithGame && padsBefore > 0) watchPadOnFocus();
  }
  /**
   * The controller vanished when the quick menu took focus (owner, Dec 2 2026: "it just gets stuck and I can't use the
   * joy stick ... I can't even exit it"; an 8BitDo in DirectInput mode, which Steam Input makes a controller only for the
   * game in front and a mouse and keys for anything else): the game gets focus back with the menu still up, the
   * controller comes back, and from then on the menu opens without taking focus. Watched for 1.5 s after opening.
   */
  let padOnlyWithGame = false;
  function watchPadOnFocus() {
    const started = Date.now();
    const iv = setInterval(() => {
      if (!quickWheel.isOpen() || Date.now() - started > 1500) return clearInterval(iv);
      if (controllerService.padCount() > 0) return;
      clearInterval(iv);
      padOnlyWithGame = true;
      console.log('[wheel] the controller went away when the menu took focus (Steam Input): the game gets focus back');
      quickWheel.giveFocusBack();
      // Find it again as soon as it's back (it usually is within a moment), not on the next scan in two seconds.
      const back = Date.now();
      const look = setInterval(() => {
        controllerService.rescan();
        if (controllerService.padCount() > 0 || Date.now() - back > 3000) clearInterval(look);
      }, 100);
    }, 50);
  }
  /** The controller was used within the last 20 seconds (a macro button's shortcut then belongs to the controller). */
  function padUsedRecently() {
    const at = controllerService && controllerService.lastActiveAt ? controllerService.lastActiveAt() : 0;
    return !!at && Date.now() - at < 20000;
  }
  // Settings' "Test my button" (owner, Nov 22 2026): while on, the quick menu's shortcut and combo are reported to
  // Settings instead of opening the menu. Off again when Settings closes or after two minutes.
  // From the Settings window or the panel's own Settings (owner, Dec 2 2026: the test in the panel's Settings never
  // registered: only the window was listened to). The results go back to whichever one started it.
  let qcButtonTesting = false;
  let qcButtonTester = null; // the page that started the test (its webContents)
  let qcButtonTestTimer = null;
  ipcMain.on('qc-button-test', (event, on) => {
    const fromSettings = !!settingsWindow && !settingsWindow.isDestroyed() && event.sender === settingsWindow.webContents;
    const fromPanel = !!mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents;
    if (!fromSettings && !fromPanel) return;
    // (Turning off only counts from the one that turned it on.)
    if (!on && qcButtonTester && qcButtonTester !== event.sender) return;
    qcButtonTesting = !!on;
    qcButtonTester = on ? event.sender : null;
    clearTimeout(qcButtonTestTimer);
    if (qcButtonTesting) qcButtonTestTimer = setTimeout(() => { qcButtonTesting = false; qcButtonTester = null; }, 120000);
  });
  /** A Settings test result, to the page that started the test. */
  function qcButtonReport(info) {
    if (!qcButtonTesting || !qcButtonTester || qcButtonTester.isDestroyed()) return false;
    qcButtonTester.send('qc-button-pressed', info);
    return true;
  }
  /** A shortcut's keys as the page's KeyboardEvent.key names, lower case ('Alt+Q' -> ['alt', 'q']): letting any go picks. */
  function acceleratorKeys(acc) {
    const names = { commandorcontrol: 'control', cmdorctrl: 'control', ctrl: 'control', control: 'control', alt: 'alt', option: 'alt', shift: 'shift', super: 'meta', meta: 'meta', cmd: 'meta', command: 'meta', space: ' ', plus: '+' };
    return String(acc || '').split('+').map((k) => k.trim().toLowerCase()).filter(Boolean).map((k) => names[k] || k);
  }
  // The keyboard's quick menu shortcut (registered with the others in update-shortcuts).
  const registerQuickMenuShortcut = (keys) => {
    let ok = false;
    try { ok = globalShortcut.register(keys, () => toggleQuickMenu('keys', keys)); } catch (err) { console.error(`[wheel] couldn't register ${keys}:`, err && err.message); }
    quickMenuKeysNow = ok ? keys : '';
    if (!ok) console.warn(`[wheel] ${keys} is taken (by another app or shortcut); the quick menu shortcut isn't set`);
    return ok;
  };
  registerQuickMenuShortcut('Alt+Q');
  // The voice shortcut tapped over the game (Dec 6 2026): the quick menu, Talk pointed at (A, Enter or a click takes
  // it); pressed again while it's up, it closes.
  voiceKeyTap = () => {
    if (quickWheel.isOpen()) return void quickWheel.close();
    openQuickMenu({ mode: 'keys', keys: [], point: 'talk' });
  };
  /**
   * The Quest Compendium button's key (owner, Nov 22 2026): one plain key games don't use, sent by a back paddle or macro
   * button (Steam Input presses modifier combos like Alt+Q unreliably). In a game (Dec 1 2026): a tap opens the quick menu
   * for the controller (only with the game in front), a hold is push-to-talk; with the panel open, a hold opens the menu.
   * Default backslash (the key under Backspace); 'off', or the quick menu's own shortcut, adds nothing.
   */
  const QC_HOLD_MS = 450;
  let qcKeyWatch = null;
  // The Quest Compendium button's key as the quick menu names it ("Hold the orb or \\ to talk", owner, Dec 6 2026);
  // '' when it's off or can't be watched.
  const QC_KEY_NAMES = { Backslash: '\\', Scrolllock: 'Scroll Lock', Insert: 'Insert' };
  qcTalkKeyName = () => (qcKeyWatch && qcKeyWatch.ok && QC_KEY_NAMES[qcKeyNow]) || '';
  let qcKeyNow = '';
  let pushTalking = false;
  const registerQcButtonKey = (keys) => {
    if (qcKeyWatch) { qcKeyWatch.stop(); qcKeyWatch = null; }
    qcKeyNow = keys || '';
    if (!keys || keys === 'off' || keys === quickMenuKeysNow) return false;
    // Watched, not claimed (keyHeld.cjs): typing the key still works everywhere. Opening takes a HOLD (owner, Nov 22
    // 2026: no accidental opens); a press while the menu is open closes it.
    qcKeyWatch = watchKey(keys, QC_HOLD_MS, {
      onPress: () => {
        if (quickWheel.isOpen() && !qcButtonTesting) { toggleQuickMenu('button', keys); return 'handled'; }
        return '';
      },
      // Held with the panel away and the orb out (owner, Dec 1 2026: push-to-talk): Talk while it's held, sent when
      // it's let go. Otherwise (the panel up, the orb off, Settings' test), the quick menu as before.
      onHold: () => {
        if (!isAppVisible && answerCard && answerCard.orbOn() && !qcButtonTesting && !quickWheel.isOpen()) {
          pushTalking = true;
          answerCard.stopReading();
          return void talkFromOrb('tstart');
        }
        toggleQuickMenu('button', keys);
      },
      onRelease: () => {
        if (!pushTalking) return;
        pushTalking = false;
        talkFromOrb('end');
      },
      // A tap (owner, Dec 1 2026: "a single click of the \ shortcut brings up the radial and holding it talks"): the
      // quick menu, but only with the panel away and the game in front, so a backslash typed in any other app (or the
      // panel) stays just a backslash. Settings' test reports it.
      onShort: () => {
        if (qcButtonReport({ via: 'short', keys, fromPad: true })) return;
        if (!isAppVisible && !quickWheel.isOpen() && gameInFront()) toggleQuickMenu('button', keys);
      },
      // A D-input controller's back paddle, read directly (hidPads.cjs; owner, Dec 2 2026): the same button, with no
      // Steam Input key mapping needed.
      alsoDown: () => !!hidPads && hidPads.paddleDown(),
    });
    if (!qcKeyWatch.ok) console.warn(`[qc-button] can't watch ${keys}`);
    return qcKeyWatch.ok;
  };
  registerQcButtonKey('Backslash');

  // The show/hide shortcut (Settings: hideAppShortcut, default Ctrl+Space), the same toggle whether the game or the
  // panel has focus. Registered here until the app sends its settings (update-shortcuts), then re-registered there.
  const toggleFromShortcut = (keys) => {
    console.log(`[panel] hide shortcut (${keys}): ${isAppVisible ? 'hiding' : 'showing'} the panel`);
    if (isAppVisible) slideOut();
    else if (cardOpen()) {
      // A pop-up answer was up: the panel opens at it.
    } else {
      slideIn();
      // The panel's "Mouse unlocked" toast (the app shows it the first 10 times).
      tellApp({ type: 'mouse-tip', what: 'shortcut-open', keys: formatAccelerator(keys) });
    }
  };
  const registerHideShortcut = (keys) => {
    let ok = false;
    try { ok = globalShortcut.register(keys, () => toggleFromShortcut(keys)); } catch (err) { console.error(`[panel] couldn't register ${keys}:`, err && err.message); }
    if (!ok) console.warn(`[panel] ${keys} is taken (by another app or shortcut); the show/hide shortcut isn't set`);
    return ok;
  };
  hideKeysNow = registerHideShortcut('CommandOrControl+Space') ? 'CommandOrControl+Space' : '';
  tracker.setKeys(hideKeysNow);

  ipcMain.on('update-shortcuts', (event, shortcuts) => {
    globalShortcut.unregisterAll();
    trackerKeysOn = [];
    trackerKeys = {
      // tick: the "next step" key (Now moves on; Nov 20 2026, no tick boxes). The highlight key went with the ticks.
      tick: shortcuts.trackerTickShortcut || 'CommandOrControl+Shift+Enter',
      next: '',
    };
    appKeys = [shortcuts.hideAppShortcut, shortcuts.voiceInputShortcut, shortcuts.autoScreenshotShortcut, shortcuts.questLogShortcut, shortcuts.locateShortcut || 'CommandOrControl+Shift+K', shortcuts.findMarkersShortcut || 'CommandOrControl+Shift+M'].filter(Boolean);

    // Always ensure a show/hide shortcut exists: the player's, else Ctrl+Space.
    const hideAppCmd = shortcuts.hideAppShortcut || 'CommandOrControl+Space';
    let hideKeys = registerHideShortcut(hideAppCmd) ? hideAppCmd : '';
    if (!hideKeys && hideAppCmd !== 'CommandOrControl+Space' && registerHideShortcut('CommandOrControl+Space')) hideKeys = 'CommandOrControl+Space';
    // The tracker's hint names the shortcut that opens the panel.
    hideKeysNow = hideKeys;
    tracker.setKeys(hideKeys);
    console.log(`[panel] show/hide shortcut: ${hideKeys || `none (${hideAppCmd} and Ctrl+Space are taken)`}`);
    
    // The quick menu from the keyboard (Settings: quickMenuShortcut, default Alt+Q; "off" for none).
    quickMenuKeysNow = '';
    if (shortcuts.quickMenuShortcut !== 'off') registerQuickMenuShortcut(shortcuts.quickMenuShortcut || 'Alt+Q');
    registerQcButtonKey(shortcuts.qcButtonKey || 'Backslash');

    const voiceCmd = shortcuts.voiceInputShortcut || 'CommandOrControl+Shift+V';
    try {
      globalShortcut.register(voiceCmd, () => onVoiceKey(voiceCmd));
    } catch (err) {
      console.error("Failed to register voiceInputShortcut", err);
    }

    const autoScreenshotCmd = shortcuts.autoScreenshotShortcut || 'CommandOrControl+Shift+S';
    try {
      globalShortcut.register(autoScreenshotCmd, () => {
        if (mainWindow) {
          // With the panel away, the answer pops up over the game instead (owner, Nov 18 2026).
          if (!isAppVisible) cardAsk(cardWord('askShot'), 'keys');
          mainWindow.webContents.send('trigger-auto-screenshot');
        }
      });
    } catch (err) {
      console.error("Failed to register autoScreenshotShortcut", err);
    }
    // The quest log: shown or put away (Settings: questLogShortcut, default Ctrl+Shift+L), from the game or the panel.
    // Attached, put away is its bookmark on the panel's edge (or the spine's); popped out, the ribbon at the screen edge.
    const questLogCmd = shortcuts.questLogShortcut || 'CommandOrControl+Shift+L';
    try {
      if (!globalShortcut.register(questLogCmd, () => { tracker.toggle(null).catch(() => {}); })) console.warn(`[tracker] ${questLogCmd} is taken; the quest log shortcut isn't set`);
    } catch (err) {
      console.error('Failed to register questLogShortcut', err);
    }
    // (No Help me here / Locate me shortcut and no Find markers shortcut since Dec 2 2026, owner: "get rid of the help me
    // here function altogether", where the player is found by itself, and markers are off.)
    // The owner's picture capture (Ctrl+Shift+P): sent only when the signed-in account is an admin.
    if (shortcuts.ownerCaptureShortcut) {
      try {
        if (!globalShortcut.register(shortcuts.ownerCaptureShortcut, () => { startOwnerCapture().catch((e) => console.warn('[capture] failed:', e && e.message)); })) console.warn(`[capture] ${shortcuts.ownerCaptureShortcut} is taken`);
      } catch (err) {
        console.error('Failed to register ownerCaptureShortcut', err);
      }
    }
    // The quest log's tick / cycle shortcuts, if it's on screen now.
    syncTrackerKeys(tracker.isLogVisible());
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  gameVolume.stop(); // every app's volume back as it was
  tracker.hide();
  if (controllerService) controllerService.stop();
  globalShortcut.unregisterAll();
});

// Hold to talk with the keyboard (the voice shortcut, Settings): a global shortcut only reports presses, but while the
// keys are held Windows repeats them, so presses arriving close together mean "held". Holding starts a voice question
// and letting go sends it (with a fresh screenshot; the answer is read aloud: immersive mode). A single tap without
// repeats still works as before: tap to start, tap again to send.
const voiceKey = { active: false, held: false, last: 0, releaseTimer: null };
let voiceKeyTap = () => {};
let qcTalkKeyName = () => '';
/**
 * The voice shortcut over the game (owner, Dec 6 2026, with the orb's hold-to-talk: stray presses shouldn't use
 * questions): HELD, it listens until it's let go, then asks (as before: a spoken question, answered on the card); a TAP
 * opens the quick menu with Talk pointed at, so a stray press asks nothing. The key coming up is watched (keyHeld.cjs),
 * not guessed from the keyboard's repeats. With the panel up, or no way to watch the key, it's as before (voiceKeyToggle).
 */
const VOICE_HOLD_MS = 300;
let voiceWatch = null;
function onVoiceKey(acc) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (voiceWatch) return; // (its repeats while it's held)
  const vk = vkOfAccelerator(acc);
  if (isAppVisible || voiceKey.active || !vk || isDown(vk) === null) return void voiceKeyToggle();
  const t0 = Date.now();
  let holding = false;
  voiceWatch = setInterval(() => {
    const live = mainWindow && !mainWindow.isDestroyed();
    if (live && isDown(vk) === true && Date.now() - t0 < 120000) {
      if (!holding && Date.now() - t0 >= VOICE_HOLD_MS) {
        holding = true;
        Object.assign(voiceKey, { active: true, held: true, last: Date.now(), quiet: !isAppVisible });
        mainWindow.webContents.send('trigger-voice-input-start');
      }
      return;
    }
    clearInterval(voiceWatch);
    voiceWatch = null;
    if (!live) return;
    if (!holding) return void voiceKeyTap();
    voiceKey.active = false;
    voiceKey.held = false;
    if (voiceKey.quiet) cardAsk(cardWord('askSpoken'), 'keys');
    voiceKey.quiet = false;
    mainWindow.webContents.send('trigger-voice-input-stop');
  }, 30);
}
function voiceKeyToggle() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const t = Date.now();
  const send = (state) => mainWindow.webContents.send(state === 'start' ? 'trigger-voice-input-start' : 'trigger-voice-input-stop');
  const finish = () => {
    clearTimeout(voiceKey.releaseTimer);
    voiceKey.active = false; voiceKey.held = false;
    if (voiceKey.quiet) cardAsk(cardWord('askSpoken'), 'keys');
    voiceKey.quiet = false;
    send('stop');
  };
  if (!voiceKey.active) {
    // With the panel away, the answer pops up over the game (owner, Nov 18 2026).
    Object.assign(voiceKey, { active: true, held: false, last: t, quiet: !isAppVisible });
    send('start');
    return;
  }
  const gap = t - voiceKey.last;
  voiceKey.last = t;
  if (voiceKey.held || gap < 150) {
    // Key repeat: still held. Sent when the repeats stop (the keys were let go).
    voiceKey.held = true;
    clearTimeout(voiceKey.releaseTimer);
    voiceKey.releaseTimer = setTimeout(finish, 350);
    return;
  }
  // The first repeat comes after the keyboard's repeat delay; a deliberate second tap looks the same until the next
  // press shows whether more repeats follow.
  clearTimeout(voiceKey.releaseTimer);
  voiceKey.releaseTimer = setTimeout(() => { if (!voiceKey.held) finish(); }, 160);
}

// The panel slides away (hold-to-talk sends and goes back to the game; the answer is read aloud).
ipcMain.on('hide-panel', () => { if (isAppVisible) slideOut(); });
// The popped-out quest log's Ask / open buttons: the panel comes out to answer.
ipcMain.on('show-panel', () => { if (!isAppVisible) slideIn(); });

// The quest log's tick / cycle shortcuts (Settings: trackerTickShortcut, trackerNextShortcut). They're global, so they
// are registered only while the log is on screen (a log put away or no game: the keys stay free for other apps), and
// never when they're the same as one of the app's other shortcuts.
let trackerKeys = { tick: 'CommandOrControl+Shift+Enter', next: '' };
let trackerKeysOn = [];
let appKeys = [];
const sameKeys = (a, b) => String(a || '').replace(/CmdOrCtrl|CommandOrControl/gi, 'Ctrl').toLowerCase() === String(b || '').replace(/CmdOrCtrl|CommandOrControl/gi, 'Ctrl').toLowerCase();
function syncTrackerKeys(visible) {
  for (const k of trackerKeysOn) { try { globalShortcut.unregister(k); } catch (_) {} }
  trackerKeysOn = [];
  if (!visible) return;
  for (const [action, keys] of Object.entries(trackerKeys)) {
    if (!keys || appKeys.some((k) => sameKeys(k, keys)) || trackerKeysOn.some((k) => sameKeys(k, keys))) continue;
    try {
      if (globalShortcut.register(keys, () => tracker.key(action))) trackerKeysOn.push(keys);
      else console.warn(`[tracker] ${keys} is taken; the quest log's ${action} shortcut isn't set`);
    } catch (err) { console.warn(`[tracker] couldn't register ${keys}:`, err && err.message); }
  }
}

// The show/hide shortcut as registered ('' = none) and the mouse tips' state (from the app's settings.mouseTips).
let hideKeysNow = '';
let mouseTips = { logSeen: 0, dismissed: false };
const MOUSE_TIP_STRONG = 10;
const { formatAccelerator } = require('./accelerator.cjs');

const checkSteam = process.platform === 'win32' ? require('./steamRunning.cjs').createSteamCheck() : null;
const fs = require('fs');
const os = require('os');
let lastRunningAppId = 0;
let activeSteamGame = null;
let activeNameResolved = true;
let lastNameAttempt = 0;

// Steam tools that show up as the "running app" but aren't games.
const NON_GAME_APP_IDS = new Set([
  228980,  // Steamworks Common Redistributables (runs installers when a game launches)
  250820,  // SteamVR
  1070560, 1391110, 1628350, // Steam Linux Runtime
  1493710, 961940, 1887720, 2348590, // Proton versions
]);

const gameNameCache = new Map();

/** Steam's install folder(s) and every library folder, so names can be read from local manifests. */
function steamLibraryFolders() {
  const roots = [];
  if (process.platform === 'win32') {
    roots.push('C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam');
    try {
      const out = require('child_process').execSync('reg query HKCU\\Software\\Valve\\Steam /v SteamPath', { encoding: 'utf8', timeout: 3000, windowsHide: true });
      const m = out.match(/SteamPath\s+REG_SZ\s+(.+)/);
      if (m) roots.unshift(m[1].trim().replace(/\//g, '\\'));
    } catch (_) { /* fall back to default locations */ }
  } else {
    roots.push(path.join(os.homedir(), '.steam', 'steam'), path.join(os.homedir(), '.local', 'share', 'Steam'));
  }
  const libs = new Set();
  for (const root of roots) {
    const steamapps = path.join(root, 'steamapps');
    if (!fs.existsSync(steamapps)) continue;
    libs.add(steamapps);
    try {
      const vdf = fs.readFileSync(path.join(steamapps, 'libraryfolders.vdf'), 'utf8');
      for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) {
        libs.add(path.join(m[1].replace(/\\\\/g, '\\'), 'steamapps'));
      }
    } catch (_) { /* no library file */ }
  }
  return [...libs];
}

/**
 * The running game's install folder (steamapps/common/<installdir> from its manifest), so the panel can hand focus to
 * the game's window when it didn't record one. QC_FOCUS_GAME_DIR overrides it (for testing the focus handback).
 */
const gameDirCache = new Map();
function gameInstallDir(appId) {
  if (process.env.QC_FOCUS_GAME_DIR) return process.env.QC_FOCUS_GAME_DIR;
  if (!appId) return null;
  if (gameDirCache.has(appId)) return gameDirCache.get(appId);
  let dir = null;
  for (const lib of steamLibraryFolders()) {
    try {
      const acf = fs.readFileSync(path.join(lib, `appmanifest_${appId}.acf`), 'utf8');
      const m = acf.match(/"installdir"\s+"([^"]+)"/);
      const d = m && path.join(lib, 'common', m[1].trim());
      if (d && fs.existsSync(d)) { dir = d; break; }
    } catch (_) { /* not in this library */ }
  }
  gameDirCache.set(appId, dir);
  return dir;
}

/** The game's name from its local Steam manifest (fast, works offline, no rate limits). */
function nameFromManifest(appId) {
  for (const lib of steamLibraryFolders()) {
    try {
      const acf = fs.readFileSync(path.join(lib, `appmanifest_${appId}.acf`), 'utf8');
      const m = acf.match(/"name"\s+"([^"]+)"/);
      if (m && m[1].trim()) return m[1].trim();
    } catch (_) { /* not in this library */ }
  }
  return null;
}

/** The game's name from the Steam store (for games whose manifest can't be read). */
async function nameFromStore(appId) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appId}&filters=basic&l=english`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const entry = data && data[appId];
    return entry && entry.success && entry.data && entry.data.name ? entry.data.name : null;
  } catch (_) {
    return null;
  }
}

async function lookupGameName(appId) {
  if (gameNameCache.has(appId)) return gameNameCache.get(appId);
  const name = nameFromManifest(appId) || (await nameFromStore(appId));
  if (name) gameNameCache.set(appId, name);
  return name;
}

function sendActiveGame() {
  if (mainWindow && mainWindow.webContents) mainWindow.webContents.send('active-game-detected', activeSteamGame);
}

async function resolveActiveName(appId) {
  lastNameAttempt = Date.now();
  const name = await lookupGameName(appId);
  if (appId !== lastRunningAppId) return; // a different game started meanwhile
  activeNameResolved = !!name;
  activeSteamGame = { name: name || `Steam Game (${appId})`, appId };
  sendActiveGame();
  console.log(`[detect] running app ${appId}: ${name || 'name not found yet, will retry'}`);
}

function processNewAppId(currentAppId) {
  // Launch helpers (redistributable installers, runtimes) aren't the game: keep whatever we had.
  if (NON_GAME_APP_IDS.has(currentAppId)) return;

  if (currentAppId !== lastRunningAppId) {
    // The game closed or switched: markers belong to the old game's screen, so clear them.
    if (lastRunningAppId !== 0 && typeof closeScreenPointers === 'function') closeScreenPointers();
    // ...and the objectives tracker with them.
    if (lastRunningAppId !== 0) tracker.hide();
    lastRunningAppId = currentAppId;
    if (currentAppId === 0) {
      activeSteamGame = null;
      activeNameResolved = true;
      sendActiveGame();
    } else {
      resolveActiveName(currentAppId);
    }
    return;
  }

  // Same game, but its name couldn't be found yet (offline, store hiccup): try again every 20 seconds.
  if (currentAppId !== 0 && !activeNameResolved && Date.now() - lastNameAttempt > 20000) {
    resolveActiveName(currentAppId);
  }
}

// Checks the local Windows Registry or Linux VDF for Steam's active game ID every 3 seconds
setInterval(() => {
  if (process.platform === 'win32') {
    checkSteam(processNewAppId);
  } else if (process.platform === 'linux') {
    const registryPaths = [
      path.join(os.homedir(), '.steam', 'registry.vdf'),
      path.join(os.homedir(), '.local', 'share', 'Steam', 'registry.vdf'),
      path.join(os.homedir(), '.steam', 'steam', 'registry.vdf')
    ];
    let currentAppId = 0;
    for (const p of registryPaths) {
      if (fs.existsSync(p)) {
        try {
          const data = fs.readFileSync(p, 'utf8');
          // Match "RunningAppID" "12345" or "RunningAppID"		"12345"
          const match = data.match(/"RunningAppID"\s+"?(\d+)"?/i);
          if (match) {
            currentAppId = parseInt(match[1], 10);
            break;
          }
        } catch(e) {}
      }
    }
    processNewAppId(currentAppId);
  }
}, 3000);

// Detection beyond Steam (electron/gameDetect.cjs): the app turns it on at start (with the current tabs too, owner
// Oct 30 2026). While Steam runs nothing, the focused program is looked at every 3 seconds; a game is reported as
// 'program-detected' and stays the detected one until its program closes or another game takes the screen. An
// emulator's game comes from its title, else the file it loaded (its command line, read once per process, or
// RetroArch's content history). Only names and hashed keys reach the app; paths and command lines stay here.
const gameDetect = require('./gameDetect.cjs');
let detectBeyondSteam = false;
let installedGames = [];
let installedAt = 0;
let programGame = null; // { ...classify(), pid }
const sendProgramGame = () => mainWindow?.webContents?.send('program-detected', programGame ? { ...programGame, pid: undefined } : null);
ipcMain.on('set-detect-beyond-steam', (event, on) => {
  detectBeyondSteam = !!on;
  if (!detectBeyondSteam && programGame) { programGame = null; sendProgramGame(); }
});
ipcMain.handle('get-program-game', () => (programGame ? { ...programGame, pid: undefined } : null));
const alive = (pid) => { if (!pid) return true; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** A process's command line and start time (ms), read once per process: { c, t } or null. */
const procInfo = new Map();
function processInfo(pid) {
  if (!pid) return Promise.resolve(null);
  if (!procInfo.has(pid)) {
    if (procInfo.size > 50) procInfo.clear();
    const script = `$p = Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}'; if ($p) { [pscustomobject]@{ c = $p.CommandLine; t = ([DateTimeOffset]$p.CreationDate).ToUnixTimeMilliseconds() } | ConvertTo-Json -Compress }`;
    procInfo.set(pid, new Promise((resolve) => require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 10000 }, (e, out) => {
      try { resolve(e ? null : JSON.parse(String(out).trim())); } catch { resolve(null); }
    })));
  }
  return procInfo.get(pid);
}
/** RetroArch's latest content when it was loaded after the process started (a game picked from its menu). */
function retroarchRecent(exePath, startedAt) {
  for (const f of [path.join(path.dirname(exePath), 'playlists', 'builtin', 'content_history.lpl'), path.join(process.env.APPDATA || '', 'RetroArch', 'playlists', 'builtin', 'content_history.lpl')]) {
    try {
      const st = fs.statSync(f);
      if (startedAt && st.mtimeMs < startedAt - 2000) continue;
      const it = gameDetect.lastHistoryItem(fs.readFileSync(f, 'utf8'));
      if (it) return it;
    } catch {}
  }
  return null;
}
let detectBusy = false;
setInterval(async () => {
  if (!detectBeyondSteam || process.platform !== 'win32' || detectBusy) return;
  detectBusy = true;
  try { await detectProgram(); } finally { detectBusy = false; }
}, 3000);
async function detectProgram() {
  if (activeSteamGame) {
    if (programGame) { programGame = null; sendProgramGame(); }
    return;
  }
  if (Date.now() - installedAt > 10 * 60 * 1000) {
    installedAt = Date.now();
    gameDetect.scanInstalled().then((list) => { installedGames = list; }).catch(() => {});
  }
  if (programGame && !alive(programGame.pid)) { programGame = null; sendProgramGame(); }
  const fg = focusHelper.foregroundInfo();
  if (!fg) return; // ours, or nothing focused: keep what was detected
  const displays = screen.getAllDisplays().map((d) => d.bounds);
  // Window rectangles are in physical pixels; displays in logical ones.
  const sf = screen.getPrimaryDisplay().scaleFactor || 1;
  const rect = { x: fg.rect.x / sf, y: fg.rect.y / sf, width: fg.rect.width / sf, height: fg.rect.height / sf };
  let found = gameDetect.classify({ path: fg.path, title: fg.title, rect }, installedGames, displays);
  if (!found) return; // a browser, Discord, a small window: the game (if any) is still the one detected
  const pid = focusHelper.pidOf ? focusHelper.pidOf(fg.hwnd) : 0;
  if (found.source === 'emulator') {
    const info = await processInfo(pid);
    const rom = gameDetect.romFromCommandLine(info?.c);
    const recent = !rom && found.emulatorId === 'retroarch' ? retroarchRecent(fg.path, info?.t) : null;
    // In its own menus (no game in its title, no file loaded) an emulator isn't playing anything yet: nothing to ask.
    if (!found.name && !rom && !recent) return;
    found = gameDetect.withFile(found, rom || recent?.path, recent?.label);
  }
  found = { ...found, oldKey: found.key, key: gameDetect.hashKey(found.key) };
  if (programGame && programGame.key === found.key && programGame.name === found.name) return;
  programGame = { ...found, pid };
  console.log(`[detect] ${found.source}: ${found.name || '(no name)'} [${found.exe}]${found.fromFile ? ' (from its file)' : ''}`);
  sendProgramGame();
}

// The Microsoft Store package (MSIX/AppX): the Store updates the app, so it skips the app's own version check.
// The installed version ("0.5.6"), for the app's one-time "What's new" after an update.
ipcMain.on('get-app-version', (event) => {
  event.returnValue = app.getVersion();
});

ipcMain.on('is-store-build', (event) => {
  event.returnValue = process.windowsStore === true;
});

// Settings' Start with Windows switch (electron/startWithWindows.cjs).
ipcMain.handle('start-with-windows', (event, on) => (typeof on === 'boolean' ? startWithWindows.set(on) : startWithWindows.state()));

ipcMain.handle('get-active-game', async () => {
  return activeSteamGame;
});

// Premium checkout and the Stripe customer portal (and our own pages) open in the system browser, never in the
// overlay: https links to Stripe's checkout / billing pages and Quest Compendium's own addresses. From the app's own
// windows, any web page too (owner, Nov 24 2026: the quest log's wiki links "just do nothing"; the answers' Sources
// were refused the same way since they started using this): wiki and guide pages a player picked.
ipcMain.on('open-external', (event, url) => {
  try {
    const u = new URL(String(url || ''));
    const ours = [mainWindow, settingsWindow].some((w) => w && !w.isDestroyed() && event.sender === w.webContents);
    const ok = (u.protocol === 'https:' && (/^(checkout|billing)\.stripe\.com$/.test(u.hostname) || u.hostname === 'questcompendium.com' || u.hostname === 'discord.gg' || /^quest-compendium-[a-z0-9-]+\.run\.app$/.test(u.hostname)))
      || (ours && (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password);
    if (ok) shell.openExternal(u.toString());
    else console.warn('[open-external] refused', u.hostname);
  } catch { /* not a URL */ }
});

// Trigger external browser for login
ipcMain.on('start-desktop-login', () => {
  shell.openExternal(`http://localhost:${localAuthPort}/desktop-login`);
});

ipcMain.on('start-steam-login', (event) => {
  if (steamAuthWindow) {
    steamAuthWindow.focus();
    return;
  }
  
  const returnUrl = `http://localhost:${localAuthPort}/steam-return`;
  const params = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': returnUrl,
    'openid.realm': `http://localhost:${localAuthPort}`,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
  });
  
  const steamLoginUrl = `https://steamcommunity.com/openid/login?${params.toString()}`;
  
  steamAuthWindow = new BrowserWindow({
    width: 800,
    height: 600,
    title: 'Steam Login',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  
  steamAuthWindow.loadURL(steamLoginUrl);
  
  steamAuthWindow.on('closed', () => {
    steamAuthWindow = null;
  });
});

ipcMain.on('set-ui-scale', (event, scale) => {
  currentUiScale = scale;
  tracker.setScale(scale); // the objectives tracker's text grows with the app's
  if (mainWindow) {
    mainWindow.webContents.setZoomFactor(scale);
    const bounds = mainWindow.getBounds();
    const primaryDisplay = screen.getPrimaryDisplay();
    const screenWidth = primaryDisplay.workAreaSize.width;
    const sHeight = primaryDisplay.workAreaSize.height;

    const newWidth = Math.round(logicalWidth() * scale);
    const newHeight = Math.round(logicalHeight() * scale);

    let newX = bounds.x;
    let newY = bounds.y;

    if (currentDockPosition === 'top-right' || currentDockPosition === 'bottom-right') {
      newX = screenWidth - newWidth;
    } else if (currentDockPosition === 'top-left' || currentDockPosition === 'bottom-left') {
      newX = 0;
    }

    if (currentDockPosition === 'top-right' || currentDockPosition === 'top-left') {
      newY = 0;
    } else if (currentDockPosition === 'bottom-right' || currentDockPosition === 'bottom-left') {
      newY = sHeight - newHeight;
    }

    mainWindow.setBounds({
      x: newX,
      y: newY,
      width: newWidth,
      height: newHeight
    });
  }
});

ipcMain.on('resize-window', (event, width) => {
  baseLogicalWidth = width;
  if (mainWindow) {
    const bounds = mainWindow.getBounds();
    const primaryDisplay = screen.getPrimaryDisplay();
    const screenWidth = primaryDisplay.workAreaSize.width;
    const scaledWidth = Math.round(width * currentUiScale);
    
    let newX = bounds.x;
    if (currentDockPosition === 'top-right' || currentDockPosition === 'bottom-right') {
      newX = screenWidth - scaledWidth;
    } else if (currentDockPosition === 'top-left' || currentDockPosition === 'bottom-left') {
      newX = 0;
    }
    
    mainWindow.setBounds({
      x: newX,
      y: bounds.y,
      width: scaledWidth,
      height: bounds.height
    });
  }
});

ipcMain.on('set-dock-position', (event, pos) => {
  currentDockPosition = pos;
  if (mainWindow) {
    if (pos === 'undocked') {
      // allow dragging
      mainWindow.setIgnoreMouseEvents(false);
      spine.hide();
      tracker.follow(); // an attached quest log picks the side with more room
    } else {
      const coords = getDockCoords(!isAppVisible);
      animateWindow(coords.x, coords.y, 150).then(() => { if (isAppVisible) tracker.panelShown(); });
      if (!isAppVisible) showAway(); // the spine moves to the new dock edge
    }
  }
});

/**
 * Live mode (alpha, Dec 3 2026): while Live watches the screen (the app streams it, about a frame a second), our own
 * windows stay out of every capture, the panel included, so Live sees the game and not us; afterwards each one is back
 * to the player's "show in recordings" setting. Returns the screen to stream: the one showing the game, else the one
 * under the mouse.
 */
let liveWatching = false;
function overlaysRecordable(on) {
  tracker.setVisibleInRecordings(on);
  logWindow.setVisibleInRecordings(on);
  if (answerCard) answerCard.setRecordable(on);
  if (quickWheel) quickWheel.setRecordable(on);
}
ipcMain.handle('live-capture', async (event, on) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return null;
  if (!on) {
    if (!liveWatching) return null;
    liveWatching = false;
    overlaysRecordable(markersInRecordings);
    try { if (!openingInProgress) mainWindow.setContentProtection(false); } catch {}
    gameVolume.restore();
    console.log('[live] stopped watching the screen');
    return null;
  }
  try {
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    const display = gameDisplay() || screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const src = sources.find((s) => s.display_id === String(display.id)) || sources[0];
    if (!src) return null;
    liveWatching = true;
    overlaysRecordable(false);
    try { mainWindow.setContentProtection(true); } catch {}
    console.log(`[live] watching screen ${src.display_id || src.id}`);
    return { sourceId: src.id, width: display.size.width, height: display.size.height };
  } catch (err) {
    console.warn('[live] no screen to watch:', err && err.message);
    return null;
  }
});
// Live speaking: the game quieter meanwhile, as for Talk.
ipcMain.on('live-speaking', (event, on) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || !liveWatching) return;
  if (on) gameVolume.duck();
  else gameVolume.restore();
});

ipcMain.on('set-overlay-options', (event, opts) => {
  if (opts && typeof opts.snapshotOnOpen === 'boolean') snapshotOnOpen = opts.snapshotOnOpen;
  if (opts && typeof opts.stickyPointers === 'boolean') stickyPointers = opts.stickyPointers;
  // The overlay's one line of its own, in the app's language: markers that can't follow the camera.
  if (opts && typeof opts.noFollowText === 'string') markerNoFollowText = opts.noFollowText.slice(0, 120);
  if (opts && typeof opts.markersInRecordings === 'boolean') {
    markersInRecordings = opts.markersInRecordings;
    tracker.setVisibleInRecordings(markersInRecordings); // the objectives tracker follows the markers
    logWindow.setVisibleInRecordings(markersInRecordings);
    // ...and the pop-up card and the quick menu (owner, Nov 24 2026), still never in the AI's screenshots.
    if (answerCard) answerCard.setRecordable(markersInRecordings);
    if (quickWheel) quickWheel.setRecordable(markersInRecordings);
    if (liveWatching) overlaysRecordable(false); // (back to the setting when Live stops watching)
  }
  if (opts && Number.isFinite(opts.markerLifetimeMs) && opts.markerLifetimeMs >= 0) {
    markerLifetimeMs = opts.markerLifetimeMs;
    // Apply to markers already on screen too.
    if (pointerWindow && !pointerWindow.isDestroyed() && pointerSession && pointerSession.ready) {
      const ms = pointerSession.combat ? combatLifetime(markerLifetimeMs) : markerLifetimeMs;
      pointerWindow.webContents.executeJavaScript(`window.qcSetLifetime(${ms})`).catch(() => {});
      if (pointerTimer) clearTimeout(pointerTimer);
      pointerTimer = null;
      // A fight's markers keep their 3-minute safety net.
      if (pointerSession.combat) {
        const win = pointerWindow;
        pointerTimer = setTimeout(() => { if (pointerWindow === win) closeScreenPointers(); }, ms + 5000);
      }
    }
  }
  if (!snapshotOnOpen) openSnapshot = null;
});

ipcMain.on('set-controller-config', (event, cfg) => {
  if (controllerService) controllerService.setConfig(cfg || {});
  // The Quest Compendium button the player picked on a D-input controller (Settings), or the maker's default.
  if (hidPads) hidPads.setLearned(cfg && cfg.qcPadButton ? cfg.qcPadButton : null);
});

// The controllers the app sees (Settings' Quest Compendium button card, Dec 2 2026): D-input ones by name, how many
// Xbox-style ones, and whether a PlayStation controller is read.
ipcMain.handle('get-controllers', async () => {
  const hid = hidPads ? hidPads.devices() : [];
  const extras = (sonyPads ? sonyPads.states().length : 0) + (hidPads ? hidPads.states().length : 0);
  const all = controllerService && controllerService.padCount ? controllerService.padCount() : 0;
  return { hid, xinput: Math.max(0, all - extras), playstation: !!(sonyPads && sonyPads.connected()) };
});
ipcMain.handle('get-controller-status', async () => ({ available: !!(controllerService && controllerService.available), kind: sonyPads && sonyPads.connected() ? 'playstation' : null }));

// The app's labels for the quick menu over the game (localized), and its page strings.
ipcMain.on('quick-menu-items', (event, { items, strings } = {}) => {
  if (quickWheel) quickWheel.setItems(items, strings);
});

// An answer arrived (the app sends every new one). Asked from the quick menu over the game with the panel away (within
// two minutes, or while the card is up): it goes on the answer card, and the game keeps focus.
// A question and answer deleted in the app: the card forgets it ("Last card" never brings it back).
ipcMain.on('answer-forget', (event, id) => {
  if (answerCard) answerCard.forget(String(id || ''));
});
ipcMain.on('answer-arrived', (event, a) => {
  if(!mainWindow||mainWindow.isDestroyed()||event.sender!==mainWindow.webContents)return;
  if (!answerCard) return;
  // Fixed scene objects also qualify, but only after a local check for movement.
  const target = !a?.combat && a?.picture?.targets?.length === 1 && a.picture.url === lastCaptureImage
    ? a.picture : null;
  if (a?.picture?.targets?.length && !target)
    ringStatus(a.combat ? 'combat' : a.picture.targets.length > 1 ? 'sequence' : 'different-frame');
  if (isAppVisible) {
    pendingRing = target && precisionGame ? {picture:target,until:Date.now()+30000} : null;
    if (target) ringStatus(pendingRing ? 'waiting-for-panel' : 'no-game-window');
    return;
  }
  if (target) {
    if (quietAsk() || answerCard.isShowing()) tryPrecisionRing(target);
    else ringStatus('card-inactive');
  }
  if (answerCard.update(a)) return; // the same answer, its picture arrived
  if (!quietAsk() && !answerCard.isShowing()) return;
  answerCard.answer(a);
});
// "Where was I?" (session companion step 1, owner Nov 18 2026): the app's recap of a game (src/utils/recap.ts) on the
// pop-up card, when a game starts after a day or more away, or from the quick menu. Only with the panel away (like
// answers); nothing from the AI, so it's checked here like an answer's payload.
ipcMain.on('show-recap', (event, a) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || !answerCard || isAppVisible) return;
  if (!a || typeof a.text !== 'string' || !a.text.trim()) return;
  const str = (v, n) => String(v || '').slice(0, n);
  answerCard.answer({
    id: str(a.id, 80) || `recap-${Date.now()}`,
    question: str(a.question, 200), title: str(a.title, 160), text: str(a.text, 2000), place: str(a.place, 120), model: '', combat: false, picture: null,
    steps: (Array.isArray(a.steps) ? a.steps : []).slice(0, 3).map((s) => ({ kind: 'step', label: str(s && s.label, 200), where: '' })),
    // "Previously on…" (Dec 5 2026): the Chronicle's recap, in the storybook look.
    immersive: a.immersive === true,
  });
});
// A short note over the game (Dec 2 2026: a followed achievement can be done here, or was just unlocked): the card, not
// read aloud, only with the panel away. App text, no AI; checked like the recap.
ipcMain.on('show-note', (event, a) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || !answerCard || isAppVisible) return;
  if (!a || typeof a.text !== 'string' || !a.text.trim()) return;
  answerCard.note({ id: String(a.id || '').slice(0, 80), title: String(a.title || '').slice(0, 160), text: String(a.text).slice(0, 600) });
});
// A question asked from the panel while a game runs (owner, Nov 18 2026): the panel slides away and the answer pops up
// over the game (the full answer stays in the panel). From a shortcut with the panel away, the card already shows it.
ipcMain.on('ask-over-game', (event, a = {}) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || !answerCard) return;
  const fromPanel = isAppVisible;
  if (fromPanel) slideOut();
  quietAskAt = Date.now();
  // (deeper: "go deeper" said to Talk, Dec 2 2026: the full answer's question replaces Talk's thinking caption.)
  if (fromPanel || a.talk || a.deeper || !answerCard.isThinking()) answerCard.thinking({ question: String(a.question || '').slice(0, 200), mode: a.mode === 'pad' ? 'pad' : 'keys', talk: !!a.talk });
  if (typeof a.screen === 'string' && a.screen.startsWith('data:image')) answerCard.stage({ screen: a.screen });
});
// What's happening while a question asked over the game is answered (the card's "Asking Pro…").
ipcMain.on('card-stage', (event, s) => {
  if (!answerCard || isAppVisible || !quietAsk()) return;
  answerCard.stage(s);
});
// Settings: the pop-up's size and corner.
ipcMain.on('set-card-prefs', (event, p) => {
  if (!answerCard) return;
  const orbWas = answerCard.orbOn();
  answerCard.setPrefs(p || {});
  // The orb turned on or off with the panel away: it and the spine (and the quest log's ribbon) swap places.
  if (answerCard.orbOn() !== orbWas) {
    if (!isAppVisible) showAway();
    tracker.anchorChanged();
  }
});
ipcMain.on('card-speaking', (event, on) => { if (answerCard) answerCard.speaking(!!on); });

ipcMain.on('toggle-slide', () => {
  if (isAppVisible) {
    slideOut();
  } else {
    slideIn();
  }
});



/**
 * The screen showing the running game's window (a detected program, else a Steam game's window from its install
 * folder), or null. With two monitors the mouse is often on the other screen, so this comes first.
 */
let gameWindowCache = { key: '', hwnd: null };
let precisionGame=null,precisionProcess=null,pendingRing=null;
function endPrecision(){
  pendingRing=null;
  if(precisionProcess){try{precisionProcess.kill()}catch{} precisionProcess=null}
  precisionGame=null;
}
app.on('before-quit',endPrecision);
const hdrCapture = require('./hdrCapture.cjs').createHdrCapture({warn:reason=>ringStatus(reason)});
app.on('before-quit', hdrCapture.stop);
let nativeDisplayId = null, captureMode = 'standard';
// Chromium screen enumeration can take over half a second, even with thumbnails
// disabled. Only the older tracking and drawing tools require a Chromium source ID.
async function resolveTrackingSource() {
  if (lastCaptureSourceId || nativeDisplayId == null) return;
  const display = nativeDisplayId;
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
    .catch(() => []);
  if (nativeDisplayId === display)
    lastCaptureSourceId = sources.find(s => s.display_id === String(display))?.id || null;
}
// Fixed reason codes and timings only, in the existing local card log.
function ringStatus(state,ms){
  logMarkerResult(state,ms);
  if(process.env.QC_MARKER_DEBUG==='1')console.info('[marker]',state,ms||0);
}
function tryPrecisionRing(p,retry=true){
  if(process.platform!=='win32'||p?.targets?.length!==1||p.url!==lastCaptureImage)return;
  if(!precisionGame||precisionGame!==gameWindowCache.hwnd||(!lastCaptureSourceId&&nativeDisplayId==null)){
    if(!precisionProcess)ringStatus('no-game-window');
    return;
  }
  if(focusHelper.other()!==precisionGame){
    if (!retry) return ringStatus('game-not-focused');
    const game=precisionGame;
    ringStatus('waiting-for-focus');
    setTimeout(()=>{
      if (!isAppVisible && game===precisionGame && p.url===lastCaptureImage) tryPrecisionRing(p,false);
    },320);
    return;
  }
  const {x,y,label}=p.targets[0];
  if(![x,y].every(n=>Number.isFinite(n)&&n>0&&n<1)||!label||label.length>44)return;
  const hwnd=precisionGame;
  endPrecision();
  // One small local patch. No full-screen capture loop, no new network request.
  try{
    const child=spawn(path.join(__dirname.replace(/app\.asar(?=[\\/])/,'app.asar.unpacked'),'PrecisionRing.exe'),[String(hwnd),String(Math.round(x*1000)),
      String(Math.round(y*1000)),Buffer.from(label).toString('base64'),captureMode],{windowsHide:true,stdio:['pipe','ignore','ignore']});
    precisionProcess=child;
    const began=Date.now();
    ringStatus('checking-'+captureMode);
    child.on('error',()=>ringStatus('helper-error'));
    child.stdin.on('error',()=>{});
    // Allow for native startup and the full 30 seconds from first display.
    const deadline=setTimeout(()=>{
      if(precisionProcess===child){
        ringStatus('helper-timeout',Date.now()-began);
        endPrecision();
      }
    },33000);
    child.once('close',code=>{
      clearTimeout(deadline);
      if(precisionProcess!==child)return;
      precisionProcess=null;
      const state=({0:'shown',5:'read-error',11:'focus',12:'window-bounds',13:'scene-mismatch',
        14:'sample-too-slow',15:'screen-edge',16:'aspect-ratio',21:'shown-focus-lost',
        22:'shown-window-moved',23:'shown-scene-changed',24:'shown-sample-too-slow',25:'shown-read-error'})[code];
      ringStatus(state||'helper-closed',Date.now()-began);
    });
    child.stdin.end(Buffer.from(p.url.slice(p.url.indexOf(',')+1),'base64'));
  }catch{ringStatus('launch-error');}
}
function gameDisplay() {
  try {
    const key = programGame && programGame.pid ? `pid:${programGame.pid}` : activeSteamGame ? `steam:${lastRunningAppId}` : '';
    if (!key) return null;
    let rect = gameWindowCache.key === key ? focusHelper.rectOf(gameWindowCache.hwnd) : null;
    if (!rect) {
      const hwnd = key.startsWith('pid:') ? focusHelper.windowOfPid(programGame.pid) : focusHelper.windowInFolder(gameInstallDir(lastRunningAppId));
      gameWindowCache = { key, hwnd };
      rect = hwnd ? focusHelper.rectOf(hwnd) : null;
    }
    if (!rect) return null;
    // Window rectangles are physical pixels; displays are in DIP (they differ with scaling, per screen).
    const dip = process.platform === 'win32' && typeof screen.screenToDipRect === 'function' ? screen.screenToDipRect(null, rect) : rect;
    return pickCaptureDisplay(screen.getAllDisplays(), dip, null);
  } catch (err) {
    console.warn('[capture] game screen lookup failed:', err && err.message);
    return null;
  }
}

/** Capture the screen showing the game (else the one the cursor is on), as a JPEG data URL. Returns null on failure. */
async function captureScreenImage(signal) {
  endPrecision();
  // Never capture our own on-screen pointers in the next screenshot. They stay on screen for the player (the next
  // question is often about the same spot): kept out of this capture only, and replaced if its answer marks things.
  const markerWin = pointerWindow && !pointerWindow.isDestroyed() ? pointerWindow : null;
  const hideMarkers = !!markerWin && markersInRecordings; // otherwise they're already kept out of every capture
  if (hideMarkers) markerWin.setContentProtection(true);
  // ...or the objectives tracker (hidden for the capture, then back; a moment for the screen to redraw without it).
  const trackerHidden = hideLogsForCapture();
  if (trackerHidden || hideMarkers) await new Promise((resolve) => setTimeout(resolve, 80));
  let base64Image = null;
  try {
    // Select the same monitor for both paths, even if the pointer moves during capture.
    const capturedGameDisplay = gameDisplay();
    const activeDisplay = capturedGameDisplay || screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const capturedGame = capturedGameDisplay && gameWindowCache.hwnd;
    const frame = await hdrCapture.capture(screen, activeDisplay, signal);
    if (signal?.aborted) return null;
    if (frame) {
      nativeDisplayId = activeDisplay.id;
      captureMode = frame.mode;
      lastCaptureSourceId = null;
      lastCaptureDisplay = activeDisplay;
      if (capturedGame && capturedGame === gameWindowCache.hwnd) precisionGame = capturedGame;
      lastCaptureImage = frame.image;
      return frame.image;
    }
    let sources = [];
    const getSourcesPromise = desktopCapturer.getSources({ 
      types: ['screen'], 
      thumbnailSize: { width: 1280, height: 720 } 
    });
    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error('desktopCapturer timeout')), 2500)
    );
    
    try {
      sources = await Promise.race([getSourcesPromise, timeoutPromise]);
    } catch (e) {
      console.warn('Screen capture primary failed or timed out:', e);
    }

    if (signal?.aborted) return null;
    // Fallback to screen + window if screen alone returned no sources
    if (!sources || sources.length === 0) {
      try {
        sources = await desktopCapturer.getSources({
          types: ['screen', 'window'],
          thumbnailSize: { width: 1280, height: 720 }
        });
      } catch (e) {
        console.warn('Fallback screen capture failed:', e);
      }
    }

    if (signal?.aborted) return null;
    nativeDisplayId = null;
    captureMode = 'standard';
    if (sources && sources.length > 0) {
      // The screen showing the game; the one under the mouse when no game window is known.
      // Match by display_id if available, otherwise fallback to active display or first screen
      let targetSource = sources.find(s => s.display_id === activeDisplay.id.toString());
      lastCaptureSourceId = targetSource ? targetSource.id : null;
      if(targetSource && capturedGame && capturedGame === gameWindowCache.hwnd) precisionGame=capturedGame;
      lastCaptureDisplay = targetSource && targetSource.display_id === activeDisplay.id.toString()
        ? activeDisplay
        : (screen.getAllDisplays().find(d => targetSource && d.id.toString() === targetSource.display_id) || activeDisplay);
      if (!targetSource) {
        targetSource = sources.find(s => !s.name?.toLowerCase().includes('quest compendium')) || sources[0];
      }

      if (targetSource && targetSource.thumbnail && !targetSource.thumbnail.isEmpty()) {
        // Use JPEG with 80% quality to drastically reduce payload size for the AI
        const buffer = targetSource.thumbnail.toJPEG(80);
        if (buffer && buffer.length > 0) {
          base64Image = 'data:image/jpeg;base64,' + buffer.toString('base64');
        }
      }
    }
  } finally {
    showLogsAfterCapture();
    if (hideMarkers && !markerWin.isDestroyed()) markerWin.setContentProtection(!markersInRecordings);
  }
  lastCaptureImage = base64Image || lastCaptureImage;
  return base64Image;
}

/** Close the on-screen pointers, if any. */
function sendPointerState(id, active, extra = {}) {
  if (id && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('pointers-state', { id, active, ...extra });
}

const NEARBY_CHECKS = false;

// While markers (or the objectives tracker) are up, log how much processor the app uses (Electron reports a share of
// the whole processor, all cores together: one fully busy core on a 16-core PC shows about 6%), to keep an eye on game
// performance. One sampler for both: each getAppMetrics() call measures the time since the previous one.
let perfTimer = null;
const perfWins = { marker: null, tracker: null };
function perfTick() {
  for (const k of Object.keys(perfWins)) if (perfWins[k] && perfWins[k].isDestroyed()) perfWins[k] = null;
  if (!perfWins.marker && !perfWins.tracker) {
    if (perfTimer) clearInterval(perfTimer);
    perfTimer = null;
    return;
  }
  const pidOf = (w) => { try { return w ? w.webContents.getOSProcessId() : 0; } catch { return 0; } };
  const markerPid = pidOf(perfWins.marker), trackerPid = pidOf(perfWins.tracker);
  let markers = 0, trackerCpu = 0, gpu = 0, total = 0;
  for (const m of app.getAppMetrics()) {
    const c = m.cpu ? m.cpu.percentCPUUsage : 0;
    total += c;
    if (markerPid && m.pid === markerPid) markers += c;
    else if (trackerPid && m.pid === trackerPid) trackerCpu += c;
    else if (m.type === 'GPU') gpu += c;
  }
  if (perfWins.marker) console.log(`[perf] processor: marker window ${Math.round(markers)}%, graphics process ${Math.round(gpu)}%, whole app ${Math.round(total)}% (share of the whole processor)`);
  if (perfWins.tracker) console.log(`[perf] tracker: tracker window ${Math.round(trackerCpu)}%, graphics process ${Math.round(gpu)}%, whole app ${Math.round(total)}% (share of the whole processor)`);
}
function watchPerf(kind, win) {
  perfWins[kind] = win || null;
  if (win && !perfTimer) {
    app.getAppMetrics(); // start the measurement window
    perfTimer = setInterval(perfTick, 10000);
  }
}
function startPerfLog(win) { watchPerf('marker', win); }
function stopPerfLog() { watchPerf('marker', null); }

function closeScreenPointers() {
  stopPerfLog();
  if (pointerTimer) clearTimeout(pointerTimer);
  pointerTimer = null;
  if (pointerWindow && !pointerWindow.isDestroyed()) pointerWindow.destroy();
  pointerWindow = null;
  if (pointerSession) sendPointerState(pointerSession.id, false);
  pointerSession = null;
}

/**
 * Draw markers over the game (electron/pointers.html). Points are 0-1 fractions of the captured screen.
 * The window is transparent, click-through and never takes focus, so the game keeps playing. It shows up in screen
 * recordings unless the player turns that off.
 * Sticky mode keeps each marker on its spot as the game scrolls (pointerTracker.js), for up to 2 minutes.
 */
function showScreenPointers(points, accent, opts = {}) {
  closeScreenPointers();
  // A fight's markers: up to 8 (every important enemy and the key positions), the top targets ranked in kill order.
  const combat = opts.combat === true;
  const valid = (Array.isArray(points) ? points : [])
    .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)
    .slice(0, combat ? COMBAT_MARKERS : 5)
    .map((p) => ({
      x: p.x,
      y: p.y,
      label: String(p.label || '').slice(0, 40),
      category: /^[a-z]{2,12}$/.test(String(p.category || '')) ? String(p.category) : '',
      note: String(p.note || '').slice(0, 140),
      ...(combat && Number.isInteger(p.rank) && p.rank >= 1 && p.rank <= 3 ? { rank: p.rank } : {}),
      // A guide entry found on screen (roadmap item 7): drawn in the guide's amber, with a book icon.
      ...(p.guideId ? { guide: true } : {}),
    }));
  if (!valid.length) return false;
  const display = lastCaptureDisplay || screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = display.bounds;
  const refImage = typeof opts.refImage === 'string' && opts.refImage.startsWith('data:image/') ? opts.refImage : lastCaptureImage;
  const wantSticky = typeof opts.sticky === 'boolean' ? opts.sticky : stickyPointers;
  const sticky = wantSticky && !!lastCaptureSourceId && !!refImage;
  // A fight's markers never outlast one turn's worth of play: 3 minutes at most (the next question hides them sooner).
  // Markers found again (markers v2) keep the time left from when they first appeared, not a fresh 2 minutes.
  const fullMs = combat ? combatLifetime(markerLifetimeMs) : markerLifetimeMs;
  const lifetimeMs = Number.isFinite(opts.lifetimeMs) && opts.lifetimeMs > 0 && fullMs > 0 ? Math.min(fullMs, opts.lifetimeMs) : fullMs;
  const sessionId = typeof opts.sessionId === 'string' ? opts.sessionId : null;
  // "Found nearby" area checks are off: they rarely found anything and cost an AI call each time.
  const watchNearby = NEARBY_CHECKS && sticky && opts.watchNearby === true;
  const payload = {
    hidden: Array.isArray(opts.hidden) ? opts.hidden.filter((n) => Number.isInteger(n)) : [],
    // Items found earlier by area checks, each tracked against the screenshot it was found in.
    extra: (Array.isArray(opts.extra) ? opts.extra : []).map(cleanAdd).filter(Boolean).slice(0, 6),
    watchMoves: watchNearby,
    points: valid,
    accent: /^#[0-9a-fA-F]{3,8}$/.test(accent || '') ? accent : '#a87ffb',
    sticky,
    sourceId: lastCaptureSourceId,
    refImage: sticky ? refImage : null,
    selfVisible: markersInRecordings,
    lifetimeMs,
    // Following the camera was wanted but isn't possible here: the markers stay put, and the page says so once.
    wantSticky,
    noFollowText: markerNoFollowText,
    combat,
    // The precision pass is about to check these: drawn dimmed until it settles them (no jumps once they're solid).
    checking: opts.checking === true,
    // Markers v2: find them again when the view changes (the app decides when to stop), and the answer's markers that
    // weren't found on this screen (kept so the numbers match its list, never shown).
    refindable: opts.refindable === true,
    missing: Array.isArray(opts.missing) ? opts.missing.filter((n) => Number.isInteger(n) && n >= 0).slice(0, 16) : [],
    // Our own overlay panel doesn't move with the game: keep the camera tracker from using it as background.
    // The objectives tracker doesn't move with the game either.
    exclude: (() => {
      const frac = (b) => ({ x0: (b.x - x) / width, y0: (b.y - y) / height, x1: (b.x + b.width - x) / width, y1: (b.y + b.height - y) / height });
      const out = [];
      try {
        if (mainWindow && !mainWindow.isDestroyed() && isAppVisible) out.push(frac(mainWindow.getBounds()));
      } catch (_) { /* window closing */ }
      try {
        const tb = tracker.getBounds();
        if (tb) out.push(frac(tb));
        const lb = logWindow.getBounds();
        if (lb) out.push(frac(lb));
      } catch (_) { /* window closing */ }
      return out;
    })(),
    // Markers that can't follow the camera drift off their things as soon as the camera moves: a few seconds only,
    // whatever the display time (Noah, Nov 10 2026).
    fixedMs: 8000,
  };
  const win = new BrowserWindow({
    x, y, width, height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    alwaysOnTop: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'pointersPreload.cjs'),
    },
  });
  pointerWindow = win;
  pointerSession = { id: sessionId, combat, win, watch: watchNearby, checks: 0, lastCheck: 0, inFlight: false, sourceId: lastCaptureSourceId, ready: false, queue: [] };
  const session = pointerSession;
  // Step 3: the answer's lines and rings, again on markers found again (the same answer).
  if (sessionId && lastPins && lastPins.id === sessionId) session.queueJs = [`window.qcSetPins && window.qcSetPins(${JSON.stringify(lastPins.pins)})`];
  // Click-through, but mouse moves still reach the page, so a marker's × can take the mouse while it's under it.
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setAlwaysOnTop(true, 'screen-saver');
  // Either hidden from all screen capture, or visible in recordings (then the tracker ignores its own markers).
  // The app's own screenshots for the AI never include them either way: pointers are closed before capturing.
  win.setContentProtection(!markersInRecordings);
  win.on('closed', () => {
    if (pointerWindow === win) {
      pointerWindow = null;
      if (pointerTimer) clearTimeout(pointerTimer);
      pointerTimer = null;
      if (pointerSession && pointerSession.win === win) {
        // `unplaced`: the screen never matched the answer's screenshot, so nothing was shown (the app says so).
        sendPointerState(pointerSession.id, false, pointerSession.unplaced ? { unplaced: true } : {});
        pointerSession = null;
      }
    }
  });
  // The marker page's "[markers] ..." diagnostics go to the app's log (visible in the desktop:dev output).
  win.webContents.on('console-message', (event, level, message) => {
    if (typeof message === 'string' && message.startsWith('[markers]')) console.log(message);
  });
  win.webContents.once('did-finish-load', () => {
    if (win.isDestroyed()) return;
    win.webContents.executeJavaScript(`window.qcStart(${JSON.stringify(payload)})`).catch(() => {});
    win.showInactive();
    sendPointerState(sessionId, true);
    if (sticky) startPerfLog(win);
    // Found items that arrived while the page was loading.
    session.ready = true;
    for (const add of session.queue) win.webContents.executeJavaScript(`window.qcAddPoints(${JSON.stringify(add)})`).catch(() => {});
    session.queue = [];
    for (const js of session.queueJs || []) win.webContents.executeJavaScript(js).catch(() => {});
    session.queueJs = [];
  });
  win.loadFile(path.join(__dirname, 'pointers.html'));
  // Safety net in case the page can't close itself.
  const safety = sticky ? payload.lifetimeMs : payload.fixedMs;
  if (safety > 0) pointerTimer = setTimeout(() => { if (pointerWindow === win) closeScreenPointers(); }, safety + 5000);
  return true;
}

ipcMain.handle('show-screen-pointers', async (event, payload) => {
  try {
    await resolveTrackingSource();
    return showScreenPointers(payload && payload.points, payload && payload.accent, (payload && payload.opts) || {});
  } catch (err) {
    console.warn('[pointers] failed:', err && err.message);
    return false;
  }
});

ipcMain.on('hide-screen-pointers', () => closeScreenPointers());

// Drawn answers step 3 (owner, Nov 18 2026): lines joining the answer's markers in order and rings for rough areas
// (pointers.html qcSetPins), kept for the answer so markers found again get them too. Indexes into the answer's list.
let lastPins = null;
function cleanPinsIpc(p, max = 16) {
  const nums = (a) => (Array.isArray(a) ? a : []).filter((n) => Number.isInteger(n) && n >= 0 && n < max).slice(0, 8);
  const order = nums(p && p.order);
  const labels = {};
  if (p && p.labels && typeof p.labels === 'object') for (const [k, v] of Object.entries(p.labels)) if (/^\d$/.test(k) && typeof v === 'string') labels[k] = v.slice(0, 24);
  return { order: order.length >= 2 ? order : [], labels, areas: nums(p && p.areas).slice(0, 4) };
}
ipcMain.on('pointers-pins', (event, { id, pins } = {}) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || typeof id !== 'string') return;
  const clean = cleanPinsIpc(pins);
  if (clean.order.length < 2 && !clean.areas.length) return;
  lastPins = { id, pins: clean };
  if (!pointerSession || pointerSession.id !== id) return; // shown when its markers are
  const js = `window.qcSetPins && window.qcSetPins(${JSON.stringify(clean)})`;
  if (pointerSession.ready && pointerWindow && !pointerWindow.isDestroyed()) pointerWindow.webContents.executeJavaScript(js).catch(() => {});
  else (pointerSession.queueJs = pointerSession.queueJs || []).push(js);
});

// A marker's × (owner, Nov 21 2026): the marker window takes clicks only while the mouse is over one, and a closed
// marker is switched off in the answer's list too (index -1: a later find, not in the list).
ipcMain.on('pointers-mouse', (event, on) => {
  const win = pointerWindow;
  if (!win || win.isDestroyed() || event.sender !== win.webContents) return;
  win.setIgnoreMouseEvents(!on, { forward: true });
});
ipcMain.on('pointers-dismissed', (event, index) => {
  const session = pointerSession;
  if (!session || !session.id || event.sender !== (session.win && !session.win.isDestroyed() && session.win.webContents)) return;
  if (Number.isInteger(index) && index >= 0 && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('pointers-dismissed', { id: session.id, index });
});

// The player switched individual markers on or off in the answer's list.
ipcMain.on('pointers-hidden', (event, { id, hidden } = {}) => {
  if (!pointerSession || pointerSession.id !== id || !pointerWindow || pointerWindow.isDestroyed()) return;
  const list = Array.isArray(hidden) ? hidden.filter((n) => Number.isInteger(n)) : [];
  pointerWindow.webContents.executeJavaScript(`window.qcSetHidden(${JSON.stringify(list)})`).catch(() => {});
});

// The player is pointing at one item in the answer's list: make its marker stand out (index null = none).
ipcMain.on('pointers-highlight', (event, { id, index } = {}) => {
  if (!pointerSession || pointerSession.id !== id || !pointerWindow || pointerWindow.isDestroyed()) return;
  const i = Number.isInteger(index) ? index : -1;
  pointerWindow.webContents.executeJavaScript(`window.qcHighlight && window.qcHighlight(${i})`).catch(() => {});
});

/** A screenshot of the marker session's screen, with our markers kept out of it. */
async function captureForLocate(session) {
  const win = session.win;
  // The objectives tracker stays out of it too (the image goes to the AI).
  const trackerHidden = hideLogsForCapture();
  try {
    if (win && !win.isDestroyed()) win.setContentProtection(true);
    if (trackerHidden) await new Promise((resolve) => setTimeout(resolve, 80));
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1280, height: 720 } });
    const source = sources.find((s) => s.id === session.sourceId) || (session.sameScreenOnly ? null : sources[0]);
    if (!source || !source.thumbnail || source.thumbnail.isEmpty()) return null;
    return 'data:image/jpeg;base64,' + source.thumbnail.toJPEG(75).toString('base64');
  } catch (err) {
    console.warn('[pointers] locate capture failed:', err && err.message);
    return null;
  } finally {
    if (win && !win.isDestroyed()) win.setContentProtection(!markersInRecordings);
    showLogsAfterCapture();
  }
}

// Markers v2: a fresh picture of the screen the question's screenshot came from, taken when the answer arrives, so the
// markers are found on the screen as it is now (the screenshot is ~20 s old by then). Markers already showing and the
// objectives tracker are kept out of it. Null when that screen can't be captured (the app then uses the screenshot).
ipcMain.handle('capture-screen-now', async () => {
  await resolveTrackingSource();
  if (!lastCaptureSourceId) return null;
  return captureForLocate({ win: pointerWindow, sourceId: lastCaptureSourceId, sameScreenOnly: true });
});

// Drawn answers, step 2 (owner, Nov 18 2026): the answer's drawing laid over the live game while the screen the
// question was about (a map, a menu) stays the same (drawLayer.cjs).
let drawLayer = null;
ipcMain.handle('show-drawn-layer', async (event, a = {}) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return false;
  await resolveTrackingSource();
  if (!drawLayer) {
    drawLayer = createDrawLayer({
      getDisplay: () => lastCaptureDisplay,
      getSourceId: () => lastCaptureSourceId,
      // Our own windows on that screen now, which the question's screenshot didn't have: the panel and the trackers.
      getCovered: () => {
        const out = [];
        try { if (mainWindow && !mainWindow.isDestroyed() && isAppVisible) out.push(mainWindow.getBounds()); } catch (_) { /* closing */ }
        try { const tb = tracker.getBounds(); if (tb) out.push(tb); const lb = logWindow.getBounds(); if (lb) out.push(lb); } catch (_) { /* closing */ }
        return out;
      },
      log: (m) => console.log(m),
    });
  }
  try {
    return await drawLayer.show({ id: a.id, layer: a.layer, ref: typeof a.ref === 'string' && a.ref.startsWith('data:image/') ? a.ref : lastCaptureImage });
  } catch (err) {
    console.warn('[drawn] layer failed:', err && err.message);
    return false;
  }
});
ipcMain.on('hide-drawn-layer', () => { if (drawLayer) drawLayer.hide('asked'); });

// The marker page says the player walked far enough: look for the answer's nearby items (free, rate-limited).
ipcMain.on('pointers-moved', async (event, occupied) => {
  const session = pointerSession;
  if (!session || !session.watch || !session.id || event.sender !== (session.win && !session.win.isDestroyed() && session.win.webContents)) return;
  const now = Date.now();
  if (session.inFlight || session.checks >= LOCATE_MAX_PER_SESSION || now - session.lastCheck < LOCATE_MIN_INTERVAL_MS) return;
  session.inFlight = true;
  session.lastCheck = now;
  session.checks++;
  const image = await captureForLocate(session);
  if (!image || pointerSession !== session || !mainWindow || mainWindow.isDestroyed()) {
    session.inFlight = false;
    return;
  }
  console.log(`[markers] area check ${session.checks} of ${LOCATE_MAX_PER_SESSION}`);
  const spots = (Array.isArray(occupied) ? occupied : []).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)).slice(0, 20);
  mainWindow.webContents.send('locate-request', { id: session.id, image, occupied: spots });
  // If the app never answers (offline, closed), allow the next check anyway.
  setTimeout(() => { if (pointerSession === session) session.inFlight = false; }, 30000);
});

/** Validate markers found by an area check (points + the screenshot they were found in). */
function cleanAdd(add) {
  if (!add) return null;
  const valid = (Array.isArray(add.points) ? add.points : [])
    .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)
    .slice(0, 6)
    .map((p) => ({
      x: p.x,
      y: p.y,
      label: String(p.label || '').slice(0, 40),
      category: /^[a-z]{2,12}$/.test(String(p.category || '')) ? String(p.category) : '',
      note: String(p.note || '').slice(0, 140),
    }));
  if (!valid.length || typeof add.refImage !== 'string' || !add.refImage.startsWith('data:image/')) return null;
  return { points: valid, refImage: add.refImage, startIndex: Number.isInteger(add.startIndex) ? add.startIndex : 0 };
}

// Items found by an area check: add their markers to the session on screen (queued if the page is still loading).
ipcMain.on('pointers-add', (event, { id, points, refImage, startIndex } = {}) => {
  const session = pointerSession;
  if (!session || session.id !== id || !pointerWindow || pointerWindow.isDestroyed()) return;
  const payload = cleanAdd({ points, refImage, startIndex });
  if (!payload) return;
  payload.fromCheck = true; // found by an area check just now (placed from the camera movement since)
  console.log(`[markers] area check found: ${payload.points.map((p) => p.label).join(', ')}`);
  if (!session.ready) {
    session.queue.push(payload);
    return;
  }
  pointerWindow.webContents.executeJavaScript(`window.qcAddPoints(${JSON.stringify(payload)})`).catch(() => {});
});

// Precision pass: slide markers onto the exact object (queued if the page is still loading).
ipcMain.on('pointers-move', (event, { id, moves } = {}) => {
  const session = pointerSession;
  if (!session || session.id !== id || !pointerWindow || pointerWindow.isDestroyed()) return;
  const valid = (Array.isArray(moves) ? moves : [])
    .filter((m) => m && Number.isInteger(m.index) && Number.isFinite(m.x) && Number.isFinite(m.y) && m.x >= 0 && m.x <= 1 && m.y >= 0 && m.y <= 1)
    .slice(0, COMBAT_MARKERS);
  if (!valid.length) return;
  const js = `window.qcMovePoints(${JSON.stringify({ moves: valid })})`;
  if (!session.ready) session.queueJs = [...(session.queueJs || []), js];
  else pointerWindow.webContents.executeJavaScript(js).catch(() => {});
});

// Markers v2: the view changed and the screen has held still since: ask the app to find this answer's markers again
// (it redraws them, or ends them when it shouldn't look again).
ipcMain.on('pointers-refind', (event) => {
  const session = pointerSession;
  if (!session || !session.id || event.sender !== (session.win && !session.win.isDestroyed() && session.win.webContents)) return;
  if (!mainWindow || mainWindow.isDestroyed()) return closeScreenPointers();
  console.log('[markers] the view changed: asking the app to find the markers again');
  mainWindow.webContents.send('refind-request', { id: session.id, auto: true });
});

// The marker page couldn't match the screen to the answer's screenshot (the scene changed before the answer came).
ipcMain.on('pointers-unplaced', (event) => {
  const session = pointerSession;
  if (!session || event.sender !== (session.win && !session.win.isDestroyed() && session.win.webContents)) return;
  session.unplaced = true;
  console.log('[markers] the screen no longer matches the screenshot: markers not placed');
});

// Precision pass finished: dimmed markers turn solid, slide onto the exact object, and the ones it couldn't see fade
// out. Sent even when the check couldn't run (nothing moved or removed), so markers never stay dimmed.
ipcMain.on('pointers-settle', (event, { id, moves, removed } = {}) => {
  const session = pointerSession;
  if (!session || session.id !== id || !pointerWindow || pointerWindow.isDestroyed()) return;
  const cleanMoves = (Array.isArray(moves) ? moves : [])
    .filter((m) => m && Number.isInteger(m.index) && Number.isFinite(m.x) && Number.isFinite(m.y) && m.x >= 0 && m.x <= 1 && m.y >= 0 && m.y <= 1)
    .slice(0, COMBAT_MARKERS);
  const cleanRemoved = (Array.isArray(removed) ? removed : []).filter((n) => Number.isInteger(n) && n >= 0 && n < COMBAT_MARKERS);
  const js = `window.qcSettle(${JSON.stringify({ moves: cleanMoves, removed: cleanRemoved })})`;
  if (!session.ready) session.queueJs = [...(session.queueJs || []), js];
  else pointerWindow.webContents.executeJavaScript(js).catch(() => {});
});

// Diagnostics from the chat side (area checks, precision pass).
ipcMain.on('pointers-log', (event, message) => {
  if (typeof message === 'string') console.log(`[markers] ${message.slice(0, 300)}`);
});

// An area check finished: with nothing left to find, stop checking.
ipcMain.on('pointers-locate-done', (event, { id, remaining } = {}) => {
  const session = pointerSession;
  if (!session || session.id !== id) return;
  session.inFlight = false;
  if (!remaining) session.watch = false;
});

// "Locate me" (the tracker, the PlaceBar): the game as it is. With the panel open, the snapshot from when it opened
// (the panel isn't in it); otherwise a capture with the tracker made invisible for it. Never opens the panel.
/** Slide the panel out of the way (or hide it when undocked) and give the screen time to redraw without it. */
async function hidePanelForCapture() {
  try {
    if (currentDockPosition !== 'undocked') {
      const coords = getDockCoords(true);
      await animateWindow(coords.x, coords.y, 150);
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
    }
  } catch (err) {
    console.warn('Failed to hide window for screenshot:', err);
  }
  // Give window time to hide and OS to redraw the desktop / game screen
  await new Promise(resolve => setTimeout(resolve, 400));
}

// "Next turn" and "Locate me": always a fresh capture of the game as it is now, never the snapshot from when the panel opened. An open
// panel slides away for the capture and comes back; the tracker and markers stay out of it (captureScreenImage).
// ---- The owner's picture capture (roadmap 14) -------------------------------------------------------------------------
// Ctrl+Shift+P (admins only; the app sends the shortcut only then): a full-resolution PNG of the screen under the cursor,
// taken without our own windows on it, then a window over that screen to crop it and say which guide entry it shows
// (electron/capture.html). Saving sends it to the review queue on /admin/images; nothing reaches the site from here.
let captureWindow = null;
async function startOwnerCapture() {
  if (captureWindow && !captureWindow.isDestroyed()) { captureWindow.focus(); return; }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  closeScreenPointers();
  const trackerHidden = hideLogsForCapture();
  const panelShown = mainWindow.isVisible();
  const opacity = mainWindow.getOpacity();
  if (panelShown) mainWindow.setOpacity(0);
  await new Promise((resolve) => setTimeout(resolve, trackerHidden || panelShown ? 140 : 20));
  let image = null;
  try {
    const size = { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) };
    const sources = await Promise.race([
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('desktopCapturer timeout')), 5000)),
    ]);
    const src = sources.find((s) => s.display_id === String(display.id)) || sources[0];
    if (src && src.thumbnail && !src.thumbnail.isEmpty()) image = 'data:image/png;base64,' + src.thumbnail.toPNG().toString('base64');
  } finally {
    if (panelShown && !mainWindow.isDestroyed()) mainWindow.setOpacity(opacity || 1);
    showLogsAfterCapture();
  }
  if (!image) return;
  // What the app thinks the picture shows (what was just asked about, the current objective, where the player is), and
  // the sign-in it uploads with.
  const ctx = await new Promise((resolve) => {
    const t = setTimeout(() => { ipcMain.removeAllListeners('owner-capture-context'); resolve(null); }, 3000);
    ipcMain.once('owner-capture-context', (_e, c) => { clearTimeout(t); resolve(c); });
    mainWindow.webContents.send('owner-capture-context-request');
  });
  if (!ctx || !ctx.token) return;
  const b = display.bounds;
  const win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, resizable: false, movable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false,
    alwaysOnTop: true, show: false, backgroundColor: '#000000',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'capturePreload.cjs') },
  });
  captureWindow = win;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.on('closed', () => { if (captureWindow === win) captureWindow = null; });
  win.webContents.once('did-finish-load', () => {
    if (win.isDestroyed()) return;
    win.webContents.send('capture-init', { ...ctx, image });
    win.show();
    win.focus();
  });
  win.loadFile(path.join(__dirname, 'capture.html'));
}
ipcMain.on('capture-done', (event, saved) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && win === captureWindow && !win.isDestroyed()) win.close();
  if (saved && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('owner-capture-saved');
});

// ---- Where the player is (owner, Oct 31 2026): the app's automatic Locate me ------------------------------------------
// Checked when a game starts, a tab is opened or switched to while its game runs, and when the player comes back to the
// game after a while. The screenshot is quiet: an open panel never slides away for it (the snapshot from when it opened
// is used, else nothing until the game is back in view), and only the game itself is ever captured.
/** Is the window in front the running game? */
function gameInFront() {
  if (!activeSteamGame && !programGame) return false;
  try {
    const fg = focusHelper.foregroundInfo();
    if (!fg) return false; // ours, or nothing in front
    if (programGame) {
      const pid = focusHelper.pidOf ? focusHelper.pidOf(fg.hwnd) : 0;
      return !!pid && pid === programGame.pid;
    }
    // A Steam game: a window from its install folder, else one that fills most of a screen.
    const dir = gameInstallDir(lastRunningAppId);
    if (dir && fg.path && String(fg.path).toLowerCase().startsWith(String(dir).toLowerCase())) return true;
    const sf = screen.getPrimaryDisplay().scaleFactor || 1;
    const w = fg.rect.width / sf, h = fg.rect.height / sf;
    return screen.getAllDisplays().some((d) => w >= d.bounds.width * 0.8 && h >= d.bounds.height * 0.8);
  } catch (_) {
    return false;
  }
}
ipcMain.handle('locate-capture', async () => {
  if (isAppVisible) {
    // Only a recent one: the game may have moved on (or restarted) behind a panel left open.
    if (openSnapshot && openSnapshot.session === overlaySession && Date.now() - (openSnapshot.at || 0) < 3 * 60 * 1000) return { image: openSnapshot.image };
    console.log('[locate] automatic check waits: the panel is open without a recent snapshot of the game');
    return null;
  }
  if (!gameInFront()) {
    console.log('[locate] automatic check waits: the game is not in front');
    return null;
  }
  try {
    const image = await captureScreenImage();
    return image ? { image } : null;
  } catch (_) {
    return null;
  }
});
// Back to the game after 10 minutes away (another window in front, or the computer idle): checked again.
const AWAY_MS = 10 * 60 * 1000;
let awaySince = 0;
setInterval(() => {
  if (!mainWindow || mainWindow.isDestroyed() || (!activeSteamGame && !programGame)) { awaySince = 0; return; }
  let idleMs = 0;
  try { idleMs = (powerMonitor.getSystemIdleTime() || 0) * 1000; } catch (_) {}
  const front = !isAppVisible && gameInFront();
  if (!front || idleMs >= AWAY_MS) {
    if (!awaySince) awaySince = Date.now() - (front ? idleMs : 0);
    return;
  }
  if (awaySince && Date.now() - awaySince >= AWAY_MS) mainWindow.webContents.send('game-in-view', { returned: true });
  awaySince = 0;
}, 5000);

ipcMain.handle('capture-fresh', async () => {
  const wasVisible = isAppVisible;
  if (wasVisible) await hidePanelForCapture();
  try {
    const image = await captureScreenImage();
    // The game as it is now replaces this visit's snapshot from opening (an automatic Locate me never goes back to it).
    if (image && wasVisible) openSnapshot = { image, session: overlaySession, at: Date.now() };
    // A question asked over the game (Help me here, hold to talk): the card shows the picture it's looking at.
    else if (image && quietAsk(20000) && answerCard) answerCard.stage({ screen: image });
    return image;
  } catch (err) {
    console.warn('[next-turn] capture failed:', err && err.message);
    return null;
  } finally {
    if (wasVisible) {
      try {
        slideIn({});
      } catch (err) {
        console.error('Failed to slideIn window:', err);
      }
    }
  }
});

ipcMain.handle('take-screenshot', async () => {
  // A clean snapshot from when the overlay opened beats a fresh capture of a game that paused itself.
  if (isAppVisible && openSnapshot && openSnapshot.session === overlaySession) {
    return openSnapshot.image;
  }
  const wasVisible = isAppVisible;
  if (wasVisible) await hidePanelForCapture();

  let base64Image = null;
  try {
    base64Image = await captureScreenImage();
  } catch (error) {
    console.error('Screenshot failed:', error);
  } finally {
    try {
      // If the overlay was closed, this capture doubles as its "snapshot on open". Not for a question asked from the
      // controller's quick menu over the game: the game stays in front and its answer goes on the card.
      if (wasVisible || !quietAsk(20000)) slideIn({ snapshot: wasVisible ? undefined : base64Image });
      else if (base64Image && answerCard) answerCard.stage({ screen: base64Image });
    } catch (err) {
      console.error('Failed to slideIn window:', err);
    }
  }

  return base64Image;
});

let settingsWindow = null;

ipcMain.on('open-settings-window', () => {
  if (settingsWindow) {
    settingsWindow.focus();
    return;
  }
  
  settingsWindow = new BrowserWindow({
    width: 850,
    height: 700,
    backgroundColor: '#0c0d14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
    },
    autoHideMenuBar: true,
    icon: path.join(__dirname, isDev ? '../public/app-icon.ico' : '../dist/app-icon.ico')
  });
  attachEditMenu(settingsWindow);

  guardLinks(settingsWindow.webContents, { home: appHome(), openInBrowser });

  if (isDev) {
    settingsWindow.loadURL('http://localhost:3000/#settings');
  } else {
    settingsWindow.loadFile(path.join(__dirname, '../dist/index.html'), { hash: 'settings' });
  }

  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
});

ipcMain.on('close-settings-window', () => {
  if (!settingsWindow) return;
  // Closed with the controller's B: only once it's let go, so the press never reaches the game underneath.
  const w = settingsWindow;
  const released = controllerService && controllerService.whenReleased ? controllerService.whenReleased() : Promise.resolve();
  w.setOpacity(0);
  released.then(() => { if (!w.isDestroyed()) w.close(); });
});

ipcMain.on('close-app', () => { app.quit(); });

ipcMain.on('force-focus', () => { if (mainWindow) { mainWindow.focus(); mainWindow.webContents.focus(); } });

ipcMain.handle('fetch-achievements-locally', async (event, appId, steamId) => {
  return await fetchFullAchievementDetails(appId, steamId);
});

ipcMain.handle('fetch-steam-profile-locally', async (event, steamId) => {
  if (!steamId) return null;
  try {
    const fetch = require('cross-fetch');
    let url = '';
    if (/^\d{17}$/.test(steamId)) {
      url = `https://steamcommunity.com/profiles/${steamId}/?xml=1`;
    } else {
      url = `https://steamcommunity.com/id/${steamId}/?xml=1`;
    }
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    });
    if (!res.ok) return null;
    let xml = await res.text();
    
    const steamIDMatch = xml.match(/<steamID><!\[CDATA\[(.*?)\]\]><\/steamID>/) || xml.match(/<steamID>(.*?)<\/steamID>/);
    const avatarIconMatch = xml.match(/<avatarIcon><!\[CDATA\[(.*?)\]\]><\/avatarIcon>/) || xml.match(/<avatarIcon>(.*?)<\/avatarIcon>/);
    const avatarMediumMatch = xml.match(/<avatarMedium><!\[CDATA\[(.*?)\]\]><\/avatarMedium>/) || xml.match(/<avatarMedium>(.*?)<\/avatarMedium>/);
    const avatarFullMatch = xml.match(/<avatarFull><!\[CDATA\[(.*?)\]\]><\/avatarFull>/) || xml.match(/<avatarFull>(.*?)<\/avatarFull>/);
    
    return {
      steamName: steamIDMatch ? steamIDMatch[1] : undefined,
      avatarIcon: avatarIconMatch ? avatarIconMatch[1] : undefined,
      avatarMedium: avatarMediumMatch ? avatarMediumMatch[1] : undefined,
      avatarFull: avatarFullMatch ? avatarFullMatch[1] : undefined
    };
  } catch (e) {
    return null;
  }
});

ipcMain.handle('fetch-news-locally', async (event, appId) => {
  try {
    const fetch = require('cross-fetch');
    const url = `https://api.steampowered.com/ISteamNews/GetNewsForApp/v0002/?appid=${appId}&count=3&maxlength=500&format=json`;
    const res = await fetch(url);
    const data = await res.json();
    return data?.appnews?.newsitems || [];
  } catch (e) {
    return [];
  }
});
