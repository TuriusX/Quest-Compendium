/**
 * The game quieter while Talk listens and speaks over it (owner, Dec 1 2026, "Desktop Orb Talk": "time to test the
 * game quieting feature"). Every other app's volume in Windows' Volume Mixer goes down to LEVEL (the game, whichever
 * process plays its sound, and any music or chat), and back exactly where it was when Talk is done. Quest
 * Compendium's own sound (the narrator) is left alone.
 *
 * The work is done by gameVolume.ps1 (Windows' audio API through PowerShell, started the first time it's needed and
 * kept running). It remembers each app's volume and puts it back on "restore", and also by itself if this app quits
 * or crashes (its stdin closes). As a last guard, a duck never lasts longer than MAX_MS.
 *
 *   duck()      quieter now (again is fine: each volume is lowered once from where it was)
 *   restore()   back to normal, RESTORE_MS later (listening -> thinking -> speaking stays quiet without a bump)
 *   stop()      back to normal now, and the helper ends (the app quitting)
 */
const { spawn } = require('child_process');
const path = require('path');

const LEVEL = 0.3; // the other apps at 30% of their own volume
const RESTORE_MS = 700;
const MAX_MS = 120000;

function createGameVolume({ exclude = [] } = {}) {
  let proc = null;
  let ready = false;
  let queue = [];
  let ducked = false;
  let restoreTimer = null;
  let maxTimer = null;
  // After a restore, two later checks for a game that reopened its sound meanwhile (it comes back at the lowered volume
  // Windows remembers for it; owner, Dec 7 2026: Baldur's Gate 3 stayed quiet). Only sessions still at the lowered level.
  let recheckTimers = [];
  const RECHECK_MS = [4000, 15000];
  // The script: inside the packaged app it's unpacked next to the archive (PowerShell can't read inside app.asar).
  const script = path.join(__dirname, 'gameVolume.ps1').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
  const names = [...new Set(exclude.filter(Boolean))].join('|');

  function ensure() {
    if (proc || process.platform !== 'win32') return;
    try {
      proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true });
    } catch (err) {
      console.warn('[quiet] could not start the volume helper:', err && err.message);
      proc = null;
      return;
    }
    ready = false;
    let buf = '';
    proc.stdout.on('data', (d) => {
      buf += String(d);
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line === 'ready') {
          ready = true;
          for (const q of queue) proc.stdin.write(q + '\n');
          queue = [];
        } else if (line.startsWith('error')) console.warn('[quiet]', line);
        else if (/^rechecked [1-9]/.test(line)) console.log(`[quiet] ${line.slice(10)} reopened sound(s) were still quiet: back to normal`);
      }
    });
    proc.stderr.on('data', (d) => console.warn('[quiet] helper:', String(d).slice(0, 300)));
    proc.on('exit', () => { proc = null; ready = false; queue = []; });
    proc.on('error', () => { proc = null; ready = false; queue = []; });
  }
  function say(line) {
    ensure();
    if (!proc) return;
    if (ready) proc.stdin.write(line + '\n');
    else queue.push(line);
  }

  return {
    duck() {
      clearTimeout(restoreTimer);
      restoreTimer = null;
      recheckTimers.forEach(clearTimeout);
      recheckTimers = [];
      if (!ducked) console.log('[quiet] game quieter');
      ducked = true;
      say(`duck ${LEVEL} ${names}`);
      clearTimeout(maxTimer);
      maxTimer = setTimeout(() => this.restoreNow(), MAX_MS);
    },
    restore() {
      if (!ducked || restoreTimer) return;
      restoreTimer = setTimeout(() => this.restoreNow(), RESTORE_MS);
    },
    restoreNow() {
      clearTimeout(restoreTimer);
      clearTimeout(maxTimer);
      restoreTimer = null;
      if (!ducked) return;
      ducked = false;
      console.log('[quiet] game back to normal');
      say('restore');
      recheckTimers = RECHECK_MS.map((ms, i) => setTimeout(() => say(`recheck ${LEVEL}${i === RECHECK_MS.length - 1 ? ' last' : ''}`), ms));
    },
    stop() {
      this.restoreNow();
      if (proc) { try { proc.stdin.end(); } catch { /* it restores as it ends */ } }
    },
    isDucked: () => ducked,
  };
}

module.exports = { createGameVolume };
