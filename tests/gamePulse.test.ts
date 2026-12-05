import assert from "node:assert/strict";
import { pulseArea, pulseApp, pulseUpdate } from "../gamePulse";

// As on Cloud Run (a local server is test traffic).
const env = { K_SERVICE: "quest-compendium" } as Record<string, string | undefined>;

// 1. Places count at the area level; nothing for an empty place.
assert.deepEqual(pulseArea("Narshe, Mines"), { slug: "narshe", label: "Narshe" });
assert.deepEqual(pulseArea("  Limgrave  "), { slug: "limgrave", label: "Limgrave" });
assert.equal(pulseArea(""), null);
assert.equal(pulseArea(null), null);

// 2. The app, as /stats tells them apart.
assert.equal(pulseApp("", "Mozilla/5.0 QuestCompendiumDeck/0.29.9"), "deck");
assert.equal(pulseApp("desktop", ""), "desktop");
assert.equal(pulseApp("", "Mozilla/5.0 Electron/30"), "desktop");
assert.equal(pulseApp("site", ""), "site");
assert.equal(pulseApp("web", ""), "web");
assert.equal(pulseApp("", ""), "web");

// 3. One question: the game's month, its day, the app, the area; the player only as a hash.
const at = Date.UTC(2026, 11, 5, 3, 0, 0);
const u = pulseUpdate({ game: "FINAL FANTASY VI", guideKey: "final-fantasy-vi", place: "Narshe, Mines", uid: "player-uid-123", talk: false, app: "desktop", at }, env)!;
assert.equal(u.id, "final-fantasy-vi__2026-12");
const d: any = u.data;
assert.equal(d.key, "final-fantasy-vi");
assert.equal(d.month, "2026-12");
assert.ok(d.apps.desktop, "counted under its app");
assert.ok(d.days["05"], "counted under its day");
assert.ok(d.places.narshe && d.places.narshe.label === "Narshe", "counted under its area");
assert.equal(d.talk, undefined, "a question isn't Talk");
assert.ok(!JSON.stringify(u).includes("player-uid-123"), "no player id is stored");

// 4. A game without a guide gets its own key; Talk is marked; no place, no places.
const t: any = pulseUpdate({ game: "Hollow Knight: Silksong", uid: "x1", talk: true, at }, env)!;
assert.equal(t.id, "hollow-knight-silksong__2026-12");
assert.ok(t.data.talk);
assert.equal(t.data.places, undefined);

// 5. Not counted: switched off, test traffic, no game.
assert.equal(pulseUpdate({ game: "Elden Ring", uid: "x1", talk: false }, { ...env, GAME_PULSE: "0" }), null);
assert.equal(pulseUpdate({ game: "Elden Ring", uid: "guest_test_1", talk: false }, env), null);
assert.equal(pulseUpdate({ game: "Elden Ring", uid: "x1", talk: false }, {}), null, "a local server isn't counted");
assert.equal(pulseUpdate({ game: "", uid: "x1", talk: false }, env), null);
assert.equal(pulseUpdate({ game: "Elden Ring", uid: "", talk: false }, env), null);

console.log("gamePulse: all passed");
