// Reading Steam's one DWORD used to start cmd.exe and reg.exe every three seconds.
// Keep the native call local, read-only and specific to the signed-in user's Steam.
function nativeReader() {
  const get = require('koffi').load('advapi32.dll').func(
    'int32 __stdcall RegGetValueW(intptr_t key, const char16_t *sub, const char16_t *name, uint32 flags, void *type, _Out_ uint32 *value, _Inout_ uint32 *size)'
  );
  return () => {
    const value = [0], size = [4];
    const status = get(-2147483647, 'Software\\Valve\\Steam', 'RunningAppId', 0x10, null, value, size);
    if (status === 2 || status === 3) return 0;
    return status === 0 && size[0] === 4 ? value[0] : null;
  };
}

function fallback(done) {
  require('node:child_process').execFile('reg.exe', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'RunningAppId'],
    { windowsHide: true, timeout: 2400 }, (error, text) => {
      const match = !error && text.match(/0x([0-9a-f]+)/i);
      done(match ? parseInt(match[1], 16) : 0);
    });
}

function createSteamCheck(load = nativeReader, query = fallback) {
  let read, busy = false;
  try { read = load(); } catch { /* native module unavailable */ }
  return (report) => {
    if (busy) return;
    let id;
    try { id = read?.(); } catch { read = null; }
    if (Number.isInteger(id)) return report(id);
    busy = true;
    query(result => { busy = false; report(result); });
  };
}
module.exports = { nativeReader, createSteamCheck };
