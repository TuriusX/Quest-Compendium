/**
 * Start with Windows (owner, Dec 6 2026: "Okay go ahead" on the opt-in start at sign-in). This is off by default. When
 * on, the app starts quietly as the orb when Windows signs in, so game detection and "Previously on..." are ready when
 * the player starts a game.
 *
 * - The direct-download app registers itself in Windows' startup list with --at-login.
 * - The Microsoft Store app can't do that. Its package declares a startup task that is off until the player turns it on
 *   in Windows Settings > Apps > Startup (electron/appx-startup.xml). That task can't pass arguments, so a Store launch
 *   within 5 minutes of Windows starting its desktop (explorer.exe) counts as a start at sign-in.
 */
const { app, shell } = require('electron');

const AT_LOGIN_ARG = '--at-login';
const store = process.windowsStore === true;
const SIGN_IN_WINDOW_MS = 5 * 60_000;

/** How long ago Windows started the desktop (the shell's explorer.exe), or null if that can't be read. */
function desktopAgeMs() {
  if (process.platform !== 'win32') return null;
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    const kernel32 = koffi.load('kernel32.dll');
    const FILETIME = koffi.struct('QC_FILETIME', { low: 'uint32', high: 'uint32' });
    const GetShellWindow = user32.func('uintptr_t __stdcall GetShellWindow()');
    const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(uintptr_t hWnd, _Out_ uint32 *lpdwProcessId)');
    const OpenProcess = kernel32.func('uintptr_t __stdcall OpenProcess(uint32 dwDesiredAccess, int bInheritHandle, uint32 dwProcessId)');
    const GetProcessTimes = kernel32.func('int __stdcall GetProcessTimes(uintptr_t hProcess, _Out_ QC_FILETIME *c, _Out_ QC_FILETIME *e, _Out_ QC_FILETIME *k, _Out_ QC_FILETIME *u)');
    const CloseHandle = kernel32.func('int __stdcall CloseHandle(uintptr_t hObject)');
    const shellWnd = GetShellWindow();
    if (!shellWnd) return null;
    const pid = [0];
    GetWindowThreadProcessId(shellWnd, pid);
    if (!pid[0]) return null;
    const h = OpenProcess(0x1000 /* PROCESS_QUERY_LIMITED_INFORMATION */, 0, pid[0]);
    if (!h) return null;
    try {
      const created = {}, a = {}, b = {}, c = {};
      if (!GetProcessTimes(h, created, a, b, c)) return null;
      // 100-nanosecond steps since 1601 → milliseconds since 1970
      const ms = (created.high * 2 ** 32 + created.low) / 10_000 - 11_644_473_600_000;
      return Date.now() - ms;
    } finally {
      CloseHandle(h);
    }
  } catch (err) {
    console.warn('[startup] desktop start time unavailable:', err && err.message);
    return null;
  }
}

/** Started by Windows at sign-in (not by the player): the app starts away, as the orb. */
function launchedAtLogin() {
  if (process.argv.includes(AT_LOGIN_ARG)) return true;
  if (!store || !app.isPackaged) return false;
  const age = desktopAgeMs();
  return age != null && age >= 0 && age < SIGN_IN_WINDOW_MS;
}

// In development the switch only remembers its state, so nothing registers electron.exe to start with Windows.
let devOn = false;

/** For Settings: whether the switch can be shown and its state. The Store app's state lives in Windows Settings. */
function state() {
  if (process.platform !== 'win32') return { supported: false };
  if (store) return { supported: true, store: true };
  if (!app.isPackaged) return { supported: true, store: false, on: devOn };
  return { supported: true, store: false, on: app.getLoginItemSettings({ args: [AT_LOGIN_ARG] }).openAtLogin === true };
}

/** Turn it on or off (direct download); the Store app opens Windows' startup apps page instead. */
function set(on) {
  if (process.platform !== 'win32') return state();
  if (store) {
    shell.openExternal('ms-settings:startupapps').catch(() => {});
    return state();
  }
  if (!app.isPackaged) devOn = !!on;
  else app.setLoginItemSettings({ openAtLogin: !!on, args: [AT_LOGIN_ARG] });
  console.log(`[startup] start with Windows ${on ? 'on' : 'off'}`);
  return state();
}

module.exports = { launchedAtLogin, desktopAgeMs, state, set, AT_LOGIN_ARG };
