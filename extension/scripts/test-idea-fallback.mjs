/** Post ideas must survive a rejected RapidAPI key by using niche posts already collected. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as esbuild from "esbuild";
import ts from "typescript";

const source = readFileSync(new URL("../src/content/x-copilot.ts", import.meta.url), "utf8");
const ast = ts.createSourceFile("x.ts", source, ts.ScriptTarget.Latest, true);
const wanted = new Set(["collectedIdeaPosts", "nicheSearchProblem", "generateIdeas"]);
const js = esbuild.transformSync(ast.statements.filter(n => ts.isFunctionDeclaration(n) && wanted.has(n.name?.text)).map(n => n.getText(ast)).join("\n"), { loader: "ts" }).code;

async function run(search, opps) {
  const sent = [];
  const context = {
    ideasLoading: false, ideasError: undefined, ideasNote: undefined, xNiche: "AI, founders", goobiDrafting: false, ideaQueue: [], myFollowers: 0,
    opps: new Map(opps.map(o => [o.id, o])), getSelf: () => "Me", normalizeWatchHandle: v => (v || "").replace(/^@/, "").toLowerCase(), knownFollowers: o => o.followers,
    toast() {}, renderDock() {}, refreshGoobi() {}, persistIdeas() {}, getOwnPosts: async () => [], verifyApiAlive: async () => true,
    nicheSearchQuery: q => q, nicheTopics: q => [q], parseTimelineTweets: d => d ?? [], setRateTable() {}, calibrateRates() {}, pickBest: (posts, max) => posts.slice(0, max),
    measuredIdeaShapeLine: () => null, measuredShapeLine: () => null, friendlyErr: e => e, isBreakout: () => true, newIdeaId: () => "id", classifyShape: () => "story",
    bandFor: () => ({ band: "Solid", sort: 1, basis: "" }), ideaTokens: t => new Set(t.split(" ")), jaccard: () => 0, copyLeak: () => 0, COPY_LEAK: 1, TOO_SIMILAR: 1,
    send: async m => { sent.push(m); return m.type === "TWTTR_GET" ? search : { ideas: [{ text: "New idea", source: "alice" }] }; },
  };
  runInNewContext(js + "\nthis.go = generateIdeas;", context);
  await context.go();
  return { context, posts: sent.find(m => m.type === "POST_IDEAS")?.posts };
}

const feed = [
  { id: "1", author: "alice", text: "A niche post", likes: 90 },
  { id: "2", author: "Me", text: "My own post" },
  { id: "3", author: "bob", text: "A reply to me", isReplyToOwnPost: true },
];
for (const [search, reason] of [
  [{ ok: false, status: 401 }, /rejected your saved key/], [{ ok: false, status: 403 }, /twitter241 subscription/],
  [{ error: "no-twttr-config" }, /No RapidAPI key/], [{ error: "budget-day" }, /budget/], [undefined, /didn't respond/],
]) {
  const saved = await run(search, feed);
  assert.deepEqual(Array.from(saved.posts, p => p.author), ["alice"], "only other people's niche posts are examples");
  assert.equal(saved.context.ideasError, undefined);
  assert.match(saved.context.ideasNote, reason); assert.match(saved.context.ideasNote, /1 post from your reply list/);
  assert.equal(saved.context.ideaQueue.length, 1);

  const none = await run(search, []);
  assert.equal(none.posts, undefined, "nothing is sent to Claude without examples");
  assert.match(none.context.ideasError, reason); assert.match(none.context.ideasError, /Scroll your X feed/);
  assert.equal(none.context.ideasLoading, false);
}
const healthy = await run({ ok: true, data: Array.from({ length: 16 }, (_, i) => ({ id: "s" + i, author: "carol", text: "Found by search" })) }, feed);
assert.equal(healthy.posts.length, 10); assert.equal(healthy.posts[0].author, "carol"); assert.equal(healthy.context.ideasNote, undefined);
console.log("✓ idea-fallback: rejected, missing and exhausted provider access fall back to collected posts");
