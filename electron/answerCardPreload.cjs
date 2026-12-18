// Bridge for the pop-up answer over the game (answerCard.html): what to show, More, the timer, and back: its size,
// whether More has more, and its buttons (More / Open / ✕); what the mouse is over (the main process hit-tests it
// against the parts the page reports). The orb (Nov 19 2026): its state, and back: its clicks and its menu.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qcCard', {
  onShow: (cb) => ipcRenderer.on('card-show', (e, data) => cb(data || {})),
  onHide: (cb) => ipcRenderer.on('card-hide', () => cb()),
  onControls: (cb) => ipcRenderer.on('card-controls', (e, on) => cb(!!on)),
  onNavigate: (cb) => ipcRenderer.on('card-navigate', (e, key) => cb(key)),
  onMore: (cb) => ipcRenderer.on('card-more', () => cb()),
  // More of the answer to read aloud (Nov 23 2026): the footer says how to hear it.
  onRead: (cb) => ipcRenderer.on('card-read', (e, r) => cb(r || {})),
  onTimer: (cb) => ipcRenderer.on('card-timer', (e, t) => cb(t || {})),
  size: (h) => ipcRenderer.send('card-size', Number(h) || 0),
  state: (s) => ipcRenderer.send('card-state', s || {}),
  action: (what) => ipcRenderer.send('card-action', String(what || '')),
  onOrb: (cb) => ipcRenderer.on('orb-state', (e, s) => cb(s || {})),
  onHover: (cb) => ipcRenderer.on('orb-hover', (e, id) => cb(String(id || ''))),
  // The mini player on the card (Nov 20 2026): a video playing (the card's time waits) or stopped.
  video: (on) => ipcRenderer.send('card-video', !!on),
  hits: (list) => ipcRenderer.send('orb-hits', Array.isArray(list) ? list : []),
  orb: (what) => ipcRenderer.send('orb-action', String(what || '')),
  // The quick menu's fan is out of the orb (Nov 19 2026): the orb glows brighter.
  onFan: (cb) => ipcRenderer.on('orb-fan', (e, on) => cb(!!on)),
  // Talk (Dec 1 2026): the orb listening ('listen'), a Talk reply being read ('speak'), or resting ('').
  onTalk: (cb) => ipcRenderer.on('orb-talk', (e, m) => cb(String(m || ''))),
  // How loud the voice is (0-1), 20 a second while one is going: the orb moves with it (Dec 1 2026).
  onLevel: (cb) => ipcRenderer.on('orb-level', (e, v) => cb(Number(v) || 0)),
  // Live mode (Dec 3 2026): {on, listening, speaking, left}, and whether the account has it (the menu's item).
  onLive: (cb) => ipcRenderer.on('orb-live', (e, o) => cb(o && typeof o === 'object' ? o : { on: false })),
  onLiveOffered: (cb) => ipcRenderer.on('orb-live-offered', (e, on) => cb(!!on)),
  // Live's face in the orb (Dec 7 2026, owner-only test): start / Live's voice / end / stop / off, and back its state.
  onFace: (cb) => ipcRenderer.on('orb-face', (e, m) => cb(m && typeof m === 'object' ? m : {})),
  faceStatus: (s) => ipcRenderer.send('face-status', String(s || '')),
});
