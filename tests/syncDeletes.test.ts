// Run: npm run test:sync   (or: npx tsx tests/syncDeletes.test.ts)
// Review, Dec 21 2026: a deleted answer stays deleted. The real sync hook (useCloudSync) and the real Undo, on PCs with
// their own storage, one made-up account store and a clock the test moves. No network, no Firebase.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mock } from 'node:test';
import { build } from 'esbuild';
import type { GameTab } from '../src/types';

mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
console.error = () => {}; // the hook's own log
const log = console.log;
console.log = () => {};
const G = globalThis as any;
G.IS_REACT_ACT_ENVIRONMENT = true;
G.window = { event: undefined, HTMLIFrameElement: class {} };
const require = createRequire(import.meta.url);
const React = require('react');
const { createRoot } = require('react-dom/client');

// The app's own code, once per PC (each has its own memory). Firebase and the server's address are the test's.
const stub = (names: string) => `const { ${names} } = globalThis.__qcFake; export { ${names} };`;
const fakes: Record<string, string> = {
  'firebase/firestore': stub('doc, onSnapshot, setDoc, getDoc, runTransaction'),
  'firebase/auth': stub('onAuthStateChanged, signOut, getRedirectResult, browserPopupRedirectResolver') + ' export const User = null;',
  '../lib/firebase': 'export const auth = globalThis.__qcFake.auth, db = {};',
  '../utils/api': "export const getApiBaseUrl = () => '';",
};
const code = (await build({
  stdin: { contents: "export * from './src/hooks/useCloudSync'; export * from './src/hooks/tabMerge'; export * from './src/utils/undoDelete';", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react'], logLevel: 'silent', define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'fakes', setup(b) {
    b.onResolve({ filter: /firebase|\/utils\/api$/ }, (a) => (fakes[a.path] ? { path: a.path, namespace: 'fake' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ contents: fakes[a.path], loader: 'js' }));
  } }],
})).outputFiles[0].text;

const copy = <T>(x: T): T => structuredClone(x);
/** Everything due up to then, a step at a time, with what the app does about it. */
const settle = async () => { for (let i = 0; i < 12; i++) await React.act(async () => { await Promise.resolve(); }); };
const pass = async (ms: number) => { for (let left = ms; left > 0; left -= 250) { await React.act(async () => { mock.timers.tick(Math.min(250, left)); }); await settle(); } };

