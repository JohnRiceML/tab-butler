import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/content/daily-five-controller.ts", import.meta.url))],
  bundle: true, write: false, format: "esm",
});
const { createDailyFive } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const now = Date.now();
const feed = Array.from({ length: 8 }, (_, i) => ({
  id: String(i + 1), author: "builder" + i, score: 0.94 - i * .02,
  reason: "Focus match", text: "Real costs of adding a managed queue", anchor: "managed queue",
  risk: "none", replyBrief: "Explain cost at low traffic", replyMove: "add_detail", postedAt: now - 1000,
}));
const store = {};
const drafted = [], confirmed = new Set(), reads = [], saves = [], calls = [];
let owner = "me", enabled = true, pace = false;
const inputs = {
  owner: () => owner, allowed: () => enabled, available: () => true, paceLimited: () => pace,
  lastReplies: () => ({ builder0: now - 5000 }), confirmed: () => confirmed,
  supporters: () => ({ builder6: { originalPosts: 4, originalDays: 3, originalWeight: 2, lastOriginalAt: now - 5000 } }),
  feed: () => feed, rank: p => p.score, draft: p => drafted.push(p.id), redraw() {},
  fetchPage: async path => { calls.push(path); return { ok: false, status: 404 }; },
  score: async () => { throw new Error("no timeline posts"); },
  read: async key => { reads.push(key); return store[key]; },
  save: patch => { saves.push(patch); Object.assign(store, structuredClone(patch)); },
};
const settle = () => new Promise(resolve => setImmediate(resolve));
const daily = createDailyFive(inputs);
const ids = controller => controller.view().picks.map(p => p.id);
for (let i = 0; i < 20; i++) assert.equal(daily.view().loading, true);
await settle();
assert.equal(reads.length, 1);
assert.equal(calls.length, 1);
assert.deepEqual(ids(daily), ["7","2","3","4","5"]);
assert.equal(daily.view().picks[0].reason, "Commented on 4 of your posts");
assert.equal(saves.length, 1);
daily.view().onDraft("7");
assert.deepEqual(drafted, ["7"]);
assert.equal(daily.view().done, 0);
const otherTab = createDailyFive(inputs);
otherTab.view();
await settle();
assert.deepEqual(ids(otherTab), ids(daily));
assert.equal(calls.length, 1, "reopening a complete list skips lookups");
feed[6].views = 42;
otherTab.view();
assert.equal(saves.length, 1, "fresh view counts must not cause cross-tab writes");
daily.view().onSkip("7");
assert.deepEqual(ids(daily), ["2","3","4","5","6"]);
daily.view().onDone("3");
assert.equal(daily.view().done, 1);
assert.equal(confirmed.size, 0);
confirmed.add("4");
assert.equal(daily.view().done, 2);
otherTab.sync({ "xDailyFive:me": { newValue: store["xDailyFive:me"] } });
assert.deepEqual(ids(otherTab), ["2","5","6"]);
assert.equal(otherTab.view().done, 2);
const old = daily.view();
owner = "";
old.onDraft("2");
assert.deepEqual(drafted, ["7"]);
assert.deepEqual(ids(daily), []);
owner = "other";
pace = true;
daily.view();
await settle();
assert.equal(calls.length, 1);
assert.equal(daily.view().done, 0);
assert.equal(reads.at(-1), "xDailyFive:other");
pace = false;
const pending = createDailyFive(inputs);
pending.view();
enabled = false;
const count = saves.length;
await settle();
assert.equal(saves.length, count, "disable cancels pending read");
assert.equal(calls.length, 1);
assert.deepEqual(ids(pending), []);
console.log("✓ Daily Five controller: automatic selection, cooldown, reload, draft, skip, confirmation, tab sync, owner and pause");

// Production feed-only path. No timing, Chrome storage, keys or live API calls.
let status = "waiting", rescans = 0;
const newcomers = [], local = {}, requests = [];
const coldInputs = {
  ...inputs,
  owner: () => "newcomer", allowed: () => true, available: () => false,
  supporters: () => ({}), lastReplies: () => ({}), confirmed: () => new Set(),
  feed: () => newcomers, feedStatus: () => status,
  rescan() { rescans++; status = "scanning"; },
  read: async key => local[key], save: patch => Object.assign(local, structuredClone(patch)),
  fetchPage: async (...args) => { requests.push(args); return { status: 401 }; },
};
const cold = createDailyFive(coldInputs);
cold.view();
await settle();
assert.equal(cold.view().scanPage, true);
assert.match(cold.view().message, /X Home/);
assert.match(cold.view().sourceHint, /Feed only/);
assert.deepEqual(local, {}, "an empty feed must not block a later history import");
cold.view().onRefresh();
assert.equal(cold.view().loading, true);
assert.equal(cold.view().refreshDisabled, true);
cold.view().onRefresh();
assert.equal(rescans, 1);
status = "failed";
assert.match(cold.view().message, /analysis provider/);
status = "ready";
newcomers.push(...feed.slice(0, 6));
assert.deepEqual(ids(cold), ["1", "2", "3", "4", "5"]);
cold.view().onSelect("3");
cold.view().onSkip("3");
assert.deepEqual(ids(cold), ["1", "2", "4", "5", "6"]);
assert.equal(cold.view().selectedId, "4", "selection advances to the next available post");
const undoSkip = cold.view().undo;
undoSkip.restore();
assert.equal(cold.view().selectedId, "3");
assert.deepEqual(ids(cold), ["1", "2", "3", "4", "5"]);
cold.view().onDone("3");
undoSkip.restore(); // retired undo callbacks must never reverse subsequent actions
assert.equal(cold.view().done, 1);
cold.view().undo.restore();
assert.equal(cold.view().done, 0);
assert.deepEqual(ids(cold), ["1", "2", "3", "4", "5"]);
for (const id of ids(cold)) cold.view().onDone(id);
assert.equal(cold.view().done, 5);
cold.view().undo.restore();
assert.equal(cold.view().done, 4);
assert.deepEqual(ids(cold), ["5"]);
assert.equal(requests.length, 0);

// A connected account without any verified repeat commenters can still use its feed.
const noHistory = createDailyFive({ ...coldInputs, owner: () => "nohistory", available: () => true, feed: () => [] });
noHistory.view();
await settle();
assert.equal(noHistory.view().scanPage, true);
assert.match(noHistory.view().sourceHint, /repeat commenters/);
assert.equal(requests.length, 0);

// A slow or blocked timeline must communicate progress, use feed fallback and
// never leak provider text. Skip when there is no replacement stays local.
let finish;
const slow = createDailyFive({
  ...coldInputs, owner: () => "slow", available: () => true, supporters: inputs.supporters, feed: () => [feed[0]],
  fetchPage: async (...args) => { requests.push(args); return new Promise(resolve => { finish = resolve; }); },
});
slow.view();
await settle();
assert.equal(slow.view().loading, true);
assert.match(slow.view().message, /0 of 1/);
assert.equal(requests.length, 1);
finish({ status: 401, error: "private detail" });
await settle();
assert.match(slow.view().message, /RapidAPI/);
assert.doesNotMatch(slow.view().message, /private detail/);
assert.deepEqual(ids(slow), ["1"]);
slow.view().onSkip("1");
await settle();
assert.deepEqual(ids(slow), []);
assert.equal(requests.length, 1);
slow.view().undo.restore();
assert.deepEqual(ids(slow), ["1"]);
assert.equal(requests.length, 1);
console.log("✓ Daily Five first use, rescan progress, unpaid skip and undo, provider failures and late account history");
