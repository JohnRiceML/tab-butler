/** Run the actual typing transport and its pure validation against an in-memory browser. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as esbuild from "esbuild";

async function moduleAt(path) {
  const built = await esbuild.build({ entryPoints: [new URL(path, import.meta.url).pathname], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(built.outputFiles[0].text).toString("base64"));
}
const transport = await moduleAt("../src/lib/reply-typing-handoff.ts");
const { replyPostUrl } = await moduleAt("../src/lib/reply-handoff.ts");
const { isSupportedXUrl } = await moduleAt("../src/lib/x-policy.ts");
const { sanitizeReplyTypingHandoff: clean, readReplyTypingSession: read, replyTypingSessionKey: key, REPLY_TYPING_TTL_MS: ttl } = transport;
const target = { postId: "1234567890123456789", author: "builder" };
const session = { text: "One useful detail.\nThen a question?", target, ownerHandle: "me", angle: "value", style: "community-spark", opportunity: { id: target.postId, author: target.author, text: "A specific post", score: 0.9 } };
assert.deepEqual(clean(session, target), session);
assert.equal(clean({ ...session, ownerHandle: "@Me", target: { ...target, author: "@Builder" } }, target).ownerHandle, "me");
assert.equal(clean({ ...session, ownerHandle: "" }).ownerHandle, "", "unknown owner remains explicit for the content-side identity check");
for (const bad of [
  null, { ...session, text: " " }, { ...session, text: "bad\u0000text" }, { ...session, text: "a".repeat(25_001) },
  { ...session, ownerHandle: "other/account" }, { ...session, target: { ...target, postId: "bad" } },
  { ...session, angle: "invented" }, { ...session, style: "unknown" },
  { ...session, opportunity: [] }, { ...session, opportunity: { text: "x".repeat(32_001) } },
  { ...session, opportunity: { id: "999" } }, { ...session, opportunity: { author: "other" } },
]) assert.equal(clean(bad), null);
assert.equal(clean(session, { ...target, postId: "999" }), null);
assert.equal(clean(session, { ...target, author: "other" }), null);
assert.notEqual(key(1), key(2));
const now = 100_000;
const stored = { tabId: 7, savedAt: now, session };
const url = replyPostUrl(target);
assert.deepEqual(read(stored, 7, url, now + ttl - 1), session);
for (const args of [[stored, 8, url, now], [stored, 7, url, now + ttl], [stored, 7, url, now - 1],
  [stored, 7, "https://x.com/home", now], [stored, 7, "https://x.com/builder/status/999", now],
  [stored, 7, `https://evil.test/builder/status/${target.postId}`, now]]) assert.equal(read(...args), undefined);

const source = readFileSync(new URL("../src/background/service-worker.ts", import.meta.url), "utf8");
const parsed = ts.createSourceFile("worker.ts", source, ts.ScriptTarget.Latest, true);
const names = new Set(["replyTypingOperation", "queueReplyTypingOperation", "clearReplyTypingSession", "startReplyTypingSession", "getReplyTypingSession"]);
const nodes = parsed.statements.filter(node => ts.isFunctionDeclaration(node) && names.has(node.name?.text));
assert.equal(nodes.length, names.size);
const js = esbuild.transformSync(nodes.map(node => node.getText(parsed)).join("\n"), { loader: "ts" }).code;
function fixture() {
  const data = {}, updates = [];
  const sender = { tab: { id: 7, url: "https://x.com/home" } };
  const context = {
    ...transport, isSupportedXUrl, replyPostUrl, CONFIG: { X_MY_HANDLE_KEY: "owner" },
    replyTypingOperations: new Map(), supportedXSender: sender => Number.isInteger(sender.tab?.id),
    xBrokerProfile: async () => ({ owner: "me" }),
    chrome: {
      storage: { session: {
        async set(values) { Object.assign(data, values); },
        async get(name) { return { [name]: data[name] }; },
        async remove(name) { delete data[name]; },
      } },
      tabs: { async update(id, opts) { assert(data[key(id)], "session exists before navigation"); updates.push({ id, opts }); } },
    },
  };
  runInNewContext(js + "\nthis.api={startReplyTypingSession,getReplyTypingSession,clearReplyTypingSession};", context);
  return { ...context.api, context, data, updates, sender };
}
{
  const f = fixture();
  assert.equal((await f.startReplyTypingSession({ type: "START_REPLY_TYPING", ...target, session }, f.sender)).ok, true);
  assert.equal(f.updates.length, 1);
  assert.equal(f.updates[0].id, 7, "navigation updates the sender's existing tab");
  assert.equal(f.updates[0].opts.url, url);
  assert.equal((await f.getReplyTypingSession(f.sender)).session, undefined, "route mismatch never returns the reference");
  assert(f.data[key(7)], "temporary route mismatch does not consume the session");
  f.sender.tab.url = url;
  for (let i = 0; i < 2; i++) assert.equal((await f.getReplyTypingSession(f.sender)).session.text, session.text, "repeat peeks remain available");
  assert.equal((await f.getReplyTypingSession({ tab: { id: 8, url } })).session, undefined, "another tab cannot read this session");
  f.context.xBrokerProfile = async () => ({ owner: "different" });
  assert.equal((await f.getReplyTypingSession(f.sender)).session, undefined);
  assert.equal(f.data[key(7)], undefined, "account mismatch removes the old reference");
}
{
  const f = fixture(); f.context.chrome.tabs.update = async () => { throw new Error("navigation failed"); };
  assert.equal((await f.startReplyTypingSession({ type: "START_REPLY_TYPING", ...target, session }, f.sender)).ok, false);
  assert.equal(f.data[key(7)], undefined, "failed navigation cleans up the saved handoff");
}
{
  const f = fixture(); f.context.xBrokerProfile = async () => { throw new Error("x-disabled"); };
  await assert.rejects(f.startReplyTypingSession({ type: "START_REPLY_TYPING", ...target, session }, f.sender), /x-disabled/);
  assert.equal(f.updates.length, 0);
  assert.equal(Object.keys(f.data).length, 0, "disabled broker cannot save or navigate");
}
{
  const f = fixture(); f.context.xBrokerProfile = async () => ({ owner: "different" });
  assert.equal((await f.startReplyTypingSession({ type: "START_REPLY_TYPING", ...target, session }, f.sender)).error, "typing-account-changed");
  assert.equal(f.updates.length, 0);
}
function deferred() {
  let resolve;
  return { promise: new Promise(done => { resolve = done; }), resolve: value => resolve(value) };
}
const message = { type: "START_REPLY_TYPING", ...target, session };
{
  const f = fixture(), profile = deferred();
  f.context.xBrokerProfile = () => profile.promise;
  const starting = f.startReplyTypingSession(message, f.sender);
  await f.clearReplyTypingSession(7);
  profile.resolve({ owner: "me" });
  assert.equal((await starting).error, "typing-cancelled");
  assert.equal(f.updates.length, 0);
  assert.equal(f.data[key(7)], undefined, "CLEAR during profile lookup prevents any later saved reference");
}
{
  const f = fixture(), entered = deferred(), release = deferred();
  f.context.chrome.storage.session.set = async values => { entered.resolve(); await release.promise; Object.assign(f.data, values); };
  const starting = f.startReplyTypingSession(message, f.sender);
  await entered.promise;
  const clearing = f.clearReplyTypingSession(7);
  f.sender.tab.url = url;
  const peeking = f.getReplyTypingSession(f.sender);
  release.resolve();
  assert.equal((await starting).error, "typing-cancelled");
  await clearing;
  assert.equal((await peeking).session, undefined, "GET cannot expose a cancelled in-flight write");
  assert.equal(f.updates.length, 0);
  assert.equal(f.data[key(7)], undefined, "CLEAR waits for and removes a write already in flight");
}
{
  const f = fixture(), entered = deferred(), release = deferred();
  let writes = 0;
  f.context.chrome.storage.session.set = async values => {
    if (++writes === 1) { entered.resolve(); await release.promise; }
    Object.assign(f.data, values);
  };
  const old = f.startReplyTypingSession(message, f.sender);
  await entered.promise;
  const clearing = f.clearReplyTypingSession(7);
  const newer = f.startReplyTypingSession({ ...message, session: { ...session, text: "The newer guide" } }, f.sender);
  release.resolve();
  assert.equal((await old).error, "typing-cancelled");
  await clearing;
  assert.equal((await newer).ok, true);
  assert.equal(f.data[key(7)].session.text, "The newer guide", "old cancellation cleanup finishes before the newer session is written");
  assert.equal(f.updates.length, 1, "only the newer START navigates");
}
{
  const f = fixture(), profile = deferred();
  let reads = 0;
  f.context.xBrokerProfile = () => ++reads === 1 ? profile.promise : Promise.resolve({ owner: "me" });
  const old = f.startReplyTypingSession(message, f.sender);
  await f.clearReplyTypingSession(7);
  assert.equal((await f.startReplyTypingSession({ ...message, session: { ...session, text: "Already saved new guide" } }, f.sender)).ok, true);
  profile.resolve({ owner: "me" });
  assert.equal((await old).error, "typing-cancelled");
  assert.equal(f.data[key(7)].session.text, "Already saved new guide", "late profile completion cannot delete a newer saved guide");
  assert.equal(f.updates.length, 1);
}
{
  const f = fixture();
  await f.startReplyTypingSession(message, f.sender);
  f.sender.tab.url = url;
  const entered = deferred(), release = deferred();
  f.context.chrome.storage.session.get = async name => { const saved = f.data[name]; entered.resolve(); await release.promise; return { [name]: saved }; };
  const peeking = f.getReplyTypingSession(f.sender);
  await entered.promise;
  const clearing = f.clearReplyTypingSession(7);
  release.resolve();
  assert.equal((await peeking).session, undefined, "CLEAR invalidates an already-running GET before it returns text");
  await clearing;
}
console.log("✓ reply typing handoff: validation, expiry, identity isolation, same-tab navigation, cancellation races and ordered cleanup passed");