/** The accounts' records. Like Firestore: a transaction whose record changed meanwhile runs again, and none works offline. */
class Cloud {
  docs = new Map<string, any>(); rev = new Map<string, number>(); watching = new Set<{ pc: PC; uid: string; cb: (s: any) => void }>(); writes = 0;
  shot = (uid: string) => { const d = copy(this.docs.get(uid)); return { exists: () => !!d, data: () => d, metadata: { fromCache: false, hasPendingWrites: false } }; };
  put(uid: string, data: any) {
    this.docs.set(uid, copy(data)); this.rev.set(uid, (this.rev.get(uid) || 0) + 1); this.writes++;
    for (const w of this.watching) if (w.uid === uid && w.pc.online) queueMicrotask(() => { if (this.watching.has(w)) w.cb(this.shot(uid)); });
  }
  tabs = (uid: string): GameTab[] => this.docs.get(uid)?.tabs || [];
  ids = (uid: string) => this.tabs(uid).flatMap((t) => t.messages.map((m) => m.id));
  deleted = (uid: string) => Object.keys(this.docs.get(uid)?.deletedTabs || {}).sort();
}
class PC {
  data: Map<string, string>; online = true; delay = 0; uid: string | null = null; app: any; sync: any; tabs: GameTab[] = []; settings: any = {};
  private root: any; private authCb: any; private setTabs: any; undo: any; finals: any[] = []; tried = 0;
  events = new EventTarget();
  constructor(private cloud: Cloud, disk = new Map<string, string>()) { this.data = disk; }
  async start(uid: string | null) {
    const pc = this, cloud = this.cloud, disk = this.data;
    const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, String(v)); }, removeItem: (k: string) => { disk.delete(k); },
      key: (i: number) => [...disk.keys()][i] ?? null, get length() { return disk.size; }, clear: () => disk.clear() };
    const wait = () => new Promise<void>((r) => (pc.delay ? setTimeout(r, pc.delay) : r()));
    const reach = async () => { await wait(); if (!pc.online) throw Object.assign(new Error('offline'), { code: 'unavailable' }); };
    const fake = {
      auth: { currentUser: null, app: {} }, signOut: async () => {}, browserPopupRedirectResolver: {}, getRedirectResult: async () => null,
      onAuthStateChanged: (_a: any, cb: any) => { pc.authCb = cb; return () => {}; },
      doc: (_db: any, col: string, id: string) => ({ col, id }),
      getDoc: async (r: any) => { await reach(); return cloud.shot(r.id); },
      setDoc: async (r: any, data: any) => { await reach(); cloud.put(r.id, { ...cloud.docs.get(r.id), ...data }); },
      onSnapshot: (r: any, cb: any) => {
        if (r.col !== 'users') return () => {};
        const w = { pc, uid: r.id, cb }; cloud.watching.add(w);
        if (pc.online) queueMicrotask(() => { if (cloud.watching.has(w)) cb(cloud.shot(r.id)); });
        return () => cloud.watching.delete(w);
      },
      runTransaction: async (_db: any, fn: any) => {
        pc.tried++;
        for (;;) {
          let at = 0, write: any = null;
          const out = await fn({ get: async (r: any) => { await reach(); at = cloud.rev.get(r.id) || 0; return cloud.shot(r.id); }, set: (r: any, data: any) => { write = [r.id, data]; } });
          await reach();
          if (write && (cloud.rev.get(write[0]) || 0) !== at) continue;
          if (write) cloud.put(write[0], { ...cloud.docs.get(write[0]), ...write[1] });
          return out;
        }
      },
    };
    const on = this.events, document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
    const window: any = { addEventListener: on.addEventListener.bind(on), removeEventListener: on.removeEventListener.bind(on), dispatchEvent: on.dispatchEvent.bind(on), localStorage: storage, location: { origin: '' } };
    G.__qcFake = fake;
    const module = { exports: {} as any };
    new Function('module', 'exports', 'require', 'window', 'localStorage', 'document', 'navigator', 'fetch', code)(
      module, module.exports, require, window, storage, document, { userAgent: '' }, async () => ({ json: async () => ({ proQueriesAvailable: 5, subscriptionStatus: 'beta' }) }));
    this.app = module.exports;
    this.undo = new this.app.UndoableDelete((d: any, of: any) => pc.finals.push([d.ids, of]));
    // The part of App.tsx that holds the games and the settings.
    const Holder = () => {
      const [tabs, setTabs] = React.useState(() => JSON.parse(disk.get('quest_compendium_tabs') || '[]'));
      const [settings, setSettings] = React.useState({});
      pc.tabs = tabs; pc.setTabs = setTabs; pc.settings = settings;
      React.useEffect(() => { disk.set('quest_compendium_tabs', JSON.stringify(tabs)); }, [tabs]);
      pc.sync = pc.app.useCloudSync(settings, tabs, setSettings, setTabs);
      return null;
    };
    const listen = { addEventListener() {}, removeEventListener() {} };
    this.root = createRoot({ nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: { nodeType: 9, ...listen }, ...listen, childNodes: [], lastChild: null, textContent: '' });
    await React.act(async () => this.root.render(React.createElement(Holder)));
    if (uid) await this.signIn(uid);
  }
  async signIn(uid: string | null) {
    this.uid = uid;
    const user = uid && { uid, email: null, getIdToken: async () => 'x' };
    await React.act(async () => { this.app && (G.__qcFake.auth.currentUser = user); this.authCb(user); });
    this.undo.accountIs(uid); // as App.tsx does
    await settle();
  }
  edit = async (fn: (t: GameTab[]) => GameTab[]) => { await React.act(async () => this.setTabs(fn)); };
  /** App.tsx deleteQa. */
  async remove(ids: string[]) {
    const t = this.tabs.find((x) => x.messages.some((m) => ids.includes(m.id)))!;
    await React.act(async () => {
      this.undo.start({ ids, tabId: t.id, removed: t.messages }, this.uid);
      this.setTabs((all: GameTab[]) => all.map((x) => (x.id === t.id ? { ...x, messages: x.messages.filter((m) => !ids.includes(m.id)), lastActive: Date.now() } : x)));
    });
  }
  /** App.tsx undoDelete. */
  async undoIt() {
    const d = this.undo.undo(this.uid);
    if (d) await this.edit((all) => all.map((x) => (x.id === d.tabId ? { ...x, messages: d.removed, lastActive: Date.now() } : x)));
    return !!d;
  }
  async connect(online: boolean, news = true) {
    this.online = online;
    if (!online) return;
    await React.act(async () => {
      this.events.dispatchEvent(new Event('online'));
      if (news) for (const w of this.cloud.watching) if (w.pc === this) w.cb(this.cloud.shot(w.uid));
    });
    await settle();
  }
  /** The app is gone without a word (a crash, a power cut): nothing more runs. Its storage stays. */
  async crash() {
    clearTimeout(this.undo.pending?.timer);
    for (const w of [...this.cloud.watching]) if (w.pc === this) this.cloud.watching.delete(w);
    await React.act(async () => this.root.unmount());
    return this.data;
  }
  ids = () => this.tabs.flatMap((t) => t.messages.map((m) => m.id));
  record = (uid: string | null = this.uid) => Object.keys(this.app.readTombstones(uid)).sort();
}
const QA = ['q1', 'a1'], both = [...QA].sort();
const game = (o: any = {}): any => ({ id: 't', name: 'Example', createdAt: 900_000, lastActive: 900_002, notes: '', messages: [
  { id: 'q1', role: 'user', text: 'Q', timestamp: 900_001 }, { id: 'a1', role: 'assistant', replyTo: 'q1', text: 'A', timestamp: 900_002 }], ...o });
