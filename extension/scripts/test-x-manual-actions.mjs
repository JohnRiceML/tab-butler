/** Guard the public build's handoff boundary and exercise the running dock's side-panel entry. */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import ts from "typescript";

const folder = new URL("../src/content/", import.meta.url);
const read = name => readFileSync(new URL(name, folder), "utf8");
for (const name of readdirSync(folder).filter(name => /^(?:x-|daily-five-).*\.ts$/.test(name))) {
  const code = read(name);
  assert.doesNotMatch(code, /\.click\s*\(|dispatchEvent\s*\(|execCommand\s*\(|\.requestSubmit\s*\(|intent\/tweet|followAuthor\s*\(/, name);
}
const source = read("x-copilot.ts");
assert.match(source, /profile\.href = .https:\/\/x\.com\/\$\{encodeURIComponent\(o\.author\)\}/);
assert.match(source, /openBtn\.href = "https:\/\/x\.com\/compose\/post";/);
assert.match(source, /navigator\.clipboard\.writeText\(idea\.text\)/);
const parsed = ts.createSourceFile("x-copilot.ts", source, ts.ScriptTarget.Latest, true);
const included = new Set(["boot", "watchSetupGate", "openDailyFive", "renderThreadsPanel"]);
const selected = parsed.statements.filter(node => ts.isFunctionDeclaration(node) && included.has(node.name?.text));
assert.equal(selected.length, included.size);
let listener;
function visit(node) {
  if (ts.isCallExpression(node) && node.expression.getText(parsed) === "chrome.runtime.onMessage.addListener")
    listener = node.arguments[0].getText(parsed);
  ts.forEachChild(node, visit);
}
visit(parsed);
assert.ok(listener);
const code = transformSync(selected.map(node => node.getText(parsed)).join("\n") +
  "\nmodule.exports = { boot, renderThreadsPanel, launch: " + listener + " };", { loader: "ts", format: "cjs" }).code;

const runtime = { id: "goobi", getURL: path => "chrome-extension://goobi/" + path };
for (const gate of [{}, { consent: "v1" }, { key: "x" }, { consent: "v1", on: false, key: "x" }, { consent: "v1", key: "  " }]) {
  let listening = false;
  // No DOM or network stubs. A pre-consent read, setup pill or scan would throw.
  const ctx = { module: {}, CONFIG: { X_DATA_CONSENT_KEY: "consent", ANTHROPIC_KEY_KEY: "key", X_COPILOT_KEY: "on" },
    chrome: { runtime, storage: { local: { get: async () => gate }, onChanged: { addListener() { listening = true; } } } } };
  runInNewContext(code, ctx);
  await ctx.module.exports.boot();
  assert.equal(listening, true);
}

let opens = 0, lookups = 0;
const ctx = {
  module: {}, chrome: { runtime }, location: { pathname: "/home" }, enabled: true, invalidated: false,
  paused: false, pendingManualReply: null, panelHost: null, dockInputFocused: () => false,
  dockOpen: false, dockView: "comments", kebabOpen: true, dockPlayOpen: false, goobiWelcomeBack: false,
  dailyFive: { reopen() { opens++; } }, touchGoobi() {}, ensureTargetOwner() {}, maybeRunDailyLearn() {},
  refreshOwnStats: async () => { lookups++; }, renderDock() {},
};
runInNewContext(code, ctx);
const popup = { id: "goobi", url: runtime.getURL("popup.html?onboarding=1") };
function launch(sender = popup) {
  let response;
  ctx.module.exports.launch({ type: "OPEN_DAILY_FIVE" }, sender, value => { response = value; });
  return response.ok;
}
assert.equal(launch({ ...popup, url: "https://x.com/home" }), false);
assert.equal(launch({ ...popup, id: "foreign" }), false);
ctx.pendingManualReply = {};
assert.equal(launch(), false);
ctx.pendingManualReply = null;
ctx.location.pathname = "/messages";
assert.equal(launch(), false);
ctx.location.pathname = "/home";
assert.equal(launch(), true);
assert.equal(ctx.dockView, "daily");
assert.equal(ctx.kebabOpen, false);
assert.equal(launch(), true);
assert.equal(opens, 2);
assert.equal(lookups, 1, "re-selecting an open Daily Five avoids duplicate history reads");

const nodes = [];
const make = tag => {
  const node = { tag, style: {}, append() {}, setAttribute() {} };
  nodes.push(node);
  return node;
};
Object.assign(ctx, { document: { createElement: make }, avatarChip: () => make("img"),
  findPost: () => null, threadsDone: new Set(), persistThreadsDone() {}, toast() {} });
const row = { postId: "123", handle: "writer", text: "A partial snippet", kind: "reply" };
ctx.module.exports.renderThreadsPanel(make("div"), { rows: [row], total: 1, firstCount: 1 });
assert.deepEqual(nodes.filter(n => n.tag === "a").map(n => n.href), ["https://x.com/writer", "https://x.com/writer/status/123"]);
assert.ok(nodes.filter(n => n.tag === "a").every(n => n.rel === "noopener noreferrer" && n.target === "_blank"));
assert.equal(nodes.some(n => n.textContent === "Draft reply"), false, "a history snippet does not promise an in-place draft");
nodes.find(n => n.textContent === "Done").onclick();
assert.ok(ctx.threadsDone.has("123"));
console.log("✓ X manual actions: pre-consent inactivity, side-panel launch, profile links, thread completion and no site clicks");
