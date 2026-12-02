// Bridge for the hidden D-input controller reader (hidPads.html): layouts and reports go to the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qcHidPads', {
  layout: (p) => ipcRenderer.send('hid-pad-layout', p),
  report: (r) => ipcRenderer.send('hid-pad-report', r),
  gone: (key) => ipcRenderer.send('hid-pad-gone', key),
  log: (msg) => ipcRenderer.send('hid-pad-log', String(msg || '')),
});
