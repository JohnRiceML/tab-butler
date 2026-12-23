import { CONFIG } from "../lib/config";
import { initialPage, setupKeys, type PanelPage } from "../lib/x-onboarding";
import { renderFree, bindFree } from "./free";
import { renderXOnboarding, handleXOnboardingAction } from "./x-onboarding";
import { mountGoobi, type GoobiHandle } from "../lib/goobi";
import { IS_EXT, esc, ICON, normalizeUrl, toast } from "./popup-shared";
import { getData, type ViewData } from "./popup-data";
import { renderXTab, xReadiness, hydrateProductIcons, handleXAction, handleXChange } from "./popup-x";

/** Popup / side panel entry: app state, Goobi's playground, the render shell that picks the
 *  panel, refresh, top-level dispatch (delegating to the X panel), and DOM wiring. */

let playground = false;                 // Goobi's playground screen (click the mascot to open)
let pgGoobi: GoobiHandle | null = null; // the big playground Goobi
let pgTotal = 0;                        // treats to feed = replies sent today

/** Goobi's playground — feed him today's replies (one treat each) and pet him. */
function renderPlayground(d: ViewData): string {
  const n = d.replyStats.today;
  const treats = Array.from({ length: n }, (_, i) => d.todaySent[i] || "a reply you sent");
  const treatsHtml = treats.length
    ? treats.map((s) => `<button class="pg-treat" data-action="pg-feed" data-snip="${esc(s)}" title="${esc(s)}" aria-label="Feed a treat"></button>`).join("")
    : `<div class="dim" style="font-size:12px;text-align:center">No treats yet — reply to a post and Goobi gets a snack.</div>`;
  return `
  <button class="pg-back" data-action="pg-close">‹ Back</button>
  <div class="pg-stage" role="button" tabindex="0" data-action="pg-pet" title="Tap to pet Goobi" aria-label="Pet Goobi">
    <div class="pg-shadow"></div>
    <div id="goobi-pg"></div>
  </div>
  <div class="pg-msg" id="pg-msg" role="status" aria-live="polite">${n ? "Feed Goobi today's replies — tap a treat." : "Reply to a post and come feed Goobi."}</div>
  <div class="pg-meter" role="progressbar" aria-label="Goobi's belly" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="0"><div class="pg-fill" id="pg-fill" style="width:0%"></div></div>
  <div class="pg-meterlbl"><span>Goobi's belly</span><span id="pg-count">0 / ${n}</span></div>
  <div class="pg-treats" id="pg-treats">${treatsHtml}</div>
  <div class="dim" style="font-size:11px;text-align:center;margin-top:12px">Tap Goobi to pet him · ${n} ${n === 1 ? "reply" : "replies"} today</div>`;
}

function render(d: ViewData): string {
  if (playground) return renderPlayground(d);
  const { setupReady, liSetupReady } = xReadiness(d);
  const readyPlatforms = [d.xEnabled && !d.xPaused && setupReady ? "X" : "", d.liEnabled && liSetupReady ? "LinkedIn" : ""].filter(Boolean);
  return `
  <header class="row-flex between">
    <div class="row-flex gap10"><button class="sq" id="goobi-face" data-action="open-playground" aria-label="Open Goobi's playground" title="Open Goobi's playground">${ICON.layout}</button><div class="wordmark"><div class="brand">Goobi</div><div class="tagline">Copilot settings</div></div></div>
    <span class="pill"><span class="dot" style="background:${readyPlatforms.length ? "var(--green)" : "var(--t3)"}"></span>${readyPlatforms.length ? `Ready for ${readyPlatforms.join(" + ")}` : d.xEnabled && d.xPaused ? "X paused" : setupReady ? "Copilot off" : "Finish setup"}</span>
  </header>

  ${renderXTab(d)}`;
}

const app = document.getElementById("app") as HTMLDivElement;

let page: PanelPage | undefined;
let onboardingActionPending = false;
let panelGoobi: GoobiHandle | undefined;
let refreshRevision = 0;

async function openDailyFive() {
  const tabs = await chrome.tabs.query({ url: "https://x.com/home*", currentWindow: true });
  let busyTab: number | undefined;
  for (const tab of tabs) {
    if (!tab.id || !tab.url || new URL(tab.url).pathname !== "/home") continue;
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { type: "OPEN_DAILY_FIVE" });
      if (response?.ok) {
        await chrome.tabs.update(tab.id, { active: true });
        return;
      }
      if (response) busyTab ??= tab.id;
    } catch { /* stale tabs can predate the extension or its most recent update */ }
  }
  // A tab that answered but declined has a draft open. Show it rather than opening a second copy of X.
  if (busyTab !== undefined) { await chrome.tabs.update(busyTab, { active: true }); return; }
  await chrome.tabs.create({ url: "https://x.com/home#goobi-daily-five" });
}

