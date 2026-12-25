/** Behaviour of the live LinkedIn scan loop: an unchanged feed must not redraw the dock (visible as
 *  flicker), and a post the user skipped must not return when LinkedIn reuses its feed node. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import esbuild from "esbuild";

const ext = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(ext, "src/content/linkedin-copilot.ts"), "utf8");
const harness = `
let renders = 0; renderDock = () => { renders++; }; syncOpportunityRails = () => {}; removeRail = () => {}; clearRails = () => {};
let nodes = []; postRoots = () => nodes; extractPost = (node) => ({ ...node.post, node });
export const t = { scan, skipOpportunity, seen, opportunities, renders: () => renders, queued: () => queue.map((post) => post.id),
  setNodes(value) { nodes = value; }, setScoreCalls(value) { scoreCalls = value; },
  start() { dockHost = { isConnected: true, remove() {} }; active = enabled = consented = hasKey = focusReady = brokerCompatible = true; } };`;
const code = esbuild.buildSync({
  stdin: { contents: source + harness, resolveDir: join(ext, "src/content"), loader: "ts" },
  bundle: true, write: false, format: "cjs", platform: "browser", logLevel: "silent",
}).outputFiles[0].text;

function fixture() {
  const timers = new Map(); let nextId = 1; const sent = [];
  const module = { exports: {} };
  runInNewContext(code, {
    module, exports: module.exports, URL, console, matchMedia: () => ({}),
    location: { href: "https://www.linkedin.com/feed/", get pathname() { return new URL(this.href).pathname; } },
    window: { top: null, setTimeout(run, ms) { timers.set(nextId, { run, ms }); return nextId++; }, clearTimeout(id) { timers.delete(id); } },
    chrome: { runtime: { id: "goobi", sendMessage(message) { sent.push(message); } }, storage: { local: {} } },
  });
  const t = module.exports.t; t.start();
  const settle = async () => {
    for (const [id, timer] of [...timers]) if (timer.ms <= 1000) { timers.delete(id); timer.run(); }
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { t, settle, sent };
}
const post = (id) => ({ id, author: "Author", authorKind: "person", text: `post ${id}` });

for (const [label, calls] of [["normally", 0], ["at the page's scan limit", 32]]) {
  const { t, settle } = fixture();
  t.setNodes([{ isConnected: true, post: post("a") }]); t.setScoreCalls(calls);
  t.scan(); await settle(); await settle();
  const before = t.renders();
  for (let i = 0; i < 5; i++) { t.scan(); await settle(); }
  assert.equal(t.renders() - before, 0, `an unchanged feed does not redraw the dock ${label}`);
}
{
  const { t } = fixture();
  const node = { isConnected: true, post: post("a") };
  t.setNodes([node]);
  t.seen.set("a", {}); t.opportunities.set("a", { ...post("a"), decision: "comment" });
  t.skipOpportunity("a");
  t.scan(); node.post = post("b"); t.scan(); node.post = post("a"); t.scan();
  assert(!t.queued().includes("a"), "a skipped post is not scored again after LinkedIn reuses its node");
  assert(!t.opportunities.has("a"), "a skipped post does not return to the list");
}
console.log("✓ LinkedIn stability: unchanged feeds do not redraw and skipped posts stay skipped");
process.exit(0);
