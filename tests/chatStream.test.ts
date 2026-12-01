// Run: npm run test:sync   (or: npx tsx tests/chatStream.test.ts)
import assert from "node:assert/strict";
import { readChatStream } from "../src/utils/chatStream";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

/** A streamed reply arriving in the given chunks (split anywhere, even inside a line). */
function streamed(chunks: string[], type = "application/x-ndjson; charset=utf-8") {
  const enc = new TextEncoder();
  const body = new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(enc.encode(x)); c.close(); } });
  return new Response(body, { status: 200, headers: { "Content-Type": type } });
}

const lines = [
  { t: "text", add: "Yes, take" }, { t: "reset" }, { t: "searching" }, { t: "text", add: "Yes, " }, { t: "text", add: "take it." },
  { t: "text", replace: "Yes, take it now." }, { t: "done", status: 200, text: "Yes, take it now.", chat: true, modelUsed: "Gemini 3.8 Flash (chat)" },
].map((o) => JSON.stringify(o) + "\n").join("");

await test("the reply grows, starts over on reset, and the result is the done body", async () => {
  const seen: string[] = []; let searching = 0;
  const r = await readChatStream(streamed([lines.slice(0, 7), lines.slice(7, 50), lines.slice(50)]), (t) => seen.push(t), () => searching++);
  assert.deepEqual(seen, ["Yes, take", "", "Yes, ", "Yes, take it.", "Yes, take it now."]);
  assert.equal(searching, 1);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { text: "Yes, take it now.", chat: true, modelUsed: "Gemini 3.8 Flash (chat)" });
});

await test("what it's doing before it writes comes as steps, apart from the text", async () => {
  const seen: string[] = [], steps: string[] = [];
  const body = [{ t: "step", text: "Checking Barcus's path" }, { t: "step", text: "Tracking Barcus's travels" }, { t: "text", add: "Yes." }, { t: "done", status: 200, text: "Yes." }].map((o) => JSON.stringify(o) + "\n").join("");
  const r = await readChatStream(streamed([body]), (t) => seen.push(t), undefined, undefined, (s) => steps.push(s));
  assert.deepEqual(steps, ["Checking Barcus's path", "Tracking Barcus's travels"]);
  assert.deepEqual(seen, ["Yes."]);
  assert.equal((await r.json()).text, "Yes.");
});

await test("a limit or error sent as done keeps its status", async () => {
  const r = await readChatStream(streamed([JSON.stringify({ t: "done", status: 429, modelUsed: "Limit Reached", text: "Used up" }) + "\n"]), () => {});
  assert.equal(r.status, 429);
  assert.equal((await r.json()).modelUsed, "Limit Reached");
});

await test("a stream that stops before done is an error, not a blank answer", async () => {
  const r = await readChatStream(streamed([JSON.stringify({ t: "text", add: "Half" }) + "\n"]), () => {});
  assert.equal(r.status, 502);
});

await test("a reply that wasn't streamed passes through untouched", async () => {
  const plain = new Response(JSON.stringify({ text: "Hi" }), { status: 200, headers: { "Content-Type": "application/json" } });
  assert.equal(await readChatStream(plain, () => {}), plain);
  const denied = new Response("no", { status: 401 });
  assert.equal(await readChatStream(denied, () => {}), denied);
});

console.log(`\n${passed} passed`);
