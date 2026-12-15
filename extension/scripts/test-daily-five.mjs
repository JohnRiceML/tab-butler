import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/daily-five.ts", import.meta.url))],
  bundle: true, write: false, format: "esm", target: "es2022",
});
const { readDailyFive, updateDailyFive, dailyFiveKey } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);

const owner = "Goobi";
const now = new Date(2026, 11, 14, 23, 59).getTime();
const blank = readDailyFive(null, owner, now);
const post = (i, fields = {}) => ({
  id: String(i), author: "user" + i, text: "Our new checkout doubled conversion",
  anchor: "new checkout", risk: "none", replyMove: "add_detail",
  replyBrief: "Name the friction of an extra login step", reason: "checkout insight",
  postedAt: now - 1000, score: 0.79, ...fields,
});
const ranked = Array.from({ length: 9 }, (_, i) => post(i + 1));
const update = (state, options) => updateDailyFive(state, { owner, now, ranked, ...options });
const ids = state => state.picks.map(p => Number(p.id));

assert.equal(dailyFiveKey("@GOOBI"), dailyFiveKey("goobi"));
assert.notEqual(dailyFiveKey("other"), dailyFiveKey("goobi"));
assert.equal(blank.day, "2026-12-14");
assert.deepEqual(update(blank, { owner: "" }).picks, []);
const initial = update(blank, { refresh: true, isRegular: p => ["3", "8"].includes(p.id) });
assert.deepEqual(ids(initial), [3, 8, 1, 2, 4]);
assert.equal(initial.refreshedAt, now);
assert.deepEqual(ids(update(blank, { isRegular: p => +p.id >= 5 })), [5, 6, 7, 8, 9]);
assert.deepEqual(ids(update(blank, { ranked: [
  post(9, { author: "@GOOBI" }), post(3), post(4, { author: "@UsEr3" }), post(3, { author: "other" }), post(5),
] })), [3, 5]);
assert.deepEqual(ids(update(blank, { ranked: [
  post(1, { postedAt: now - 86400000 }), post(2, { postedAt: undefined }),
  post(3, { postedAt: now + 1000 }), post(4, { risk: "generic" }),
  post(5, { anchor: "fabricated" }), post(6, { score: 0.59 }),
  post(7, { text: "follow for follow", anchor: "follow" }), post(8, { replyBrief: "ask a question" }),
  post(9, { postedAt: now - 86399999 }),
] })), [9]);

// No feed, changed ranking or another tab's reload should reshuffle uncompleted slots.
const saved = JSON.parse(JSON.stringify(initial));
assert.deepEqual(readDailyFive(saved, "@GOOBI", now), initial);
assert.deepEqual(update(initial, { ranked: [] }), initial);
assert.deepEqual(update(initial, { ranked: ranked.toReversed() }), initial);
assert.deepEqual(ids(update(initial, { refresh: true, ranked: ranked.toReversed() })), [9, 8, 7, 6, 5]);
assert.deepEqual(ids(update(initial, { refresh: true, ranked: [post(9)] })), [9, 3, 8, 1, 2]);
assert.deepEqual(ids(update(initial, { ranked: [post(3, { risk: "hostile" }), post(9)] })), [8, 1, 2, 4, 9]);
const expiring = update(blank, { ranked: [post(9, { postedAt: now - 86399999 }), ...ranked] });
assert.deepEqual(ids(expiring), [9, 1, 2, 3, 4]);
assert.deepEqual(ids(update(expiring, { ranked: ranked.slice(0, 6), now: now + 1 })), [1, 2, 3, 4, 5]);
assert.deepEqual(ids(update(initial, { excludedAuthors: new Set(["@USER8"]) })), [3, 1, 2, 4, 5]);
assert.deepEqual(ids(update(initial, { ranked: [], owner: "other" })), []);
assert.deepEqual(ids(update(initial, { ranked: [], now: now + 60000 })), []);
assert.deepEqual(ids(update(blank, { confirmed: new Set(["1"]), excludedAuthors: new Set(["@USER2"]) })), [3, 4, 5, 6, 7]);

const skip = update(initial, { skip: "3", ranked: [post(99, { author: "User3" }), ...ranked] });
assert.deepEqual(ids(skip), [8, 1, 2, 4, 5]);
assert.deepEqual(skip.skipped, ["3"]);
assert.deepEqual(skip.done, []);
assert.deepEqual(update(skip, { skip: "3" }), skip);
const partial = update(skip, { confirmed: new Set(["8", "9"]), done: "2", excludedAuthors: new Set(["user8"]) });
assert.deepEqual(ids(partial), [1, 4, 5]);
assert.deepEqual(partial.done, ["8", "2"]);
assert.deepEqual(ids(update(partial, { refresh: true, ranked: [post(99, { author: "user2" }), ...ranked] })), [1, 4, 5]);
const finished = update(partial, { confirmed: new Set(["1", "4", "5"]) });
assert.equal(finished.done.length, 5);
assert.deepEqual(ids(update(finished, { refresh: true })), []);
assert.deepEqual(readDailyFive(finished, owner, now + 60000).done, []);
assert.deepEqual(initial.done, []);
assert.deepEqual(initial.skipped, []);

const malformed = readDailyFive({
  ...saved, refreshedAt: now + 1000, done: [false, {}, "1", "1"], skipped: ["1", "2", ""],
  picks: [null, post("invalid"), post(2), post(3, { anchor: {} }), post(4)],
}, owner, now);
assert.deepEqual(malformed.done, ["1"]);
assert.deepEqual(malformed.skipped, ["2"]);
assert.equal(malformed.refreshedAt, 0);
assert.deepEqual(malformed.picks, []);
const [clean] = update(blank, { ranked: [post(1, {
  avatar: "https://example.com/avatar", products: [{ secret: true }], draft: "private", text: post(1).text.repeat(100),
})] }).picks;
assert.equal(clean.text.length, 400);
assert.equal(clean.avatar, undefined);
assert(!("products" in clean) && !("draft" in clean));
console.log("✓ Daily Five selection, per-account cache, freshness, completion and replacement");