const cloudWith = (docs: Record<string, any[]>) => { const c = new Cloud(); for (const [uid, tabs] of Object.entries(docs)) c.docs.set(uid, { tabs, deletedTabs: {}, settings: {} }); return c; };

let passed = 0;
const running: PC[] = [];
const pcOn = async (cloud: Cloud, uid: string | null, disk?: Map<string, string>) => { const pc = new PC(cloud, disk); running.push(pc); await pc.start(uid); await pass(2000); return pc; };
async function test(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; log('PASS  ' + name); }
  catch (e: any) { log('FAIL  ' + name + '   -> ' + String(e.stack || e.message).split('\n').slice(0, 14).join('\n')); process.exitCode = 1; }
  for (const pc of running.splice(0)) await pc.crash().catch(() => {});
}

await test('Undo runs out after the first upload, nothing else changes: a second PC with an old copy does not bring it back', async () => {
  const cloud = cloudWith({ A: [game()] }), a = await pcOn(cloud, 'A'), b = await pcOn(cloud, 'A');
  assert.deepEqual(b.ids(), QA);
  await b.connect(false);
  await a.edit((t) => t.map((x) => ({ ...x, notes: 'changed too', lastActive: Date.now() })));
  await a.remove(QA);
  await pass(2000);
  assert.equal(cloud.tabs('A')[0].notes, 'changed too'); // the one-second upload is done
  assert.deepEqual(cloud.deleted('A'), []);               // and the delete isn't final yet
  await pass(9000);
  assert.deepEqual(cloud.deleted('A'), both);
  assert.deepEqual(cloud.ids('A'), []);
  await b.connect(true); await pass(5000);
  assert.deepEqual([b.ids(), a.ids(), cloud.ids('A')], [[], [], []]);
  assert.deepEqual(b.record(), both);
  const writes = cloud.writes, tried = a.tried + b.tried;
  await pass(60_000);
  assert.deepEqual([cloud.writes, a.tried + b.tried], [writes, tried], 'nothing more to send');
});
await test('Undo at seven seconds: back on both PCs, nothing recorded', async () => {
  const cloud = cloudWith({ A: [game()] }), a = await pcOn(cloud, 'A'), b = await pcOn(cloud, 'A');
  await a.remove(QA);
  await pass(7000);
  assert.deepEqual(a.ids(), []);
  assert.equal(await a.undoIt(), true);
  await pass(20_000);
  assert.deepEqual([a.ids(), b.ids(), cloud.ids('A')], [QA, QA, QA]);
  assert.deepEqual([a.record(), cloud.deleted('A'), a.finals], [[], [], []]);
});
await test('while Undo shows, two PCs that are both on do not answer each other back and forth', async () => {
  const cloud = cloudWith({ A: [game()] }), a = await pcOn(cloud, 'A'), b = await pcOn(cloud, 'A');
  const before = cloud.writes;
  await a.remove(QA); await pass(7500);
  assert.ok(cloud.writes - before <= 1, `${cloud.writes - before} writes`);
  await pass(5000);
  assert.deepEqual([a.ids(), b.ids(), cloud.ids('A')], [[], [], []]);
});
await test('an upload that takes longer than Undo does not wipe the deletion it did not know of', async () => {
  const cloud = cloudWith({ A: [game()] }), a = await pcOn(cloud, 'A');
  a.delay = 6000; // each trip to the account
  await a.remove(QA);
  await pass(8500);
  assert.deepEqual(a.record(), both);
  await pass(6000);   // the first upload is back
  assert.deepEqual(a.record(), both);
  await pass(20_000);
  assert.deepEqual([cloud.deleted('A'), cloud.ids('A'), a.ids()], [both, [], []]);
});
await test('offline when Undo runs out: sent once the connection is back', async () => {
  const cloud = cloudWith({ A: [game()] }), a = await pcOn(cloud, 'A');
  await a.connect(false); await a.remove(QA); await pass(60_000);
  assert.ok(a.tried < 8, `${a.tried} tries in a minute`);
  assert.deepEqual(cloud.deleted('A'), []);
  await a.connect(true, false); await pass(3000); // (before the account's own news arrives)
  assert.deepEqual([cloud.deleted('A'), cloud.ids('A')], [both, []]);
});
await test('an upload that fails is tried again by itself', async () => {
  const cloud = cloudWith({ A: [game()] }), a = await pcOn(cloud, 'A');
  a.online = false; await a.remove(QA); await pass(12_000);
  a.online = true; // no "online" from the browser: it never knew
  await pass(60_000);
  assert.deepEqual([cloud.deleted('A'), cloud.ids('A')], [both, []]);
});
await test('closed offline after Undo ran out: the next start sends it', async () => {
  const cloud = cloudWith({ A: [game()] }), a = await pcOn(cloud, 'A');
  await a.connect(false); await a.remove(QA); await pass(9000);
  const again = await pcOn(cloud, 'A', await a.crash());
  assert.deepEqual([cloud.deleted('A'), cloud.ids('A'), again.ids()], [both, [], []]);
});
await test('a crash while Undo shows: the delete is finished at the next start, right away or when its time is up', async () => {
  for (const later of [0, 3_600_000]) {
    const cloud = cloudWith({ A: [game()] }), a = await pcOn(cloud, 'A');
    await a.remove(QA); await pass(3000);
    const disk = await a.crash();
    assert.deepEqual(cloud.deleted('A'), []);
    if (later) mock.timers.tick(later);
    const again = await pcOn(cloud, 'A', disk);
    assert.deepEqual(again.ids(), []);
    await pass(later ? 1000 : 8000);
    assert.deepEqual([cloud.deleted('A'), cloud.ids('A'), again.ids()], [both, [], []]);
    assert.equal([...disk.keys()].some((k) => k.startsWith('quest_held')), false);
  }
});
await test('another account signs in before Undo runs out: the delete is the first one\'s, and the second one\'s games are untouched', async () => {
  // Both have a game with the same ids: the hardest case to keep apart.
  const cloud = cloudWith({ A: [game()], B: [game({ name: 'B\'s' })] }), pc = await pcOn(cloud, 'A');
  await pc.remove(QA); await pass(3000);
  await pc.signIn('B');
  assert.equal(await pc.undoIt(), false);
  await pass(20_000);
  assert.deepEqual([pc.ids(), cloud.ids('B'), cloud.deleted('B'), pc.record('B')], [QA, QA, [], []]);
  assert.deepEqual([pc.finals, pc.record('A')], [[[QA, 'A']], both]);
  await pc.signIn('A'); await pass(3000);
  assert.deepEqual([cloud.deleted('A'), cloud.ids('A'), pc.ids()], [both, [], []]);
  assert.deepEqual([cloud.ids('B'), cloud.deleted('B')], [QA, []]);
});
for (const [when, at] of [['before it read the account', 9500], ['before it wrote', 14_000]] as const) await test(`another account signs in while an upload is on its way, ${when}`, async () => {
  const cloud = cloudWith({ A: [game()], B: [game({ id: 'b', name: 'B\'s', messages: [] })] }), pc = await pcOn(cloud, 'A');
  pc.delay = 4000; // each trip: the final upload leaves at 9 s, has read the account at 13 s and is through at 17 s
  await pc.remove(QA); await pass(9250);
  cloud.docs.get('A').tabs.push(game({ id: 'phone', messages: [] })); // made on the phone just now
  await pass(at - 9250);
  await pc.signIn('B'); await pass(1000);
  pc.delay = 0; await pass(20_000);
  assert.deepEqual([pc.tabs.map((t) => t.id), cloud.tabs('B').map((t) => t.id), cloud.deleted('B'), pc.record('B')], [['b'], ['b'], [], []]);
  assert.deepEqual(cloud.tabs('A').map((t) => t.id).sort(), ['phone', 't']); // B's never went to A
  await pc.signIn('A'); await pass(3000);
  assert.deepEqual([cloud.deleted('A'), cloud.ids('A'), pc.tabs.map((t) => t.id)], [both, [], ['phone', 't']]);
});
await test('a game deleted on its own, and deleting twice in a row', async () => {
  const more = game(); more.messages = [...more.messages, { id: 'q2', role: 'user', text: 'Q2', timestamp: 900_003 }, { id: 'a2', role: 'assistant', replyTo: 'q2', text: 'A2', timestamp: 900_004 }];
  const cloud = cloudWith({ A: [more] }), a = await pcOn(cloud, 'A');
  await a.remove(QA); await pass(1000); await a.remove(['q2', 'a2']);
  assert.deepEqual(a.record(), both); // the first is final at once
  assert.equal(await a.undoIt(), true);
  await pass(5000);
  assert.deepEqual(cloud.ids('A'), ['q2', 'a2']);
  await React.act(async () => { a.app.recordTombstone('t', Date.now(), 'A'); }); // only the record: the game itself goes with it
  await pass(3000);
  assert.deepEqual([cloud.tabs('A'), a.tabs], [[], []]);
});

log(`\n${passed} tests passed` + (process.exitCode ? ' (WITH FAILURES)' : ''));
process.exit();
