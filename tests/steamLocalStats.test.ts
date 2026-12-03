import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

// Steam's own files on the PC (achievement help, step 4, Dec 2 2026): the binary KeyValues reader and the signed-in
// account, on a file built the way Steam writes it.
const require = createRequire(import.meta.url);
const { parseBinaryKV, accountIdFor } = require("../electron/steamLocalStats.cjs");

const kv = (d: Record<string, any>): Buffer => Buffer.concat(Object.entries(d).map(([k, v]) => {
  const name = Buffer.from(`${k}\0`);
  if (v && typeof v === "object") return Buffer.concat([Buffer.from([0]), name, kv(v), Buffer.from([8])]);
  if (typeof v === "number") { const b = Buffer.alloc(4); b.writeInt32LE(v); return Buffer.concat([Buffer.from([2]), name, b]); }
  return Buffer.concat([Buffer.from([1]), name, Buffer.from(`${v}\0`)]);
}));

const parsed = parseBinaryKV(Buffer.concat([kv({ "400": { stats: { "1": { type: "ACHIEVEMENTS", bits: { "0": { name: "ACH_A", display: { name: { english: "Lab Rat", german: "Laborratte" } } } } } } } }), Buffer.from([8])]));
assert.equal(parsed["400"].stats["1"].bits["0"].display.name.english, "Lab Rat");
assert.equal(parsed["400"].stats["1"].type, "ACHIEVEMENTS");
assert.deepEqual(parseBinaryKV(Buffer.concat([kv({ cache: { "1": { data: 5 } } }), Buffer.from([8])])), { cache: { "1": { data: 5 } } });
assert.throws(() => parseBinaryKV(Buffer.from([0x09, 0x61, 0x00])), /unknown type/);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qc-steam-"));
fs.mkdirSync(path.join(dir, "config"));
fs.writeFileSync(path.join(dir, "config", "loginusers.vdf"), '"users"\n{\n\t"76561197960265729"\n\t{\n\t\t"MostRecent"\t\t"0"\n\t}\n\t"76561197960266962"\n\t{\n\t\t"MostRecent"\t\t"1"\n\t}\n}\n');
assert.equal(accountIdFor(dir, null), "1234");
assert.equal(accountIdFor(dir, "76561197960265829"), "101"); // a linked Steam ID wins
assert.equal(accountIdFor(path.join(dir, "nope"), null), null);

console.log("steamLocalStats tests passed");