async function showPage(next: PanelPage) {
  page = next;
  await refresh();
  window.scrollTo(0, 0);
  const heading = app.querySelector<HTMLElement>("h1");
  if (heading) { heading.tabIndex = -1; heading.focus(); }
}

async function refresh(ambient = false) {
  const revision = ++refreshRevision;
  const store = IS_EXT ? await chrome.storage.local.get(setupKeys) : {};
  if (revision !== refreshRevision) return;
  page ??= IS_EXT ? initialPage(store) : "settings";
  const d = page === "settings" || playground ? await getData() : undefined;
  if (revision !== refreshRevision) return;
  // A dock update must never wipe a pasted key, a free-mode post, or a half-written focus.
  if (ambient && (page !== "settings" || playground || app.querySelector("details[open] :is(textarea,input,select):focus, [data-edited]"))) return;
  const openSections = [...app.querySelectorAll<HTMLDetailsElement>("details[open][id]")].map(node => node.id);
  panelGoobi?.destroy();
  pgGoobi?.destroy();
  panelGoobi = undefined;
  pgGoobi = null;
  if (page === "local") {
    const configured = initialPage(store) === "settings";
    const active = (store[CONFIG.X_COPILOT_KEY] !== false && store[CONFIG.X_DATA_CONSENT_KEY] === "v1"
      && store[CONFIG.ANTHROPIC_KEY_KEY] && store[CONFIG.X_PAUSED_KEY] !== true) || store[CONFIG.LI_COPILOT_KEY] === true;
    app.innerHTML = renderFree(configured);
    if (active) app.querySelector("#free-home .fr-hero")?.insertAdjacentHTML("beforebegin",
      '<div class="local-settings">Your enabled copilots can still use paid APIs on their sites. <button class="act" data-action="x-onboarding-exit">Back to settings</button></div>');
    bindFree(app, () => { void showPage(configured ? "settings" : "setup"); });
    return;
  }
  if (!d) {
    app.innerHTML = renderXOnboarding(store);
    const face = document.getElementById("onboarding-goobi");
    if (face) { panelGoobi = mountGoobi(face); panelGoobi.setMood("idle"); }
    return;
  }
  app.innerHTML = render(d);
  if (playground) {
    pgTotal = d.replyStats.today;
    const stage = document.getElementById("goobi-pg");
    if (stage) { pgGoobi = mountGoobi(stage, { cell: 4, playful: true }); pgGoobi.setMood("idle"); }
    return;
  }
  for (const id of openSections) {
    const node = document.getElementById(id);
    if (node instanceof HTMLDetailsElement) node.open = true;
  }
  hydrateProductIcons();
  const face = document.getElementById("goobi-face");
  if (face) { panelGoobi = mountGoobi(face); panelGoobi.setMood(d.safety.level === "easeoff" ? "worn" : "idle"); }
}

