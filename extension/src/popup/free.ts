import { addFreePosts, freeList, freePicks, toggleFavorite, type FreeList } from "../lib/free-five";
import { esc } from "./popup-shared";

const KEY = "goobi.free.v1";
const samples = [
  ["lin_builds", "Cut signup from seven fields to two. Same conversion. What would you test next?"],
  ["maya_notes", "We just got our first paying customer from a support thread."],
  ["jo_designs", "I deleted the dashboard. People only used the weekly email anyway."],
  ["raf_codes", "Finally shipped the offline version. The train ride home is my QA lab."],
  ["bea_makes", "Users kept asking for folders. Turns out they just needed search."],
  ["jai_books", "Writing release notes before building the feature saved us a week."],
];

export function renderFree(configured = false): string {
  return `<section id="free-home" aria-label="Goobi free mode">
    <style>
      #free-home { color:var(--t1); padding-block:4px 12px; }
      #free-home .fr-row { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; }
      #free-home .fr-logo { display:flex; align-items:center; gap:9px; font-size:17px; letter-spacing:-.4px; }
      #free-home .fr-logo img { width:34px; height:34px; image-rendering:pixelated; }
      #free-home .fr-tag { font-size:12px; color:var(--teal); font-weight:500; letter-spacing:0; }
      #free-home h1 { font:600 33px/1.08 Georgia,serif; letter-spacing:-1px; margin:0; }
      #free-home .fr-hero { margin:28px 0 15px; }
      #free-home .fr-caption { margin:7px 0; font-size:13px; line-height:1.54; color:var(--t2); }
      #free-home .fr-track { display:flex; gap:5px; margin:15px 0 18px; }
      #free-home .fr-track i { height:5px; flex:1; border-radius:3px; background:var(--row-hover); }
      #free-home .fr-track .ready { background:var(--line-strong); }
      #free-home .fr-track .complete { background:var(--teal); }
      #free-home .fr-progress { color:var(--teal); font-weight:600; font-variant-numeric:tabular-nums; }
      #free-home button { min-height:36px; }
      #free-home .fr-card { margin-block:8px; border:1px solid var(--line-strong); border-radius:14px; padding:6px 12px; background:var(--card); }
      #free-home .fr-card p { margin:3px 0 5px; color:var(--t2); overflow-wrap:anywhere; }
      #free-home .fr-name { color:var(--t1); font-weight:650; overflow-wrap:anywhere; text-decoration:none; }
      #free-home a.fr-name:hover { text-decoration:underline; }
      #free-home .fr-num { font-size:11px; margin-right:9px; color:var(--brand); }
      #free-home .fr-star { background:none; border:0; font:22px/1 system-ui; color:var(--t2); width:36px; }
      #free-home .fr-star[aria-pressed=true] { color:var(--brand); }
      #free-home .fr-note { font-size:12px; color:var(--t2); line-height:1.5; }
      #free-home textarea { font:inherit; margin:10px 0 7px; }
      #free-home .fr-receipt { display:flex; align-items:center; flex-wrap:wrap; justify-content:space-between; gap:5px; border-bottom:1px solid var(--line); }
      #free-home summary { padding:10px 0; cursor:pointer; color:var(--brand); }
      #free-home .fr-status:not(:empty) { padding-block:8px; color:var(--accent-hover); }
      #free-home .fr-footer { border-top:1px solid var(--line); margin-top:20px; padding-top:14px; }
      #free-home .fr-footer .btn { width:100%; margin-top:6px; }
      #free-home .fr-inline { padding:0 10px; min-height:32px; font-size:12px; }
      #free-home .fr-btns { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
      #free-home .fr-btns .primary { flex:auto; }
    </style>
    <div class="fr-row"><div class="fr-logo"><img src="icons/goobi-48.png" alt=""><b>Goobi</b><span class="fr-tag">Free mode</span></div>
    <button class="act" data-free="setup">${configured ? "Settings" : "Set up AI"} →</button></div>
    <div class="fr-hero"><div class="fr-row"><h1>Daily Five</h1><span class="fr-progress"></span></div>
    <div class="fr-track" aria-hidden="true"></div></div>
    <div class="fr-status" role="status"></div>
    <div id="free-list"></div>
    <div class="fr-footer"><b>${configured ? "Manage your copilot" : "Want automatic picks and drafts?"}</b>
    <p class="fr-note">Connect your own API keys for feed analysis and AI replies. Providers bill you directly.</p>
    <button class="btn" data-free="setup">${configured ? "Copilot settings" : "Explore AI setup"} →</button></div>
  </section>`;
}

