import assert from "node:assert/strict";
import { build } from "esbuild";

const result = await build({
  entryPoints: [new URL("../src/content/daily-five-view.ts", import.meta.url).pathname],
  bundle: true, format: "esm", write: false,
});
const { buildDailyFive } = await import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].text).toString("base64"));

// Only the DOM operations used by this stateless view. No browser or account needed.
class Node {
  children = [];
  dataset = {};
  attrs = {};
  append(...nodes) { this.children.push(...nodes); }
  setAttribute(name, value) { this.attrs[name] = value; }
  set innerHTML(_) { throw Error("Never render raw X content as HTML"); }
  find(cls) {
    return [...(this.className.split(" ").includes(cls) ? [this] : []), ...this.children.flatMap(n => n.find(cls))];
  }
}
globalThis.document = { createElement: () => new Node() };
const events = [];
const picks = Array.from({ length: 7 }, (_, i) => ({
  id: String(i + 1), author: "user" + i, name: "Name " + i, text: "<img onerror=bad()>",
  postedAt: Date.now() - 60_000, reason: "Commented on two posts",
}));
const view = (opts = {}) => buildDailyFive({
  picks, done: 0, loading: false, onSelect: id => events.push(["select", id]),
  onDraft: id => events.push(["draft", id]), onSkip: id => events.push(["skip", id]),
  onDone: id => events.push(["done", id]), onRefresh: () => events.push(["refresh"]), ...opts,
});
const root = view();
assert.deepEqual(root.find("five-rank").map(n => n.textContent), ["1", "2", "3", "4", "5"]);
assert.deepEqual(root.find("five-detail").map(n => n.hidden), [false, true, true, true, true]);
assert.equal(root.find("five-excerpt")[0].textContent, picks[0].text);
assert.equal(root.find("five-post")[0].href, "https://x.com/user0/status/1");
assert.equal(root.find("five-post")[0].rel, "noopener noreferrer");
assert.equal(root.find("five-reason")[0].textContent, picks[0].reason);
assert.match(root.find("five-hint")[0].textContent, /without posting/);
root.find("five-summary")[4].onclick();
assert.deepEqual(root.find("five-detail").map(n => n.hidden), [true, true, true, true, false]);
assert.equal(root.find("five-summary")[4].attrs["aria-expanded"], "true");
for (const btn of root.find("five-actions")[4].children) btn.onclick();
root.find("five-bar")[0].find("five-btn")[0].onclick();
assert.deepEqual(events, [["select", "5"], ["draft", "5"], ["skip", "5"], ["done", "5"], ["refresh"]]);

const partial = view({ done: 2, selectedId: "3", loading: true });
assert.equal(partial.find("five-filled").length, 2);
assert.equal(partial.find("five-card").length, 3);
assert.equal(partial.find("five-detail")[2].hidden, false);
assert.equal(partial.find("five-btn")[0].disabled, true);
const filtered = view({ selectedId: "removed", picks: [
  { ...picks[0], avatar: "https://pbs.twimg.com/profile_images/1" },
  { ...picks[1], author: "@USER0" }, { ...picks[2], id: "1" },
  { ...picks[3], author: "../unsafe" }, { ...picks[4], id: "5?unsafe" },
  { ...picks[5], avatar: "https://pbs.twimg.com.example.com/profile_images/2" },
] });
assert.equal(filtered.find("five-detail")[0].hidden, false);
assert.equal(filtered.find("five-photo").length, 1);
assert.deepEqual(filtered.find("five-handle").map(n => n.textContent), ["@user0", "@user5"]);
assert.match(filtered.find("five-status")[0].textContent, /Refresh/);
assert.match(view({ picks: [], loading: true }).find("five-empty")[0].children[0].textContent, /Finding/);
assert.equal(view({ picks: [], message: "Try again" }).find("five-empty")[0].children[1].textContent, "Try again");
const complete = view({ done: 5 });
assert.equal(complete.find("five-card").length, 0);
assert.equal(complete.find("five-filled").length, 5);
assert.equal(complete.find("five-btn").length, 0);
console.log("✓ Daily Five view, selection, secure links, actions and progress");
const cold = view({ picks: [], heading: "Waiting for posts", message: "Open your feed.", scanPage: true, sourceHint: "Feed only" });
assert.equal(cold.find("five-empty")[0].children[0].textContent, "Waiting for posts");
assert.equal(cold.find("five-source")[0].textContent, "Feed only");
assert.equal(cold.find("five-btn")[0].textContent, "Scan page");
assert.match(cold.find("five-btn")[0].title, /charges/);
assert.equal(view({ refreshDisabled: true }).find("five-btn")[0].disabled, true);
let undone = false;
const last = view({ done: 5, undo: { id: "5", author: "user4", action: "done", restore: () => { undone = true; } } });
assert.equal(last.find("five-undo")[0].dataset.focusKey, "five-done-5");
last.find("five-undo")[0].onclick();
assert(undone);
console.log("✓ Daily Five dynamic controls and undo after finishing the last slot");
