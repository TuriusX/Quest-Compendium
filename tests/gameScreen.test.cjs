// Run: node tests/gameScreen.test.cjs
// The screenshot (and markers) come from the screen showing the game, not the one under the mouse.
const assert = require('node:assert/strict');
const { pickCaptureDisplay } = require('../electron/gameScreen.cjs');

const left = { id: 1, bounds: { x: 0, y: 0, width: 2560, height: 1440 } };
const right = { id: 2, bounds: { x: 2560, y: 0, width: 1920, height: 1080 } };
const displays = [left, right];

// Game full screen on the right, mouse on the left (on the chat): the right screen.
assert.equal(pickCaptureDisplay(displays, { x: 2560, y: 0, width: 1920, height: 1080 }, left), right);
// A window straddling both: the screen with most of it.
assert.equal(pickCaptureDisplay(displays, { x: 2000, y: 100, width: 1600, height: 900 }, right), right);
assert.equal(pickCaptureDisplay(displays, { x: 1200, y: 100, width: 1600, height: 900 }, right), left);
// No game window, a tiny one (a launcher), or one off every screen: the mouse's screen.
assert.equal(pickCaptureDisplay(displays, null, right), right);
assert.equal(pickCaptureDisplay(displays, { x: 10, y: 10, width: 120, height: 80 }, right), right);
assert.equal(pickCaptureDisplay(displays, { x: -5000, y: -5000, width: 800, height: 600 }, right), right);

// Test the actual Windows helper without opening a window or capturing the desktop.
// Includes the timing regression from an otherwise correctly matched HDR map.
if (process.platform === 'win32') {
  const exe = require('node:path').resolve(__dirname, '../electron/PrecisionRing.exe');
  const result = require('node:child_process').spawnSync(exe, ['test'], { windowsHide: true, timeout: 5000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, 'PrecisionRing native self-test failed with code ' + result.status);
}

console.log('gameScreen: all passed');