/** Isolated from the provider ledger. No account, API, or social page is required. */
export function bindFree(root: HTMLElement, onSetup: () => void) {
  const home = root.querySelector<HTMLElement>("#free-home")!;
  const panel = home.querySelector<HTMLElement>("#free-list")!;
  const status = home.querySelector<HTMLElement>(".fr-status")!;
  let demo = false;
  let beforeSample = "";
  let saved = true;
  function load(): FreeList {
    try { return freeList(JSON.parse(localStorage.getItem(KEY) || "null")); }
    catch { saved = false; return freeList(); }
  }
  let list = load();
  let undo: FreeList | undefined;
  function save() {
    if (demo) return;
    try { localStorage.setItem(KEY, JSON.stringify(list)); saved = true; }
    catch { saved = false; }
  }
  function paint(message = "", pending = "") {
    const { picks, done, waiting } = freePicks(list);
    const active = list.posts.length > 0;
    const hint = demo ? "Sample posts · Try any action." : active
      ? "Star people who come back. They’ll rank first next time."
      : "Pick five people to reply to today. Paste public X links and star the people who show up for you.";
    home.querySelector<HTMLElement>(".fr-progress")!.textContent = done.length + " of 5 done";
    home.querySelector(".fr-track")!.innerHTML = Array.from({ length: 5 }, (_, i) =>
      `<i class="${i < done.length ? "complete" : i < done.length + picks.length ? "ready" : ""}"></i>`).join("");
    status.textContent = saved || demo ? message : "Browser storage unavailable. Changes won’t survive closing this panel.";
    const entry = `<form id="free-add"><label for="free-links"><b>Post links</b> <span class="fr-note"> · One per line</span></label>
        <textarea class="control" rows="3" maxlength="16000" id="free-links" placeholder="https://x.com/name/status/123…" spellcheck="false" aria-describedby="free-help">${esc(pending)}</textarea>
        <div class="fr-btns"><button type="submit" class="btn primary">Add posts</button>${!active ? '<button type="button" class="btn" data-free="demo">Try a sample</button>' : ""}</div>
        <p class="fr-note" id="free-help">Add a note after each link if you like. Goobi ranks up to 50 links by stars, then newest post, one per person.</p></form>`;
    const cards = picks.map((post, i) => {
      const author = esc(post.author);
      const star = list.favorites.includes(post.author.toLowerCase());
      const link = demo ? `<span class="fr-name">@${author}</span>` :
        `<a class="fr-name" href="https://x.com/${author}/status/${post.id}" target="_blank" rel="noopener noreferrer" aria-label="Open post by @${author} on X">@${author} ↗</a>`;
      return `<article class="fr-card" data-post="${post.id}"><div class="fr-row">
        <div><b class="fr-num">${done.length + i + 1}</b>${link}</div>
        <div class="fr-btns"><button class="fr-star" data-free="star" aria-label="Prioritize @${author}" aria-pressed="${star}" title="Prioritize this person">${star ? "★" : "☆"}</button>
        <button class="act" data-free="skip" aria-label="Skip @${author}">Skip</button>
        <button class="btn fr-inline" data-free="done" aria-label="Mark @${author} done">Done</button></div></div>
        <p>${esc(post.note || "Post " + post.id)}</p></article>`;
    }).join("");
    const completed = done.map(p => `<div class="fr-receipt" data-post="${p.id}"><span>✓ @${esc(p.author)}</span>
      <button class="act" data-free="restore">Reopen</button></div>`).join("");
    panel.innerHTML = `<div class="fr-row"><p class="fr-caption">${hint}</p>${demo ? '<button class="act" data-free="exit">Exit sample</button>' : ""}
      ${undo ? '<button class="act" data-free="undo">Undo last change</button>' : ""}</div>
      ${!demo && done.length < 5 ? (active ? `<details ${pending ? "open" : ""}><summary>Add more posts</summary>${entry}</details>` : `<div class="setup">${entry}</div>`) : ""}
      ${done.length === 5 ? '<h2>That’s five for today.</h2>' : ""}
      ${cards}${waiting && done.length < 5 ? `<p class="fr-note">${waiting} more saved. Skipping brings up the next eligible post.</p>` : ""}
      ${completed}
      <p class="fr-note">${demo ? "Star, skip or mark a sample done. No accounts are contacted." : "Saved in this browser. The list resets daily. Stars stay until removed. Done never posts a reply."}</p>
      ${!demo && (active || list.favorites.length) ? '<details><summary>Manage local data</summary><button class="btn" data-free="clear">Clear list and stars</button></details>' : ""}`;
    const form = panel.querySelector<HTMLFormElement>("#free-add");
    if (form) form.onsubmit = event => {
      event.preventDefault();
      const field = form.querySelector("textarea")!;
      if (!field.value.trim()) { status.textContent = "Paste a public X post link first."; field.focus(); return; }
      sync();
      const previous = structuredClone(list);
      const { added, duplicates, rejected } = addFreePosts(list, field.value);
      if (added) { undo = previous; save(); }
      const feedback = [added ? `Added ${added}.` : "", duplicates ? `Already saved ${duplicates}.` : "",
        rejected.length ? (list.posts.length >= 50 ? "List full. Skip a post to make room." : "Check the remaining links. Use x.com/handle/status/123.") : ""].filter(Boolean).join(" ");
      paint(feedback, rejected.join("\n"));
      if (rejected.length) panel.querySelector("textarea")?.focus();
    };
  }
  // A welcome tab and side panel share one list. Re-read before writing so an
  // older view cannot silently overwrite work in the other window.
  function sync() {
    if (demo || !saved) return;
    const latest = load();
    if (JSON.stringify(latest) !== JSON.stringify(list)) {
      list = latest;
      undo = undefined;
      paint("List updated.", panel.querySelector("textarea")?.value);
    }
  }
  home.addEventListener("focusin", sync);
  home.onclick = event => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button[data-free]");
    if (!button) return;
    const action = button.dataset.free;
    if (action === "setup") return onSetup();
    if (action === "demo" || action === "exit") {
      if (action === "demo") beforeSample = panel.querySelector("textarea")?.value ?? "";
      demo = action === "demo";
      undo = undefined;
      list = demo ? freeList({ favorites: ["lin_builds"] }) : load();
      if (demo) list.posts = samples.map(([author, note], i) => ({ author, note, id: String(100-i), done: false }));
      paint("", demo ? "" : beforeSample);
      panel.querySelector<HTMLElement>(demo ? '[data-free="exit"]' : "textarea")?.focus();
      return;
    }
    if (!demo && list.day !== freeList().day) { list = load(); undo = undefined; paint("It’s a new day. Start a fresh list."); return; }
    const post = list.posts.find(p => p.id === button.closest<HTMLElement>("[data-post]")?.dataset.post);
    const pending = panel.querySelector("textarea")?.value;
    let message = "";
    if (action === "undo" && undo) { list = undo; undo = undefined; message = "Change undone."; }
    else if (action === "clear") { undo = list; list = freeList(); message = "Local list and stars cleared."; }
    else if (post) {
      undo = structuredClone(list);
      if (action === "star") toggleFavorite(list, post.author);
      else if (action === "skip") { list.posts = list.posts.filter(p => p !== post); message = "Post skipped."; }
      else post.done = action === "done";
    }
    save();
    paint(message, pending);
    const selector = action === "star" && post ? `[data-post="${post.id}"] [data-free="star"]` : '[data-free="done"]';
    (panel.querySelector<HTMLElement>(selector) ?? panel.querySelector<HTMLElement>('button, textarea'))?.focus({ preventScroll: true });
  };
  paint();
}
