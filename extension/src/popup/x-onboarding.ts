import { CONFIG } from "../lib/config";
import {
  isXOnboardingConfigured, onboardingProgress, onboardingStage, transitionXOnboarding, setupKeys,
  type OnboardingStore, type XOnboardingInput,
} from "../lib/x-onboarding";
export { shouldShowXOnboarding } from "../lib/x-onboarding";

const esc = (value: unknown): string => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const has = (store: OnboardingStore, key: string): boolean => typeof store[key] === "string" && Boolean((store[key] as string).trim());

/** Render only saved status, never saved key values. Unsaved fields stay in the DOM on validation errors. */
export function renderXOnboarding(store: OnboardingStore): string {
  const stage = onboardingStage(store);
  const progress = onboardingProgress(store);
  const jev = progress?.provider === "jev";
  const alreadyActive = isXOnboardingConfigured(store) && store[CONFIG.X_COPILOT_KEY] !== false && store[CONFIG.X_PAUSED_KEY] !== true;
  const step = ["welcome", "providers", "focus", "finish"].indexOf(stage);
  const steps = ["Choose", "Connect", "Focus", "First reply"];
  const titles = ["Choose how to find posts", jev ? "Connect Claude and Jev" : "Connect Claude", "Who do you want to meet?", "Try your Daily Five"];
  let body = "";
  if (stage === "welcome") {
    body = `<p class="onboarding-intro">With the X copilot enabled, Goobi finds up to five posts from different people. Pick one to draft a reply. You always review and post it yourself.</p>
      <div class="onboarding-expectations"><b>Optional paid API access</b><p>Goobi is free. Your providers charge for scans and drafts. A Claude or ChatGPT subscription doesn’t cover API usage.</p><p>Setup makes no paid test calls. ${alreadyActive ? "Your current X copilot stays on until you save a new connection." : "Automatic scans start once you finish and enable Goobi on X."}</p></div>
      <div class="onboarding-choices">
        <button class="onboarding-choice onboarding-simple" data-action="x-onboarding-choose-claude"><span class="onboarding-choice-title">Claude only <span class="onboarding-recommended">Simplest setup</span></span><span>Use one Anthropic API key to find posts and draft replies.</span></button>
        <button class="onboarding-choice" data-action="x-onboarding-choose-jev"><span class="onboarding-choice-title">Jev + Claude</span><span>Jev finds posts. Claude writes drafts. Requires both TypeSafe and Anthropic API keys.</span></button>
      </div>`;
  } else if (stage === "providers") {
    body = `<p class="onboarding-intro">${jev ? "Jev will analyze your feed. Claude will write drafts when you ask." : "Claude will analyze your feed and write drafts when you ask."} Chrome saves keys locally and sends them only to their respective providers.</p>
      <div class="onboarding-field"><label class="field" for="onboarding-anthropic-key">Anthropic API key <span class="field-hint">for Claude</span></label><input class="control" id="onboarding-anthropic-key" type="password" autocomplete="off" spellcheck="false" placeholder="${has(store, CONFIG.ANTHROPIC_KEY_KEY) ? "Saved — leave blank to keep it" : "Paste your Anthropic API key"}" aria-describedby="onboarding-key-help"/></div>
      ${jev ? `<div class="onboarding-field"><label class="field" for="onboarding-typesafe-key">TypeSafe API key <span class="field-hint">for Jev</span></label><input class="control" id="onboarding-typesafe-key" type="password" autocomplete="off" spellcheck="false" placeholder="${has(store, CONFIG.TYPESAFE_KEY_KEY) ? "Saved — leave blank to keep it" : "Paste your TypeSafe API key"}" aria-describedby="onboarding-key-help"/></div>` : ""}
      <p class="field-hint" id="onboarding-key-help">Create a key in <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener noreferrer">Claude Console</a>${jev ? ` and <a href="https://console.typesafe.ai/" target="_blank" rel="noopener noreferrer">TypeSafe Console</a>` : ""}. Enable API billing with your provider. Keys are checked on first use.</p>
      <div class="data-disclosure"><b>X data use</b>${jev ? "With Jev enabled, public feed posts, quoted context, author details, and your saved focus go to TypeSafe as you scroll. Claude receives selected content, your saved voice, SOUL.md, and relevant context only when you request a reply draft or Ideas. If you later choose Claude analysis, public posts, author handles, focus, and saved product descriptions go to Anthropic as you scroll." : "While Goobi is on, public feed posts, author handles, saved focus, and saved product names/descriptions go to Anthropic automatically as you scroll. Reply drafts and Ideas also send selected content, voice, SOUL.md, and relevant context when you request them."} Goobi reads posts from the X website. X may restrict accounts using third-party tools. Enable this only if your use is authorized.
        <details class="fold onboarding-disclosure"><summary>Other tools and saved data</summary><div>Optional X data features send handles and search queries to the third-party twitter241 provider on RapidAPI and may incur additional charges. Daily Five can check up to 12 public timelines when opened and send up to 18 recent posts to your analysis provider. The picks and progress are saved locally per account. Imported analytics CSVs are parsed locally and raw rows discarded. Only aggregate pattern and length evidence is sent to Claude when you request Ideas or draft with Community Spark enabled (on by default, switchable in the draft panel). Activity, drafts, goals, SOUL.md, and aggregate models stay in Chrome local storage. Goobi has no analytics or production server. Optional comment review has its own separate consent and is not enabled by this setup.</div></details>
        ${store[CONFIG.X_DATA_CONSENT_KEY] === "v1" ? `<p class="ready-check">✓ X data use already accepted</p>` : `<label class="data-consent"><input id="onboarding-x-consent" type="checkbox"/> <span>I agree to this X data use.</span></label>`}
      </div>
      ${jev ? `<div class="data-disclosure"><b>Separate Jev permission</b>TypeSafe receives visible X post text, public posts retrieved for Daily Five, quoted context, displayed author details, and your focus for analysis. If you separately enable LinkedIn, its visible posts and comment thesis are included too. Product descriptions, SOUL.md, personal facts, drafts, voice, and own-post history are excluded from Jev analysis. This choice applies to both platforms. If Jev fails, analysis stops.
        ${store[CONFIG.JEV_ANALYSIS_CONSENT_KEY] === "v1" ? `<p class="ready-check">✓ Jev analysis data use already accepted</p>` : `<label class="data-consent"><input id="onboarding-jev-consent" type="checkbox"/> <span>I agree to this TypeSafe data use for Jev analysis.</span></label>`}
      </div>` : ""}
      <p class="field-hint">Saving pauses the X copilot until you finish setup. ${store[CONFIG.LI_COPILOT_KEY] === true ? "Your analysis provider choice also applies to your enabled LinkedIn copilot." : "LinkedIn and optional draft review keep their own settings."}</p>
      <button class="btn primary onboarding-next" data-action="x-onboarding-providers">Save and continue</button>`;
  } else if (stage === "focus") {
    body = `<p class="onboarding-intro">Describe the people and topics you want to see. A short sentence is enough.</p>
      <div class="onboarding-field"><label class="field" for="onboarding-focus">Your focus <span class="field-hint">required</span></label><textarea class="control" id="onboarding-focus" rows="4" maxlength="2000" placeholder="I'm building a small SaaS. Find practical conversations with founders about customer interviews, onboarding, and what they've learned from shipping.">${esc(store[CONFIG.X_NICHE_KEY])}</textarea></div>
      <div class="onboarding-field"><label class="field" for="onboarding-handle">Your X handle <span class="field-hint">optional</span></label><input class="control" id="onboarding-handle" autocomplete="off" spellcheck="false" placeholder="@yourhandle" value="${esc(store[CONFIG.X_MY_HANDLE_KEY])}" aria-describedby="handle-help"/><p class="field-hint" id="handle-help">Use the account you’re signed in to on X to see your picks in this panel too. Otherwise, open the list on X.</p></div>
      <details class="fold"${has(store, CONFIG.X_VOICE_KEY) ? " open" : ""}><summary>Your voice <span class="field-hint">optional</span></summary><div class="onboarding-fold-body"><label class="field" for="onboarding-voice">How should your replies sound?</label><textarea class="control" id="onboarding-voice" rows="3" maxlength="6000" placeholder="lowercase, short, a little dry. usually a statement.">${esc(store[CONFIG.X_VOICE_KEY])}</textarea><p class="field-hint">Describe your style or paste a reply you like. Leave it blank to start with Goobi's default.</p></div></details>
      <button class="btn primary onboarding-next" data-action="x-onboarding-focus">Save my focus</button>`;
  } else {
    body = `<p class="onboarding-intro">You’ve chosen ${jev ? "Jev for analysis and Claude for drafts" : "Claude for analysis and drafts"}${has(store, CONFIG.X_MY_HANDLE_KEY) ? ` for @${esc(String(store[CONFIG.X_MY_HANDLE_KEY]).replace(/^@/, ""))}` : ""}.</p>
      <div class="onboarding-recap"><span class="field-hint">Your focus</span><p>${esc(store[CONFIG.X_NICHE_KEY])}</p></div>
      <ol class="onboarding-walkthrough"><li><b>Check your Daily Five.</b><span>Sign in to X. Goobi starts with posts already on your feed. If few match, browse a little further and scan the page. Returning commenters get priority as your history grows.</span></li><li><b>Read a post and choose Draft.</b><span>Edit the suggestion in your own words.</span></li><li><b>Reply on X.</b><span>Choose Start typing to use the draft as a guide. Post on X yourself, then confirm in Goobi. Mark done simply checks off a pick.</span></li></ol>
      <p class="field-hint">Enabling starts paid API usage as Goobi scans posts. Pause from the Goobi dock on X.</p>
      <button class="btn primary onboarding-next" data-action="x-onboarding-finish">Enable Goobi and open Daily Five</button>`;
  }
  return `<section class="onboarding" aria-labelledby="x-onboarding-title">
    <header class="onboarding-header"><div class="row-flex gap10"><div class="sq" id="onboarding-goobi" aria-hidden="true"></div><div class="wordmark"><div class="brand">Goobi</div><div class="tagline">Optional X copilot</div></div></div><span class="pill">Step ${step + 1} of 4</span></header>
    <ol class="onboarding-progress" aria-label="Setup progress">${steps.map((label, i) => `<li${i === step ? ' aria-current="step"' : ""} class="${i < step ? "done" : ""}"><span aria-hidden="true">${i < step ? "✓" : i + 1}</span>${label}</li>`).join("")}</ol>
    <div class="setup onboarding-panel"><h1 id="x-onboarding-title" tabindex="-1">${titles[step]}</h1>${body}<p id="x-onboarding-error" class="onboarding-error" role="alert" aria-live="assertive" hidden></p></div>
    <div class="onboarding-footer">${stage !== "welcome" ? `<button class="btn" data-action="x-onboarding-back">Back</button>` : ""}<button class="act" data-action="x-onboarding-exit">Settings</button><button class="act" data-action="local-mode">Free mode</button><span class="field-hint">Progress saves after each step.</span></div>
  </section>`;
}

