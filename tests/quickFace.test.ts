// Run: npx tsx tests/quickFace.test.ts   (a face for Quick, Dec 7 2026: the orb grows into it, it speaks the reply, then goes)
import assert from "node:assert/strict";
// Fakes: localStorage, the desktop bridge, fetch, and a Web Audio clock that runs on setTimeout.
const store: Record<string, string> = { "qc-live-face": "real", "qc-live-avatar": "knight1" };
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const msgs: any[] = []; let statusCb: any = null;
(globalThis as any).window = globalThis; (globalThis as any).location = { protocol: "http:", hostname: "localhost", origin: "http://localhost:3000", host: "localhost:3000", href: "http://localhost:3000/" };
(globalThis as any).electronAPI = { liveFace: (m: any) => msgs.push(m), onLiveFaceStatus: (cb: any) => { statusCb = cb; return () => {}; } };
let connectDelay = 0; let pictureDelay = 0;
(globalThis as any).fetch = async (url: string) => {
  if (url.includes("/api/live/avatars")) { await new Promise((r) => setTimeout(r, pictureDelay)); return new Response(JSON.stringify({ avatars: [{ id: "knight1", image: "https://x.test/k.png" }] })); }
  if (url.includes("/api/live/avatar")) { await new Promise((r) => setTimeout(r, connectDelay)); return new Response(JSON.stringify({ sessionToken: "tok" })); }
  throw new Error("unexpected " + url);
};
const t0 = Date.now();
class Ctx {
  state = "running"; sampleRate = 48000; destination = {};
  get currentTime() { return (Date.now() - t0) / 1000; }
  resume() { return Promise.resolve(); }
  createGain() { return { gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
  createBufferSource() {
    const s: any = { connect() {}, stop() {}, start: (at: number) => { setTimeout(() => s.onended && s.onended(), Math.max(0, (at - this.currentTime) * 1000) + s.buffer.duration * 1000); } };
    return s;
  }
  decodeAudioData(_b: ArrayBuffer) { const n = 48000 * 0.5; const d = new Float32Array(n).map((_, i) => Math.sin(i / 20) * 0.3); return Promise.resolve({ duration: 0.5, sampleRate: 48000, getChannelData: () => d }); }
}
const { quickFace } = await import("../src/utils/quickFace");
const { TtsPlayer } = await import("../src/utils/ttsPlayer");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Faces are tabled (owner, Dec 8 2026): none for Quick, whatever was picked; the rest is for when they come back.
const { FACES_TABLED } = await import("../src/utils/liveSession");
if (FACES_TABLED) { assert.equal(quickFace.on(), false); assert.equal(quickFace.realFace(), ""); quickFace.wake(); assert.equal(quickFace.tap(), undefined); assert.equal(msgs.length, 0); console.log("PASS faces tabled: nothing for Quick"); process.exit(0); }
const kinds = () => msgs.map((m) => m.type);

// 1. Asking: the face grows (its picture) and a session opens.
assert.equal(quickFace.on(), true);
assert.equal(quickFace.realFace(), "knight1");
quickFace.wake();
await wait(600);
assert.deepEqual(kinds(), ["start", "connect"]);
assert.equal(msgs[0].mode, "real"); assert.equal(msgs[0].image, "https://x.test/k.png"); assert.equal(msgs[1].rate, 24000);
statusCb("ready");
// 2. The reply: two pieces go to the face as 24 kHz PCM, our own output silent; then 'end'.
let ended = false;
const p = new TtsPlayer(() => { ended = true; }, new Ctx() as any, quickFace.tap());
p.enqueue(new ArrayBuffer(8)); p.enqueue(new ArrayBuffer(8)); p.finish();
await wait(1300);
assert.equal(ended, true);
const pcm = msgs.filter((m) => m.type === "pcm");
const samples = pcm.reduce((n, m) => n + Buffer.from(m.data, "base64").length / 2, 0);
assert.equal(samples, 24000, "1 s of speech at 24 kHz");
assert.equal((p as any).out.gain.value, 0, "own playback silent while the face speaks");
assert.equal(kinds().at(-1), "end");
console.log("PASS reply spoken by the face:", pcm.length, "chunks");

// 3. A face that isn't ready in 2.5 s: the reply is heard as usual (nothing sent to it).
msgs.length = 0;
(quickFace as any).ready = false; (quickFace as any).connecting = true;
const p2 = new TtsPlayer(() => {}, new Ctx() as any, quickFace.tap());
const tStart = Date.now();
p2.enqueue(new ArrayBuffer(8)); p2.finish();
await wait(3300);
assert.ok(Date.now() - tStart >= 2500);
assert.equal(msgs.filter((m) => m.type === "pcm").length, 0);
assert.equal((p2 as any).out.gain.value, 1, "heard as usual");
console.log("PASS not ready in time: heard as usual");

// 4. Ten seconds after the reply, the session closes and the face goes back into the orb.
msgs.length = 0;
await wait(10_300);
assert.deepEqual(kinds(), ["off"]);
console.log("PASS goes away 10 s after the reply");

// 5. The token back before the picture (as on Dec 7): the session is still sent only after the face is up.
msgs.length = 0; pictureDelay = 700; (quickFace as any).image.at = 0;
quickFace.wake();
await wait(1000);
assert.deepEqual(kinds(), ["start", "connect"]);
statusCb("ready");
assert.equal((quickFace as any).ready, true);
console.log("PASS token before the picture: still connects");

// 6. Live on: no face for Quick. Face off: none either.
store["qc-live-face"] = "off";
assert.equal(quickFace.on(), false);
assert.equal(quickFace.tap(), undefined);
console.log("PASS off when no face is picked");
process.exit(0);