async function dispatch(el: HTMLElement) {
  const onboardingAction = el.dataset.action || "";
  if (onboardingAction === "local-mode") {
    if (!onboardingActionPending) await showPage("local");
    return;
  }
  if (onboardingAction.startsWith("x-onboarding-")) {
    if (onboardingActionPending) return;
    if (onboardingAction === "x-onboarding-exit") {
      await showPage("settings");
      return;
    }
    onboardingActionPending = true;
    try {
      const result = await handleXOnboardingAction(onboardingAction, document);
      if (!result.handled || result.error) return;
      await showPage(result.completed ? "settings" : "setup");
      if (result.launchX) {
        await openDailyFive();
        toast("Daily Five opens in the Goobi dock on X.");
      }
    } catch {
      const error = document.getElementById("x-onboarding-error");
      if (error) { error.textContent = "Could not save setup. Please try again."; error.hidden = false; }
      else toast("Could not finish setup. Reopen Guided X setup to continue.");
    } finally { onboardingActionPending = false; }
    return;
  }
  const action = el.dataset.action || "";
  try {
    if (await handleXAction(action, el, refresh)) return;
    switch (el.dataset.action) {
      case "clear-key": {
        await chrome.storage.local.set({ [CONFIG.ANTHROPIC_KEY_KEY]: "", [CONFIG.X_COPILOT_KEY]: false, [CONFIG.LI_COPILOT_KEY]: false });
        await refresh();
        toast("Key removed — both copilots are now off.");
        break;
      }
      case "resume-x":
      case "open-daily-five": {
        if (action === "resume-x") await chrome.storage.local.set({ [CONFIG.X_PAUSED_KEY]: false });
        await openDailyFive();
        break;
      }
      case "open-url": {
        const url = el.dataset.url;
        if (!url) return;
        const all = await chrome.tabs.query({});
        const existing = all.find((t) => t.url && normalizeUrl(t.url) === normalizeUrl(url));
        if (existing?.id != null) {
          await chrome.tabs.update(existing.id, { active: true });
          if (existing.windowId != null) await chrome.windows.update(existing.windowId, { focused: true });
        } else {
          await chrome.tabs.create({ url });
        }
        window.close();
        break;
      }
      case "open-playground": { playground = true; await refresh(); break; }
      case "pg-close": { playground = false; await refresh(); break; }
      case "pg-feed": {
        const snip = el.dataset.snip || "a reply you sent";
        const stage = document.querySelector<HTMLElement>(".pg-stage");
        const r = el.getBoundingClientRect();
        el.remove(); // pull it from the row now; the chomp + belly update land when it arrives
        const arrive = () => {
          pgGoobi?.setMood("love"); // heart eyes + floating hearts
          setTimeout(() => pgGoobi?.setMood("idle"), 1500);
          const remaining = document.querySelectorAll("#pg-treats .pg-treat").length;
          const fed = pgTotal - remaining;
          const fill = document.getElementById("pg-fill"); if (fill) fill.style.width = `${pgTotal ? Math.round((fed / pgTotal) * 100) : 0}%`;
          const meter = document.querySelector<HTMLElement>(".pg-meter"); if (meter) meter.setAttribute("aria-valuenow", String(fed));
          const cnt = document.getElementById("pg-count"); if (cnt) cnt.textContent = `${fed} / ${pgTotal}`;
          const msg = document.getElementById("pg-msg");
          if (msg) msg.textContent = remaining === 0 ? "Goobi's stuffed and happy ♥" : `nom! "${snip.length > 38 ? snip.slice(0, 38) + "…" : snip}"`;
        };
        if (stage && typeof (el as HTMLElement).animate === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          const sr = stage.getBoundingClientRect();
          const fly = document.createElement("div");
          fly.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#f0b07e,#c25e3f);box-shadow:0 1px 3px rgba(0,0,0,.35);z-index:9999;pointer-events:none`;
          document.body.appendChild(fly);
          const dx = sr.left + sr.width / 2 - (r.left + r.width / 2);
          const dy = sr.top + sr.height * 0.6 - (r.top + r.height / 2);
          const a = fly.animate([
            { transform: "translate(0,0) scale(1)", opacity: 1 },
            { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 34}px) scale(.85)`, opacity: 1, offset: 0.55 },
            { transform: `translate(${dx}px, ${dy}px) scale(.2)`, opacity: 0 },
          ], { duration: 440, easing: "cubic-bezier(.5,0,.6,1)" });
          a.onfinish = () => { fly.remove(); arrive(); };
        } else { arrive(); }
        break;
      }
      case "pg-pet": {
        pgGoobi?.setMood("cheer"); // poppy squish-shimmy
        setTimeout(() => pgGoobi?.setMood("idle"), 1200);
        const msg = document.getElementById("pg-msg"); if (msg) { const lines = ["hehe ♥", "boop!", "that tickles", "♥♥♥"]; msg.textContent = lines[Math.floor(Math.random() * lines.length)]; }
        break;
      }
    }
  } catch (err) {
    console.error("action failed", el.dataset.action, err);
    toast("Something went wrong — try again.");
  }
}

async function onChange(e: Event) {
  if (!IS_EXT) return;
  const target = e.target as HTMLInputElement;
  await handleXChange(target, refresh);
}

function onClick(e: Event) {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (el && IS_EXT) void dispatch(el);
}

function onKeydown(e: KeyboardEvent) {
  if (!IS_EXT) return;
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (el && el.tagName !== "BUTTON" && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    void dispatch(el);
  }
}

app.addEventListener("click", onClick);
app.addEventListener("input", e => {
  if (page === "settings" && e.target instanceof HTMLElement && e.target.id !== "xon" && e.target.id !== "lion") e.target.dataset.edited = "true";
});
app.addEventListener("change", onChange);
app.addEventListener("keydown", onKeydown);

// The side panel can stay open while either content script confirms activity.
// Re-read the relevant ledger so totals and Goobi's state update immediately.
if (IS_EXT) {
  let replyRefreshTimer: number | undefined;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || (!changes[CONFIG.X_REPLY_LOG_KEY] && !changes[CONFIG.LI_COMMENT_LOG_KEY] && !changes[CONFIG.X_PACE_RESET_KEY] && !changes[CONFIG.X_PAUSED_KEY] && !Object.keys(changes).some(key => key.startsWith("xDailyFive:")))) return;
    if (onboardingActionPending || page !== "settings" || playground) return;
    if (replyRefreshTimer) clearTimeout(replyRefreshTimer);
    replyRefreshTimer = window.setTimeout(() => { replyRefreshTimer = undefined; if (!onboardingActionPending && page === "settings" && !playground) void refresh(true); }, 60);
  });
}

void refresh();
