// A Steam game's achievements and the player's unlocks from Steam's own files on this PC (achievement help, step 4,
// owner Dec 2 2026): for players who haven't linked a public Steam profile. Steam keeps, for every game played here,
//   appcache/stats/UserGameStatsSchema_<appid>.bin             the achievements (names in every language, icons)
//   appcache/stats/UserGameStats_<accountid>_<appid>.bin       one player's unlocks (bitfields) and unlock times
// both in Steam's binary KeyValues format. Nothing leaves the PC; the player's account is the one Steam last signed in
// (config/loginusers.vdf, "MostRecent"), or the linked Steam ID when there is one.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const STEAM_ID_BASE = 76561197960265728n;

/** Binary KeyValues: type byte, NUL-ended name, value; 0x00 opens an object, 0x08 closes it. */
function parseBinaryKV(buf) {
  let i = 0;
  const str = () => {
    const end = buf.indexOf(0, i);
    if (end < 0) throw new Error('kv: unterminated string');
    const s = buf.toString('utf8', i, end);
    i = end + 1;
    return s;
  };
  const obj = () => {
    const o = {};
    while (i < buf.length) {
      const type = buf[i++];
      if (type === 0x08 || type === 0x0b) return o;
      const key = str();
      switch (type) {
        case 0x00: o[key] = obj(); break;
        case 0x01: o[key] = str(); break;
        case 0x02: case 0x04: case 0x06: o[key] = buf.readInt32LE(i); i += 4; break;
        case 0x03: o[key] = buf.readFloatLE(i); i += 4; break;
        case 0x07: o[key] = buf.readBigUInt64LE(i).toString(); i += 8; break;
        case 0x0a: o[key] = buf.readBigInt64LE(i).toString(); i += 8; break;
        case 0x05: { // wide string: UTF-16LE, ended by two NULs
          let end = i;
          while (end + 1 < buf.length && (buf[end] || buf[end + 1])) end += 2;
          o[key] = buf.toString('utf16le', i, end);
          i = end + 2;
          break;
        }
        default: throw new Error(`kv: unknown type ${type} at ${i - 1}`);
      }
    }
    return o;
  };
  return obj();
}

/** Where Steam is installed (the registry on Windows, the usual places elsewhere). */
let steamDirCache;
function steamDir() {
  if (steamDirCache !== undefined) return Promise.resolve(steamDirCache);
  const guesses = process.platform === 'win32'
    ? ['C:/Program Files (x86)/Steam', 'C:/Program Files/Steam', 'C:/Steam']
    : [path.join(process.env.HOME || '', '.steam/steam'), path.join(process.env.HOME || '', '.local/share/Steam'), path.join(process.env.HOME || '', 'Library/Application Support/Steam')];
  const pick = (dirs) => dirs.find((d) => d && fs.existsSync(path.join(d, 'appcache', 'stats'))) || null;
  if (process.platform !== 'win32') return Promise.resolve((steamDirCache = pick(guesses)));
  return new Promise((resolve) => {
    execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true, timeout: 3000 }, (err, out) => {
      const m = !err && String(out).match(/SteamPath\s+REG_SZ\s+(.+)/);
      steamDirCache = pick([m ? m[1].trim() : '', ...guesses]);
      resolve(steamDirCache);
    });
  });
}

/** The Steam account whose unlocks to read: the linked 17-digit ID, else the one Steam last signed in. */
function accountIdFor(dir, steamId) {
  const toAccount = (id64) => String(BigInt(id64) - STEAM_ID_BASE);
  if (/^\d{17}$/.test(String(steamId || ''))) return toAccount(steamId);
  try {
    const vdf = fs.readFileSync(path.join(dir, 'config', 'loginusers.vdf'), 'utf8');
    const users = [...vdf.matchAll(/"(\d{17})"\s*\{([^}]*)\}/g)];
    const recent = users.find((u) => /"MostRecent"\s*"1"/i.test(u[2])) || (users.length === 1 ? users[0] : null);
    return recent ? toAccount(recent[1]) : null;
  } catch {
    return null;
  }
}

const english = (v) => (v && typeof v === 'object' ? v.english || v.token || Object.values(v).find((x) => typeof x === 'string') || '' : String(v || ''));
const iconUrl = (appId, file) => (file ? `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${appId}/${file}` : '');

/**
 * The game's achievements with this player's unlocks, in the shape fetchFullAchievementDetails returns, or null when
 * Steam has no files for it here (never played on this PC, or no achievements). `rarities`: Steam's global percentages.
 */
async function readLocalAchievements(appId, steamId, rarities = {}) {
  appId = Number(appId);
  if (!appId) return null;
  const dir = await steamDir();
  if (!dir) return null;
  const stats = path.join(dir, 'appcache', 'stats');
  let schema;
  try {
    schema = parseBinaryKV(fs.readFileSync(path.join(stats, `UserGameStatsSchema_${appId}.bin`)));
  } catch {
    return null;
  }
  const root = schema[String(appId)] || Object.values(schema)[0] || {};
  const groups = root.stats || {};
  const account = accountIdFor(dir, steamId);
  let mine = {};
  if (account) {
    try {
      const u = parseBinaryKV(fs.readFileSync(path.join(stats, `UserGameStats_${account}_${appId}.bin`)));
      mine = u.cache || u[String(appId)] || u;
    } catch { /* never played here on this account: everything locked */ }
  }
  const out = [];
  for (const [statId, g] of Object.entries(groups)) {
    // Achievement groups: type 4 ("ACHIEVEMENTS"), or 5 (grouped); each holds up to 32 bits.
    const t = Number(g && g.type);
    if (!g || !g.bits || (t !== 4 && t !== 5 && String(g.type).toUpperCase() !== 'ACHIEVEMENTS')) continue;
    const have = mine[statId] || {};
    const data = Number(have.data) || 0;
    const times = have.AchievementTimes || {};
    for (const [bitId, b] of Object.entries(g.bits)) {
      const bit = Number(b.bit ?? bitId);
      const apiname = String(b.name || '');
      const d = b.display || {};
      const unlocked = ((data >>> bit) & 1) === 1;
      const when = Number(times[String(bit)] || times[bitId] || 0);
      const rarityRaw = rarities[apiname.toLowerCase()];
      const rarity = rarityRaw !== undefined ? Math.round(rarityRaw * 10) / 10 : null;
      out.push({
        apiname,
        name: english(d.name) || apiname,
        description: english(d.desc),
        icon: iconUrl(appId, unlocked ? d.icon : d.icon_gray || d.icon),
        unlocked,
        unlockDate: unlocked && when ? new Date(when * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : null,
        rarity,
        tier: rarity === null ? 'bronze' : rarity < 10 ? 'gold' : rarity <= 30 ? 'silver' : 'bronze',
        local: true,
      });
    }
  }
  return out.length ? out : null;
}

module.exports = { parseBinaryKV, readLocalAchievements, steamDir, accountIdFor };