let saving = false;
export async function handleXOnboardingAction(action: string, root: ParentNode = document): Promise<{ handled: boolean; error?: string; completed?: boolean; launchX?: boolean }> {
  const actions = ["reopen", "back", "choose-jev", "choose-claude", "providers", "focus", "finish"].map((name) => `x-onboarding-${name}`);
  if (!actions.includes(action)) return { handled: false };
  if (saving) return { handled: true, error: "Setup is still saving." };
  const value = (id: string): string => (root.querySelector(`#${id}`) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? "";
  const checked = (id: string): boolean => (root.querySelector(`#${id}`) as HTMLInputElement | null)?.checked === true;
  const showError = (message: string) => {
    const alert = root.querySelector<HTMLElement>("#x-onboarding-error");
    if (alert) { alert.textContent = message; alert.hidden = false; alert.scrollIntoView?.({ block: "nearest" }); }
    return { handled: true, error: message };
  };
  const input: XOnboardingInput = action === "x-onboarding-providers" ? {
    anthropicKey: value("onboarding-anthropic-key"), typesafeKey: value("onboarding-typesafe-key"),
    xConsent: checked("onboarding-x-consent"), jevConsent: checked("onboarding-jev-consent"),
  } : action === "x-onboarding-focus" ? { focus: value("onboarding-focus"), handle: value("onboarding-handle"), voice: value("onboarding-voice") } : {};
  saving = true;
  try {
    const store = await chrome.storage.local.get(setupKeys);
    const result = transitionXOnboarding(store, action, input);
    if (result.error) return showError(result.error);
    if (result.patch) await chrome.storage.local.set(result.patch);
    return { handled: true, completed: result.completed, launchX: result.launchX };
  } catch {
    return showError("Could not save your setup. Please try again.");
  } finally { saving = false; }
}
