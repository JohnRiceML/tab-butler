import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/daily-five-source.ts", import.meta.url))],
  bundle: true, write: false, format: "esm",
});
const { collectDailyFive } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const now = Date.UTC(2026, 11, 14);
const day = 86_400_000;
const regular = { weight: 4, lastAt: now, originalPosts: 4, originalDays: 3, originalWeight: 2, lastOriginalAt: now - day };
const options = { owner: "@John", supporters: { alice: regular }, now, current: () => true };
const profile = (handle = "alice", id = "101") => ({ ok: true, data: {
  result: { data: { user_result: { result: { rest_id: id, core: { screen_name: handle }, relationship_counts: { followers: 250 } } } } },
} });
const timeline = (...entries) => ({ ok: true, data: { result: { instructions: [{ entries }] } }, cachedAt: now - 500 });
function post(id, { handle = "Alice", uid = "101", at = now - 1_000, text = "I shipped a calendar sync", ...extra } = {}) {
  return { content: { content: { tweet_results: { result: {
    rest_id: id, core: { user_results: { result: { rest_id: uid, core: { screen_name: handle } } } },
    details: { created_at_ms: at, full_text: text, ...extra },
  } } } } };
}

const calls = [];
const ad = post("100");
ad.content.content.promotedMetadata = {};
const module = { content: { items: [{ item: { promoted_metadata: {}, content: post("101").content.content } }] } };
const result = await collectDailyFive({
  ...options, exclude: new Set(["8"]), excludedAuthors: new Set(["@Eve"]), lastReplies: { "@BoB": now - 3000, alice: now - day },
  supporters: {
    "@John": regular, "@Alice": regular, alice: regular, bob: regular, eve: regular, "no spaces": regular,
    first: { ...regular, originalPosts: 1, originalDays: 1 }, burst: { ...regular, originalDays: 1 },
    stale: { ...regular, lastOriginalAt: now - 15 * day }, future: { ...regular, lastOriginalAt: now + 1 },
    mention: { weight: 20, lastAt: now, replyDays: 18 },
  },
  async fetchPage(path, query) {
    calls.push([path, query]);
    if (path === "user") return profile();
    return timeline(
      ad, module, { ...post("102"), entryId: "promoted-tweet-102" },
      post("1", { at: now - day }), post("2", { at: now + 10 }), post("3", { at: null }),
      post("4", { uid: "102" }), post("5", { handle: "john" }), post("6", { conversation_id_str: "24" }),
      post("7", { text: "RT @bob what a week" }), post("8"), post("9", { text: "drop your startup" }),
      post("10", { text: "my new keyboard #ad" }), post("11", { text: "Wow!" }), post("bad-id"),
      post("12", { at: now - 9000 }), post("13", { at: now - 6000 }), post("14", { at: now - 4000 }), post("14"),
    );
  },
});
assert.deepEqual(calls, [["user", { username: "alice" }], ["user-tweets", { user: "101", count: "40" }]]);
assert.equal(result.selected, 1);
assert.equal(result.checked, 1);
assert.deepEqual(result.posts.map(t => t.id), ["14", "13"]);
assert.equal(result.posts[0].observedAt, now - 500);
assert.equal(result.posts[0].followers, 250);

const supporters = Object.fromEntries(Array.from({ length: 15 }, (_, i) => ["dev" + i, { ...regular, originalWeight: i + 1 }]));
const all = await collectDailyFive({ ...options, supporters,
  async fetchPage(path, { username, user }) {
    if (path === "user") return profile(username, username.slice(3));
    return timeline(...["1", "2", "3"].map(suffix => post(user + suffix, { handle: "dev" + user, uid: user })));
  },
});
assert.equal(all.requests, 24);
assert.equal(all.checked, 12);
assert.equal(all.posts.length, 18);
assert.deepEqual(all.posts.slice(0, 12).map(t => t.author), Array.from({ length: 12 }, (_, i) => "dev" + (14 - i)));

for (const failure of [{ error: "budget-conserve" }, { error: "endpoint-disabled", status: 403 },
  { status: 401 }, { status: 429 }, { status: 503 }, null]) {
  const blocked = await collectDailyFive({ ...options, supporters, fetchPage: async () => failure });
  assert.equal(blocked.requests, 1);
  assert.equal(blocked.status, failure?.status);
  assert.ok(blocked.error);
}
const partial = await collectDailyFive({ ...options, supporters: { alice: regular, bob: regular },
  async fetchPage(path, q) {
    if (q.username === "bob") throw Error("network down");
    return path === "user" ? profile() : timeline(post("15"));
  },
});
assert.equal(partial.error, "provider-unavailable");
assert.deepEqual(partial.posts.map(t => t.id), ["15"]);

for (const owner of ["", "bad owner"]) {
  const skipped = await collectDailyFive({ ...options, owner, fetchPage: assert.fail });
  assert.equal(skipped.requests, 0);
}
for (const response of [profile("john"), profile("alice", "bad-id"), { status: 404 }]) {
  const skipped = await collectDailyFive({ ...options, fetchPage: async () => response });
  assert.equal(skipped.requests, 1);
  assert.equal(skipped.posts.length, 0);
}
for (const stopAt of [0, 1, 2, 3]) {
  let lookups = 0;
  const cancelled = await collectDailyFive({ ...options, supporters: { alice: regular, bob: regular },
    current: () => lookups < stopAt, async fetchPage(path) {
      lookups++;
      return path === "user" ? profile() : timeline(post("16"));
    },
  });
  assert.equal(lookups, stopAt);
  assert.deepEqual(cancelled.posts, []);
}
console.log("✓ Daily Five verifies repeat commenters, filters originals, bounds lookups and stops on account/budget changes");
