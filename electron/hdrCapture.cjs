// Windows HDR screenshot. One invocation, no background session or extra AI request.
const { Worker, workerData, parentPort, isMainThread } = require('node:worker_threads');
const path = require('node:path');
const maxBytes = 2 * 1024 * 1024;

function monitorPoint(screen, display) {
  const { x, y, width, height } = display.bounds;
  const center = { x: Math.floor(x + width / 2), y: Math.floor(y + height / 2) };
  const point = screen.dipToScreenPoint(center);
  if (!Number.isSafeInteger(point.x) || !Number.isSafeInteger(point.y)) return null;
  return point;
}

// Windows may synchronously inspect a newly installed binary during CreateProcess.
// Even that part must run off the UI thread. Only this short-lived worker waits.
function runNative(point, launch = require('node:child_process').spawnSync) {
  const {status,stdout:jpeg,error} = launch(path.join(__dirname,'HdrCapture.exe'),
    [String(point.x),String(point.y)], {
      windowsHide:true, timeout:490, maxBuffer:maxBytes, stdio:['ignore','pipe','ignore']
    });
  if (status === 2) return {}; // SDR
  if (error || status !== 0 || !jpeg || jpeg.length < 100 || jpeg.length > maxBytes ||
      jpeg.readUInt16BE(0) !== 0xffd8 || jpeg.readUInt16BE(jpeg.length-2) !== 0xffd9)
    return { reason:'HDR unavailable' };
  return { image:'data:image/jpeg;base64,' + jpeg.toString('base64') };
}
if (!isMainThread && workerData?.qcHdr) parentPort.postMessage(runNative(workerData.qcHdr));

function createHdrCapture({ start = point => new Worker(__filename.replace(/app\.asar(?=[\\/])/,'app.asar.unpacked'), { workerData:{qcHdr:point} }),
                            timeout = 570, warn = console.warn } = {}) {
  let active;
  function stop() { active?.cancel(); }
  async function capture(screen, display) {
    if (process.platform !== 'win32') return null;
    let point;
    try { point = monitorPoint(screen, display); } catch { return null; }
    if (!point) return null;
    if (active?.id === display.id) return active.promise;
    stop();
    const job = { id: display.id };
    active = job;
    job.promise = new Promise(resolve => {
      let worker, timer, complete = false;
      const finish = (image, reason) => {
        if (complete) return;
        complete = true;
        clearTimeout(timer);
        if (active === job) active = undefined;
        if (reason) warn('[capture] using standard screenshot:', reason);
        resolve(image);
      };
      job.cancel = (reason) => {
        finish(null, reason);
        worker?.terminate().catch(() => {});
      };
      try {
        worker = start(point);
        timer = setTimeout(() => job.cancel('HDR timeout'), timeout);
        worker.once('error', () => finish(null, 'HDR worker error'));
        worker.once('message', ({image, reason}) => finish(image || null, reason));
        worker.once('exit', () => finish(null, 'HDR worker exited early'));
      } catch { job.cancel('HDR helper unavailable'); }
    });
    return job.promise;
  }
  return { capture, stop };
}

module.exports = { createHdrCapture, monitorPoint, runNative };
