/** UI contract for a free install, configured panel, and launch handoff. No network or real user state. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { build, transformSync } from "esbuild";
import ts from "typescript";

const bundle = await build({
  stdin: { contents: 'export { MOCK } from "./src/popup/popup-data"; export { renderXTab } from "./src/popup/popup-x"; export { renderFree } from "./src/popup/free";',
    resolveDir: new URL("..", import.meta.url).pathname, loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node",
});
globalThis.document = { getElementById: () => null };
const { MOCK, renderXTab, renderFree } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
delete globalThis.document;
const fresh = renderFree(false);
assert.match(fresh, /Daily Five/);
assert.match(fresh, /data-free="setup"/);
assert.doesNotMatch(fresh, /type="password"/);
assert.match(renderFree(true), /Settings/);
const ready = { ...MOCK, hasKey: true, xConsent: true, xEnabled: true, xNiche: "Founders", xMyHandle: "" };
const cold = renderXTab(ready);
assert.match(cold, /Save your handle/);
assert.match(cold, /data-action="local-mode"/);
assert.match(cold, /data-action="open-daily-five"/);
assert.match(cold, /data-action="save-x-data"/);
assert.doesNotMatch(cold, /id="jev-analysis-settings" open/);
assert.match(cold, /LinkedIn may restrict accounts/);
const paused = renderXTab({ ...ready, xPaused: true });
assert.match(paused, /data-action="resume-x"/);
assert.doesNotMatch(paused, /data-action="open-daily-five"/);
const off = renderXTab({ ...ready, xEnabled: false });
assert.match(off, /X copilot is off/);
assert.doesNotMatch(off, /data-action="open-daily-five"/);
const list = renderXTab({ ...ready, xMyHandle: "owner", hasTwttrKey: true, dailyFive: {
  done: ["2"], picks: [{ author: "someone", text: "<test>", id: "7" }],
} });
assert.match(list, /1 of 5 done/);
assert.match(list, /https:\/\/x\.com\/someone\/status\/7/);
assert.match(list, /&lt;test&gt;/);
assert.match(list, /data-action="remove-x-data"/);

const src = readFileSync(new URL("../src/popup/popup.ts", import.meta.url), "utf8");
const parsed = ts.createSourceFile("popup.ts", src, ts.ScriptTarget.Latest, true);
const opener = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "openDailyFive");
const code = transformSync(opener.getText(parsed) + "\nmodule.exports = openDailyFive;", { loader: "ts" }).code;
const routes = [];
const tabs = {
  query: async () => [{ id: 1, url: "https://x.com/homework" }, { id: 2, url: "https://x.com/home" }],
  sendMessage: async (id, m) => { routes.push([id, m.type]); return { ok: true }; },
  update: async (id, opts) => routes.push([id, opts.active]),
  create: async ({ url }) => routes.push(url),
};
const context = { URL, module: { exports: {} }, chrome: { tabs } };
runInNewContext(code, context);
await context.module.exports();
assert.deepEqual(routes, [[2, "OPEN_DAILY_FIVE"], [2, true]]);
routes.length = 0;
tabs.sendMessage = async () => { throw new Error("Stale tab"); };
await context.module.exports();
assert.deepEqual(routes, ["https://x.com/home#goobi-daily-five"]);
console.log("✓ Popup journey: free mode, cold start, pause, settings, progress, tab reuse and stale extension fallback");
