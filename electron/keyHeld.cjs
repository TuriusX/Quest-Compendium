/**
 * The Quest Compendium button's key, WATCHED rather than claimed (owner, Nov 22 2026: default backslash, the key under
 * Backspace). A claimed key (a global shortcut) would stop the player typing it anywhere on the PC, so instead the key
 * is polled with Windows' GetAsyncKeyState: typing it works as always, and only a HOLD (holdMs) opens the quick menu,
 * which also means a paddle brushed by accident does nothing. Injected keys (Steam Input, a controller's app) show up
 * the same way (tested: an injected key held 700 ms read as down until it was let go).
 */
const VK = { Backslash: 0xdc, Scrolllock: 0x91, Insert: 0x2d };

let getAsync = null;
function api() {
  if (getAsync !== null) return getAsync;
  try {
    const koffi = require('koffi');
    getAsync = koffi.load('user32.dll').func('int16 __stdcall GetAsyncKeyState(int vKey)');
  } catch (err) {
    console.warn('[key-held] GetAsyncKeyState unavailable:', err && err.message);
    getAsync = false;
  }
  return getAsync;
}

/** The virtual-key code for a key name we can watch, or 0. */
const vkOf = (keys) => VK[keys] || 0;

/**
 * Watches one key. onPress() on each fresh press (the caller closes an open menu with it), onHold() once a press has
 * lasted holdMs, onShort() when a press ends sooner, onRelease() when a held press ends (push-to-talk: Dec 1 2026).
 * Returns { stop }. Without the Windows call it watches nothing.
 */
function watchKey(keys, holdMs, { onPress, onHold, onShort, onRelease, alsoDown }) {
  const vk = vkOf(keys);
  const f = api();
  if (!vk || !f) return { stop() {}, ok: false };
  f(vk); // the first read clears the "pressed since the last call" bit
  let downAt = 0;
  let fired = false;
  const iv = setInterval(() => {
    let down = false;
    try { down = (f(vk) & 0x8000) !== 0; } catch { return; }
    // The same button read another way (alsoDown: a controller's back paddle read directly, Dec 2 2026). Either one
    // down is one press, so a paddle that Steam also sends as the key never counts twice.
    if (!down && alsoDown) { try { down = !!alsoDown(); } catch { /* not read */ } }
    const t = Date.now();
    if (down && !downAt) {
      downAt = t;
      fired = false;
      if (onPress && onPress() === 'handled') fired = true; // the press closed the menu: no hold from it
    } else if (down && !fired && t - downAt >= holdMs) {
      fired = true;
      if (onHold) onHold();
    } else if (!down && downAt) {
      if (!fired && onShort) onShort();
      else if (fired && onRelease) onRelease();
      downAt = 0;
    }
  }, 30);
  return { stop() { clearInterval(iv); }, ok: true };
}

/**
 * The main key of a shortcut ('CommandOrControl+Shift+V' -> V) as a virtual-key code, or 0 when it isn't one we know:
 * letters, digits, F1-F24, Space and the keys watchKey knows. (Owner, Dec 6 2026: the voice shortcut tells a tap from a
 * hold by watching its key come up.)
 */
function vkOfAccelerator(acc) {
  const k = String(acc || '').split('+').pop().trim();
  if (/^[a-z]$/i.test(k)) return k.toUpperCase().charCodeAt(0);
  if (/^[0-9]$/.test(k)) return k.charCodeAt(0);
  const f = /^F([1-9]|1[0-9]|2[0-4])$/i.exec(k);
  if (f) return 0x6f + Number(f[1]);
  if (/^space$/i.test(k)) return 0x20;
  return VK[k] || 0;
}

/** Whether a key is down now: true / false, or null when it can't be read (no Windows call, or no code). */
function isDown(vk) {
  const f = api();
  if (!vk || !f) return null;
  try { return (f(vk) & 0x8000) !== 0; } catch { return null; }
}

/** Whether a mouse button (either: a swapped mouse's primary is the physical right) is down, or null if unknown. */
function mouseDown() {
  const l = isDown(0x01);
  const r = isDown(0x02);
  return l === null || r === null ? null : l || r;
}

module.exports = { watchKey, vkOf, vkOfAccelerator, isDown, mouseDown };
