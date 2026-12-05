/** Local visual QA harness. All reply behavior is production code; X is a labeled mock. */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const sourcePath = resolve(here, "../src/content/x-copilot.ts");
const port = Number(process.env.GOOBI_TYPING_PREVIEW_PORT || 4178);

async function browserBundle() {
  const source = await readFile(sourcePath, "utf8");
  const ast = ts.createSourceFile(sourcePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const extracted = ["stopReplyTyping", "renderPendingManualReplyCard"].map((name) => {
    const node = ast.statements.find((statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === name);
    if (!node) throw new Error(`Missing production function: ${name}`);
    return node.getText(ast);
  }).join("\n\n");
  const result = await build({
    stdin: {
      loader: "ts",
      resolveDir: resolve(here, "../src/content"),
      contents: `
import { mountReplyTyping } from "./x-reply-typing";
import { draftStyles } from "./x-draft-styles";
const host = document.getElementById("guide");
const panel = host.attachShadow({ mode: "open" });
const sheet = new CSSStyleSheet();
sheet.replaceSync(draftStyles("#d69a5c", "#1a1206") + ":host{display:block}.p{width:100%;max-width:100%}");
panel.adoptedStyleSheets = [sheet];
let pendingManualReply;
let replyTyping;
let replyTypingCard;
let manualCount = 0;
const ensurePanel = () => panel;
const overlayFrame = (element) => element;
const notice = (message) => { document.getElementById("demo-status").textContent = message; };
function cancelPendingManualReply() {
  stopReplyTyping(); pendingManualReply = undefined;
  panel.replaceChildren(); notice("Challenge ended. No reply was counted.");
}
function markPendingManualReplyPosted() {
  if (!pendingManualReply) return;
  manualCount += 1;
  document.getElementById("manual-count").textContent = String(manualCount);
  notice("Demo only: your separate I posted it confirmation recorded one local reply.");
  stopReplyTyping(); pendingManualReply = undefined; panel.replaceChildren();
}
async function openPendingReplyPost() {
  notice("Demo only: the exact mock target is already open here. No network or navigation occurred.");
  document.getElementById("mock-post").scrollIntoView({ block: "center", behavior: "smooth" });
}
${extracted}
function restart() {
  stopReplyTyping();
  pendingManualReply = {
    text: "Small wins make the next step easier.", ownerHandle: "me",
    author: "alicebuilds", target: { postId: "1228393702244134912", author: "alicebuilds" }, status: "ready",
  };
  document.getElementById("native-reply").textContent = "";
  document.getElementById("mock-dialog").hidden = true;
  document.getElementById("mock-thread").hidden = false;
  document.getElementById("mock-dialog-source").replaceChildren();
  history.replaceState(null, "", "/");
  document.getElementById("posted-status").textContent = "Nothing has been posted.";
  manualCount = 0; document.getElementById("manual-count").textContent = "0";
  notice("Open the mock reply box, then type. Its source post has no permalink, just like the live X reply dialog.");
  renderPendingManualReplyCard();
}
document.getElementById("restart").addEventListener("click", restart);
document.getElementById("mock-open-reply").addEventListener("click", () => {
  const source = document.getElementById("mock-post").cloneNode(true);
  source.removeAttribute("id");
  source.querySelector("button").remove();
  const timestamp = source.querySelector("a");
  timestamp.replaceWith(document.createTextNode("8m"));
  document.getElementById("mock-thread").hidden = true;
  document.getElementById("mock-dialog").hidden = false;
  history.pushState(null, "", "/compose/post");
  // Simulate X focusing first, then painting the reply context into its portal.
  document.getElementById("native-reply").focus();
  setTimeout(() => document.getElementById("mock-dialog-source").replaceChildren(source), 60);
});
document.getElementById("mock-post-button").addEventListener("click", () => {
  const text = document.getElementById("native-reply").innerText.trim();
  document.getElementById("posted-status").textContent = text ? "Demo post clicked. Nothing was sent to X. Confirm separately in Goobi." : "Type a reply before trying the demo Post button.";
});
document.querySelectorAll("a[href]").forEach((link) => link.addEventListener("click", (event) => event.preventDefault()));
restart();
`,
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "es2022",
  });
  return result.outputFiles[0].text;
}

const page = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Goobi · Reply typing preview</title>
  <style>
    * { box-sizing:border-box; }
    html { color-scheme:dark; background:#0b0e11; }
    body { margin:0; min-height:100vh; color:#eef0f3; font:15px/1.6 -apple-system,BlinkMacSystemFont,system-ui,sans-serif; background:radial-gradient(ellipse at 87% 20%,#33251b66,transparent 45%),#0b0e11; }
    button { font:inherit; cursor:pointer; }
    button:focus-visible,a:focus-visible { outline:2px solid #d69a5c; outline-offset:4px; }
    .shell { max-width:1160px; padding:42px 28px 56px; margin:auto; }
    .eyebrow { margin:0 0 7px; color:#d69a5c; font-size:11px; letter-spacing:1.7px; font-weight:700; text-transform:uppercase; }
    h1 { margin:0; font-size:30px; line-height:1.25; letter-spacing:-1px; font-weight:650; }
    .intro { max-width:630px; margin:12px 0 0; color:#9ca5af; }
    .top { display:flex; justify-content:space-between; gap:24px; align-items:center; margin-bottom:34px; }
    #restart { flex:none; padding:9px 15px; border:1px solid #404348; background:#181c20; color:#dce1e7; border-radius:9px; font-size:12px; }
    .workspace { display:grid; grid-template-columns:minmax(0,1fr) 340px; gap:30px; align-items:start; }
    .mock { border:1px solid #30363b; border-radius:20px; overflow:hidden; background:#101418; box-shadow:0 20px 65px #0003; }
    .mock-label { padding:12px 20px; border-bottom:1px solid #293138; color:#aab7c3; background:#171e24; font-size:11px; letter-spacing:1px; font-weight:650; text-transform:uppercase; }
    .dialog { padding:24px; }
    article { display:flex; gap:13px; }
    .avatar { display:grid; place-items:center; flex:0 0 42px; width:42px; height:42px; border-radius:50%; color:#d9e9bc; background:#52623b; font-size:17px; font-weight:650; }
    .avatar.me { color:#9ed4ee; background:#193b4b; }
    .identity { line-height:1.45; }
    .identity b { font-size:14px; }
    .identity span,.identity a { color:#82909c; font-size:12px; text-decoration:none; }
    .post-text { margin:12px 0 18px; font-size:18px; line-height:1.55; letter-spacing:-.2px; }
    .replying { margin:0 0 18px 55px; color:#8595a3; font-size:12px; }
    .replying strong { color:#60b6e9; font-weight:500; }
    .composer-row { display:flex; gap:13px; padding-top:12px; border-top:1px solid #283139; }
    #native-reply { min-height:155px; flex:1; min-width:0; outline:none; font-size:20px; line-height:1.6; padding:7px 0; white-space:pre-wrap; overflow-wrap:anywhere; }
    #native-reply:empty::before { content:"Post your reply"; color:#667683; pointer-events:none; }
    #native-reply:focus { box-shadow:0 2px 0 #d69a5c55; }
    #mock-open-reply { padding:8px 15px; border:1px solid #405261; border-radius:20px; background:#19232c; color:#9ed4ee; }
    .post-actions { display:flex; justify-content:flex-end; margin-top:14px; padding-top:16px; border-top:1px solid #283139; }
    #mock-post-button { min-width:100px; padding:9px 18px; border:0; border-radius:24px; color:#07121b; background:#8ecaf0; font-size:13px; font-weight:750; }
    #posted-status { color:#83929f; font-size:11px; margin:12px 0 0; min-height:36px; }
    .guide-label { margin:0 0 10px 2px; color:#baaa94; font-size:11px; letter-spacing:.6px; text-transform:uppercase; font-weight:600; }
    .receipt { margin-top:24px; padding:17px 20px; border:1px solid #2e363c; border-radius:13px; background:#10161b; display:flex; gap:20px; align-items:center; }
    .count { min-width:115px; border-right:1px solid #303940; padding-right:20px; color:#a4b1ba; font-size:11px; }
    .count b { display:block; color:#e5ecef; font-size:25px; line-height:1.25; font-variant-numeric:tabular-nums; }
    #demo-status { color:#b0bcc6; font-size:12px; line-height:1.65; }
    .local-note { margin:22px 0 0; color:#697984; font-size:11px; }
    @media(max-width:850px) { .workspace { grid-template-columns:minmax(0,1fr); gap:24px; } .guide-wrap { max-width:470px; } .shell { max-width:670px; padding:25px 18px; } .top { align-items:flex-start; } h1 { font-size:26px; } .intro { font-size:13px; } }
    @media(max-width:440px) { .top { flex-direction:column; gap:16px; } .dialog { padding:18px; } .receipt { gap:13px; padding:14px; } .count { min-width:87px; padding-right:13px; } .post-text { font-size:16px; } }
  </style>
</head>
<body>
  <main class="shell">
    <header class="top"><div><p class="eyebrow">Goobi · local preview</p><h1>A little typing. A real conversation.</h1><p class="intro">Try the production reply guide beside a mock X composer. Type at your own pace, make it yours, and keep posting a separate choice.</p></div><button id="restart">Restart preview</button></header>
    <div class="workspace">
      <section class="mock" aria-label="Local mock X composer">
        <div class="mock-label">Local mock X · nothing is sent</div>
        <div class="dialog" id="mock-thread">
          <article id="mock-post" data-testid="tweet"><div class="avatar" aria-hidden="true">A</div><div><div class="identity" data-testid="User-Name"><b>Alice Builds</b><br><span>@alicebuilds</span> · <a role="link" href="https://x.com/alicebuilds/status/1228393702244134912"><time datetime="2026-10-05T12:00:00Z">8m</time></a></div><p class="post-text" data-testid="tweetText">The best onboarding gives people one small win before asking them to commit.</p><button id="mock-open-reply" data-testid="reply">Open reply box</button></div></article>
        </div>
        <div class="dialog" id="mock-dialog" role="dialog" aria-modal="false" aria-label="Mock X reply dialog" hidden>
          <div id="mock-dialog-source"></div>
          <p class="replying">Replying to <strong>@alicebuilds</strong></p>
          <div class="composer-row"><div class="avatar me" aria-hidden="true">Y</div><div id="native-reply" data-testid="tweetTextarea_0" contenteditable="true" role="textbox" aria-label="Your reply" aria-multiline="true" spellcheck="false"></div></div>
          <div class="post-actions"><button id="mock-post-button">Post · demo</button></div>
          <p id="posted-status" role="status">Nothing has been posted.</p>
        </div>
      </section>
      <aside class="guide-wrap" aria-label="Production Goobi typing guide"><p class="guide-label">Your Goobi guide</p><div id="guide"></div></aside>
    </div>
    <section class="receipt" aria-label="Demo confirmation record"><div class="count"><b id="manual-count">0</b>Replies confirmed</div><div id="demo-status" role="status"></div></section>
    <p class="local-note">Local visual QA only. Uses production rendering, character matching, and styles. Typing is not a guarantee against X flags.</p>
  </main>
  <script src="/app.js"></script>
</body>
</html>`;

createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url || "/", "http://127.0.0.1").pathname;
    if (pathname === "/favicon.ico") { response.writeHead(204); response.end(); return; }
    const body = pathname === "/app.js" ? await browserBundle() : page;
    response.writeHead(200, {
      "content-type": pathname === "/app.js" ? "text/javascript; charset=utf-8" : "text/html; charset=utf-8",
      "cache-control": "no-store",
    });
    response.end(body);
  } catch (error) {
    if (!response.headersSent) response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    response.end(String(error));
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Goobi reply typing preview: http://127.0.0.1:${port}`);
});
