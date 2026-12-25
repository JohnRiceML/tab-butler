/** Unit coverage for the manual typing exact-post navigation contract. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as esbuild from "esbuild";
import ts from "typescript";
import { runInNewContext } from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const built = await esbuild.build({ entryPoints: [join(here, "../src/lib/reply-typing-handoff.ts")], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(built.outputFiles[0].text).toString("base64"));

let pass = 0, fail = 0;
const ok = (condition, label) => { if (condition) pass++; else { fail++; console.error("  FAIL:", label); } };

const features = { words: 6, casing: 1, stop: 1, lead: false };
const valid = {
  postId: "1228393702244134912",
  author: "@XDevelopers",
};

ok(m.statusIdFromPath("/XDevelopers/status/1228393702244134912") === valid.postId, "extracts a standard status URL");
ok(m.statusIdFromPath("/i/status/1228393702244134912") === valid.postId, "extracts X's authorless status URL");
ok(m.statusIdFromPath("/XDevelopers") === null, "rejects non-status paths");
ok(m.statusIdFromPath("/XDevelopers/status/not-a-number") === null, "rejects malformed status IDs");

ok(m.replyPostUrl(valid) === "https://x.com/XDevelopers/status/1228393702244134912", "opens the exact canonical post");
ok(m.replyPostUrl({ ...valid, author: "not/a/handle" }) === "https://x.com/i/status/1228393702244134912", "falls back safely when the author handle is invalid");

ok(m.replyPostUrl({ ...valid, postId: "abc" }) === "https://x.com/home", "rejects a non-numeric post ID");
ok(m.replyPostUrl({ ...valid, author: "@XDevelopers" }) === "https://x.com/XDevelopers/status/1228393702244134912", "normalizes a leading @ from the author");

const guide = { text:"shorter", target:valid, ownerHandle:"me", before:features };
ok(m.sanitizeReplyTypingHandoff(guide)?.before?.words === 6, "typed handoff carries draft statistics");
ok(!m.sanitizeReplyTypingHandoff({...guide,before:{...features,extra:"edited words"}})?.before, "handoff never transfers arbitrary edit history");
// Exercise production navigation and confirmation without touching a native composer.
const copilot = readFileSync(join(here, "../src/content/x-copilot.ts"), "utf8");
const parsed = ts.createSourceFile("x.ts", copilot, ts.ScriptTarget.Latest, true);
const names = new Set(["openPendingReplyPost", "markPendingManualReplyPosted", "cancelPendingManualReply", "restoreReplyTypingSession"]);
const selected = parsed.statements.filter(node => ts.isFunctionDeclaration(node) && names.has(node.name?.text));
const actionJs = esbuild.transformSync(selected.map(node => node.getText(parsed)).join("\n"), { loader: "ts" }).code;
function fixture(sendResult = { ok: true }) {
  const pending = { text: "A draft", target: valid, ownerHandle: "me", author: "XDevelopers", status: "ready" };
  const requests = [], messages = [], records = [];
  const context = {
    draftOppId: null, draftOppAuthor: "", pendingManualReply: pending, enabled: true, paused: false, invalidated: false,
    renderPendingManualReplyCard() {}, dismissPanel() {}, repaintReplyPost() {},
    send: async message => { requests.push(message); return sendResult; },
    toast: message => messages.push(message), getSelf: () => "me", myHandle: async () => "me",
    normalizeWatchHandle: value => value.trim().replace(/^@+/, "").toLowerCase(), replyLog: { ownerHandle: "me" },
    recordReplyAndNudge: (...args) => { records.push(args); return null; },
  };
  runInNewContext(actionJs + "\nthis.api = { openPendingReplyPost, markPendingManualReplyPosted, cancelPendingManualReply, restoreReplyTypingSession };", context);
  return { context, pending, requests, messages, records, api: context.api };
}
for (const opened of [true, false]) {
  const f = fixture({ ok: opened });
  await f.api.openPendingReplyPost();
  ok(f.requests[0].type === "START_REPLY_TYPING" && f.requests[0].session.text === "A draft", "navigation transfers the reference guide");
  ok(f.pending.status === (opened ? "ready" : "open-failed"), "navigation exposes success or retry state");
  ok(f.records.length === 0, "opening a post never counts a reply");
}
{
  const f = fixture(); f.pending.before = features; f.pending.text = "My personal edited reply";
  f.api.markPendingManualReplyPosted(); f.api.markPendingManualReplyPosted();
  ok(f.records.length === 1 && f.records[0][0] === "My personal edited reply", "explicit confirmation records the edited draft once");
  ok(f.records[0][6] === features, "confirmed draft text pairs with generated features");
  ok(f.requests[0].type === "CLEAR_REPLY_TYPING_SESSION", "posted confirmation clears the guide transfer");
}
{
  const f = fixture(); f.api.cancelPendingManualReply();
  ok(f.context.pendingManualReply === undefined && !f.records.length, "cancel releases the guide without recording a reply");
}
{
  const f = fixture(); f.context.replyLog.ownerHandle = "other"; f.api.markPendingManualReplyPosted();
  ok(!f.records.length && !f.context.pendingManualReply, "settings switch during typing cannot credit another ledger");
}
{
  const f = fixture(); f.context.getSelf = () => "other"; f.api.markPendingManualReplyPosted();
  ok(!f.records.length && f.context.pendingManualReply === undefined, "changed account cannot record another account's pending reply");
}
for (const ownerHandle of ["me", "other", ""]) {
  const f = fixture({ session: { text: "Saved guide", target: valid, ownerHandle } });
  f.context.pendingManualReply = undefined;
  await f.api.restoreReplyTypingSession();
  ok(Boolean(f.context.pendingManualReply) === (ownerHandle === "me"), "restore requires the same known account");
}
{
  let finish;
  const f = fixture(); f.context.send = () => new Promise(resolve => { finish = resolve; });
  const navigation = f.api.openPendingReplyPost(); f.context.pendingManualReply = undefined;
  finish({ ok: true }); await navigation;
  ok(f.pending.status === "opening", "late navigation response does not revive a cancelled guide");
}

// Copying must happen inside the click, and a failed copy must still leave the user a draft to use.
{
  const js = esbuild.transformSync(parsed.statements.filter(n => ts.isFunctionDeclaration(n) && n.name?.text === "copyAndGo").map(n => n.getText(parsed)).join("\n"), { loader: "ts" }).code;
  const run = async (text, works, pending) => {
    const calls = [], copied = [], toasts = [];
    const context = { pendingManualReply: pending, renderPendingManualReplyCard() {}, toast: m => toasts.push(m), handoffReply: (...args) => { calls.push(args); },
      navigator: { clipboard: { writeText: async t => { copied.push(t); if (!works) throw new Error("denied"); } } } };
    runInNewContext(js + "\nthis.go = copyAndGo;", context);
    context.go(text, "src"); const sync = copied.length; await new Promise(r => setTimeout(r));
    return { calls, copied, toasts, sync };
  };
  const good = await run("A draft", true), bad = await run("A draft", false), empty = await run(" \u200b ", true), busy = await run("A draft", true, {});
  ok(good.sync === 1 && good.calls[0][1] === true && good.calls[0][2] === "src", "copy runs inside the click, then hands off");
  ok(bad.calls[0][0] === "A draft" && bad.calls[0][1] === false, "a blocked clipboard still hands the draft over and says it was not copied");
  ok(!empty.copied.length && !empty.calls.length && empty.toasts.length === 1, "an empty draft is never copied");
  ok(!busy.copied.length && !busy.calls.length && busy.toasts.length === 1, "a waiting reply is not replaced or copied over");
}

console.log(fail === 0 ? `\n✓ reply-handoff: ${pass} assertions passed` : `\n✗ reply-handoff: ${fail} failed, ${pass} passed`);
process.exit(fail === 0 ? 0 : 1);
