import { CONFIG } from "../lib/config";
import { shouldShowXOnboarding } from "../lib/x-onboarding";
import { renderXOnboarding, handleXOnboardingAction } from "./x-onboarding";
import { normalizeUrl } from "../lib/heuristics";
import { mountGoobi, type GoobiHandle } from "../lib/goobi";
import { IS_EXT, esc, ICON, toast, top } from "./popup-shared";
import { getData, type ViewData } from "./popup-data";
import { renderXTab, xReadiness, hydrateProductIcons, handleXAction, handleXChange } from "./popup-x";
import { renderTabsTab, handleTabsAction, handleTabsChange, handleTabsInput, doRecall } from "./popup-tabs";

/** Popup / side panel entry: app state, Goobi's playground, the render shell that picks the
 *  panel, refresh, top-level dispatch (delegating to the X and Tabs panels), and DOM wiring. */

type PanelTab = "tabs" | "x";
// The X copilot is the product today; the tab manager remains available as the
// secondary surface. Starting on Tabs made the first-run path contradict that.
let activeTab: PanelTab = "x";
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
  const readyPlatforms = [d.xEnabled && setupReady ? "X" : "", d.liEnabled && liSetupReady ? "LinkedIn" : ""].filter(Boolean);
  return `
  <header class="row-flex between">
    <div class="row-flex gap10"><button class="sq" id="goobi-face" data-action="open-playground" aria-label="Open Goobi's playground" title="Open Goobi's playground">${ICON.layout}</button><div class="wordmark"><div class="brand">Goobi</div><div class="tagline">Find the conversation. Draft the contribution. You post.</div></div></div>
    <span class="pill"><span class="dot" style="background:${readyPlatforms.length ? "var(--green)" : "var(--t3)"}"></span>${readyPlatforms.length ? `Ready for ${readyPlatforms.join(" + ")}` : "Finish setup"}</span>
  </header>

  <div class="vtabs" role="tablist" aria-label="Goobi tools">
    <button class="vtab${activeTab === "tabs" ? " on" : ""}" id="tab-tabs" role="tab" aria-selected="${activeTab === "tabs"}" aria-controls="view-tabs" data-action="switch-tab" data-tab="tabs">Tab tools</button>
    <button class="vtab${activeTab === "x" ? " on" : ""}" id="tab-x" role="tab" aria-selected="${activeTab === "x"}" aria-controls="view-x" data-action="switch-tab" data-tab="x">Conversations</button>
  </div>

  ${renderTabsTab(d, activeTab === "tabs")}

  ${renderXTab(d, activeTab === "x")}`;
}

const app = document.getElementById("app") as HTMLDivElement;

let onboardingDismissed = false;
let onboardingActionPending = false;

async function refresh() {
  if (IS_EXT && !onboardingDismissed && !playground) {
    const store = await chrome.storage.local.get(null);
    if (shouldShowXOnboarding(store)) {
      app.innerHTML = renderXOnboarding(store);
      const face = document.getElementById("onboarding-goobi");
      if (face) mountGoobi(face).setMood("idle");
      return;
    }
  }
  const d = await getData();
  app.innerHTML = render(d);
  if (playground) {
    pgTotal = d.replyStats.today;
    const stage = document.getElementById("goobi-pg");
    if (stage) { pgGoobi = mountGoobi(stage, { cell: 4, playful: true }); pgGoobi.setMood("idle"); }
    return;
  }
  hydrateProductIcons();
  const face = document.getElementById("goobi-face");
  if (face) mountGoobi(face).setMood(d.safety.level === "easeoff" ? "worn" : "idle"); // header Goobi mirrors your pace
}

async function dispatch(el: HTMLElement) {
  const onboardingAction = el.dataset.action || "";
  if (onboardingAction.startsWith("x-onboarding-")) {
    if (onboardingActionPending) return;
    if (onboardingAction === "x-onboarding-exit") {
      onboardingDismissed = true;
      await refresh();
      return;
    }
    onboardingActionPending = true;
    try {
      const result = await handleXOnboardingAction(onboardingAction, document);
      if (!result.handled || result.error) return;
      onboardingDismissed = false;
      await refresh();
      if (result.launchX) {
        await chrome.tabs.create({ url: "https://x.com/home" });
        toast("Goobi is ready. Browse X and open the Goobi dock to draft your first reply.");
      } else {
        const heading = app.querySelector<HTMLElement>("h1");
        if (heading) { heading.tabIndex = -1; heading.focus(); }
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
    if (await handleTabsAction(action, el, refresh)) return;
    if (await handleXAction(action, el, refresh)) return;
    switch (el.dataset.action) {
      case "clear-key": {
        await chrome.storage.local.remove([CONFIG.ANTHROPIC_KEY_KEY, CONFIG.SMART_ENABLED_KEY]);
        await chrome.storage.local.set({ [CONFIG.X_COPILOT_KEY]: false, [CONFIG.LI_COPILOT_KEY]: false });
        await refresh();
        toast("Key removed — Smart mode and both copilots are now off.");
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
      case "switch-tab": {
        activeTab = el.dataset.tab === "x" ? "x" : "tabs";
        document.getElementById("view-tabs")?.toggleAttribute("hidden", activeTab !== "tabs");
        document.getElementById("view-x")?.toggleAttribute("hidden", activeTab !== "x");
        document.querySelectorAll<HTMLElement>(".vtab").forEach((b) => {
          const selected = b.dataset.tab === activeTab;
          b.classList.toggle("on", selected);
          b.setAttribute("aria-selected", String(selected));
        });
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
    if (el.dataset.action === "advise") top().innerHTML = `<div class="empty">Couldn't reach the suggestion service.</div>`;
  }
}

async function onChange(e: Event) {
  if (!IS_EXT) return;
  const target = e.target as HTMLInputElement;
  if (await handleXChange(target, refresh)) return;
  await handleTabsChange(target, refresh);
}

function onClick(e: Event) {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (el && IS_EXT) void dispatch(el);
}

function onKeydown(e: KeyboardEvent) {
  if (!IS_EXT) return;
  const target = e.target as HTMLElement;
  if (target.id === "q" && e.key === "Enter") {
    const q = (target as HTMLInputElement).value.trim();
    if (q) { e.preventDefault(); void doRecall(q); }
    return;
  }
  const el = target.closest<HTMLElement>("[data-action]");
  if (el && el.tagName !== "BUTTON" && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    void dispatch(el);
  }
}

app.addEventListener("click", onClick);
app.addEventListener("input", handleTabsInput);
app.addEventListener("change", onChange);
app.addEventListener("keydown", onKeydown);

// The side panel can stay open while either content script confirms activity.
// Re-read the relevant ledger so totals and Goobi's state update immediately.
if (IS_EXT) {
  let replyRefreshTimer: number | undefined;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || (!changes[CONFIG.X_REPLY_LOG_KEY] && !changes[CONFIG.LI_COMMENT_LOG_KEY] && !changes[CONFIG.X_PACE_RESET_KEY])) return;
    if (replyRefreshTimer) clearTimeout(replyRefreshTimer);
    replyRefreshTimer = window.setTimeout(() => { replyRefreshTimer = undefined; void refresh(); }, 60);
  });
}

void refresh();
