// Windows HDR screenshot. No background session or extra AI request.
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
function runNative(point, launch = require('node:child_process').spawnSync, mode = 'hdr') {
  const backup = mode === 'gdi';
  const args = [String(point.x),String(point.y)];
  if (backup) args.unshift('snapshot');
  // On a busy HDR display, graphics initialization alone took 480–520 ms.
  const {status,stdout:jpeg,error} = launch(path.join(__dirname,backup?'PrecisionRing.exe':'HdrCapture.exe'),
    args, {
      windowsHide:true, timeout:backup?450:1150, maxBuffer:maxBytes, stdio:['ignore','pipe','ignore']
    });
  if (!backup && status === 2 && !error) return {}; // SDR uses Chromium as before.
  if (error || status !== 0 || !jpeg || jpeg.length < 100 || jpeg.length > maxBytes ||
      jpeg.readUInt16BE(0) !== 0xffd8 || jpeg.readUInt16BE(jpeg.length-2) !== 0xffd9)
    return { reason:error?.code==='ETIMEDOUT'?'timeout':'unavailable' };
  return { mode, image:'data:image/jpeg;base64,' + jpeg.toString('base64') };
}
if (!isMainThread && workerData?.qcHdr) parentPort.postMessage(runNative(workerData.qcHdr,undefined,workerData.mode));

function createHdrCapture({ start = (point,mode) => new Worker(__filename.replace(/app\.asar(?=[\\/])/,'app.asar.unpacked'), { workerData:{qcHdr:point,mode} }),
                            timeout = 1300, backupTimeout = 600, warn = console.warn } = {}) {
  let active;
  function stop() { active?.cancel(); }
  function attempt(job, point, mode) {
    return new Promise(resolve => {
      let worker, timer, complete = false;
      const finish = result => {
        if (complete) return;
        complete = true;
        clearTimeout(timer);
        resolve(result);
      };
      job.cancel = () => {
        job.cancelled = true;
        finish({});
        worker?.terminate().catch(() => {});
      };
      try {
        worker = start(point,mode);
        timer = setTimeout(() => {
          finish({reason:'timeout'});
          worker.terminate().catch(() => {});
        }, mode==='hdr'?timeout:backupTimeout);
        worker.once('error', () => finish({reason:'worker-error'}));
        worker.once('message', finish);
        worker.once('exit', () => finish({reason:'early-exit'}));
      } catch { finish({reason:'worker-unavailable'}); }
    });
  }
  async function capture(screen, display, signal) {
    if (process.platform !== 'win32') return null;
    let point;
    try { point = monitorPoint(screen, display); } catch { return null; }
    if (!point || signal?.aborted) return null;
    if (active?.id === display.id && active.signal === signal) return active.promise;
    stop();
    const job = { id: display.id, signal };
    active = job;
    const cancel = () => job.cancel();
    signal?.addEventListener('abort',cancel,{once:true});
    job.promise = (async () => {
      try {
        for (const mode of ['hdr','gdi']) {
          const result = await attempt(job,point,mode);
          if (job.cancelled) return null;
          if (!result.reason) return result.image ? result : null;
          warn(mode+'-'+result.reason);
        }
        return null;
      } finally {
        signal?.removeEventListener('abort',cancel);
        if (active === job) active = undefined;
      }
    })();
    return job.promise;
  }
  return { capture, stop };
}

module.exports = { createHdrCapture, monitorPoint, runNative };
