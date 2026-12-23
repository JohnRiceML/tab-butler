import { rapidKey, type ConnectionResult } from "../lib/twttr-connection";
import { parseTimelineTweets, parseUser } from "../lib/twttr";
import { CONFIG } from "../lib/config";
import { shouldShowXOnboarding } from "../lib/x-onboarding";
import { draftLinkedInComment, draftReply, generatePostIdeaRewrite, generatePostIdeas, scorePosts } from "../lib/claude-client";
import { governedFetch, readMeter, type GovResult } from "../lib/twttr-governor";
import { buildDraftContext } from "../lib/draft-context";
import { syncReplyVoice } from "./reply-voice-sync";
import { replyVoiceHint, readReplyVoice } from "../lib/reply-voice";
import { editLearning } from "../lib/edit-learning";
import { allowedTwttrPath } from "../lib/twttr-policy";
import { normalizeDailyGoals } from "../lib/daily-goals";
import { dueReminderCount } from "../lib/schedule";
import { readReplyTypingSession, replyPostUrl, replyTypingOwner, replyTypingSessionKey, sanitizeReplyTypingHandoff, REPLY_TYPING_TTL_MS, type ReplyTypingHandoff, type StoredReplyTypingSession } from "../lib/reply-typing-handoff";
import { isPersonalPostingModel, postingModelCommunityGuidance, postingModelIdeasGuidance } from "../lib/posting-analytics";
import { LI_BROKER_PROTOCOL, LI_CONSENT_VERSION, canUseLinkedInBroker, hasSupportedLinkedInSenderUrl, isSupportedLinkedInUrl, sanitizeLinkedInDraftPayload, sanitizeLinkedInScorePayload } from "../lib/linkedin-policy";
import { dismissCommentReview, markCommentPosted, normalizeCommentLog, undoLatestComment, type CommentLog, type CommentLogEntry } from "../lib/linkedin-state";
import { linkedInStrategyConfigured, linkedInStrategyPrompt, normalizeLinkedInStrategy, type LinkedInStrategyV1 } from "../lib/linkedin-strategy";
import { canUseXBroker, hasSupportedXSenderUrl, isSupportedXUrl, sanitizeXDraftPayload, sanitizeXScorePayload } from "../lib/x-policy";
import { findContributionAnchor } from "../lib/contribution-evidence";
import { selectAuthorContinuity } from "../lib/author-continuity";
import type { Message, ProductItem } from "../lib/types";

/* ---------- lifecycle ---------- */

/** Seed settings from an OPTIONAL, gitignored `goobi.local.json` bundled into dist/ by the build.
 *  Solves the unpacked-extension pain: a remove+re-add wipes chrome.storage.local, forcing every
 *  key / voice / product to be re-typed by hand. On install/startup this fills ONLY EMPTY keys —
 *  it never overwrites live in-app edits, so the side panel stays the source of truth once set.
 *  The file holds real secrets in plaintext: it is gitignored (and dist/ is too), machine-local
 *  only. Values are never logged. Template: goobi.local.example.json. */
async function seedFromLocalFile(): Promise<void> {
  let cfg: Record<string, unknown>;
  try {
    const res = await fetch(chrome.runtime.getURL("goobi.local.json"));
    if (!res.ok) return;
    cfg = (await res.json()) as Record<string, unknown>;
  } catch {
    return; // no seed bundled (or unparseable) → nothing to do
  }
  const K = CONFIG;
  const strMap: Array<[from: string, to: string]> = [
    ["anthropicKey", K.ANTHROPIC_KEY_KEY],
    ["typesafeKey", K.TYPESAFE_KEY_KEY],
    ["rapidApiKey", K.TWTTR_KEY_KEY],
    ["handle", K.X_MY_HANDLE_KEY],
    ["niche", K.X_NICHE_KEY],
    ["voice", K.X_VOICE_KEY],
    ["soul", K.X_SOUL_KEY],
    ["defaultAngle", K.X_DEFAULT_ANGLE_KEY],
    ["defaultProduct", K.X_DEFAULT_PRODUCT_KEY],
    ["premium", K.X_PREMIUM_KEY],
  ];
  const cur = await chrome.storage.local.get([...strMap.map(([, to]) => to), K.X_MY_FOLLOWERS_KEY, K.X_PRODUCTS_KEY, K.X_DAILY_GOALS_KEY, K.JEV_REVIEW_MODE_KEY, K.JEV_REVIEW_CONSENT_KEY]);
  const set: Record<string, unknown> = {};
  // A key the user removed is saved as an empty string. Only a key that was never set may be seeded.
  const removable = new Set(["anthropicKey", "typesafeKey", "rapidApiKey"]);
  for (const [from, to] of strMap) {
    const v = from === "rapidApiKey" ? rapidKey(cfg[from]) : cfg[from];
    if (typeof v === "string" && v.trim() && !(cur[to] as string | undefined) && (!removable.has(from) || cur[to] === undefined)) {
      set[to] = from === "handle" ? v.trim().replace(/^@+/, "") : v.trim();
    }
  }
  const followers = cfg["followers"];
  // Explicit local opt-in only; never undo a saved "off" preference.
  if (cur[K.JEV_REVIEW_MODE_KEY] === undefined && cfg["jevReviewMode"] === "shadow" && cfg["jevReviewConsent"] === "v1") {
    set[K.JEV_REVIEW_MODE_KEY] = "shadow";
    set[K.JEV_REVIEW_CONSENT_KEY] = "v1";
  }
  if (typeof followers === "number" && followers > 0 && !cur[K.X_MY_FOLLOWERS_KEY]) set[K.X_MY_FOLLOWERS_KEY] = Math.round(followers);
  const prods = cfg["products"];
  if (Array.isArray(prods) && !((cur[K.X_PRODUCTS_KEY] as ProductItem[] | undefined)?.length)) {
    const clean: ProductItem[] = prods
      .filter((p): p is { name: string; url?: unknown; blurb?: unknown } => !!p && typeof (p as { name?: unknown }).name === "string" && !!(p as { name: string }).name.trim())
      .map((p) => ({ name: p.name.trim(), url: typeof p.url === "string" ? p.url.trim() : "", blurb: typeof p.blurb === "string" ? p.blurb.trim() : "" }));
    if (clean.length) set[K.X_PRODUCTS_KEY] = clean;
  }
  if (cfg["dailyGoals"] && typeof cfg["dailyGoals"] === "object" && !cur[K.X_DAILY_GOALS_KEY]) set[K.X_DAILY_GOALS_KEY] = normalizeDailyGoals(cfg["dailyGoals"]);
  if (Object.keys(set).length) await chrome.storage.local.set(set);
}

chrome.runtime.onInstalled.addListener((details) => {
  // The retired tab manager scheduled a periodic idle-archive alarm; stop it on update.
  // Its stored archive data is intentionally left in place.
  void chrome.alarms.clear("tab-butler-scan");
  chrome.alarms.create(CONFIG.IDEA_REMIND_ALARM, {
    periodInMinutes: CONFIG.IDEA_REMIND_PERIOD_MIN,
  });
  void (async () => {
    await seedFromLocalFile();
    if (details.reason !== "install") return;
    const store = await chrome.storage.local.get(null);
    if (shouldShowXOnboarding(store)) {
      await chrome.tabs.create({ url: chrome.runtime.getURL("popup.html?onboarding=1") });
    }
  })().catch(() => { /* Toolbar setup remains available if the welcome tab cannot open. */ });
});
chrome.runtime.onStartup.addListener(() => void seedFromLocalFile());

/* ---------- post-idea reminders: the toolbar badge ----------
 * Count the drafts whose remind-me time has arrived and mirror the number on the
 * chrome.action badge. Badge-only by design: NO chrome.notifications (a new permission
 * = forced remove+re-add for every user), no tab opening, no composer — the in-dock
 * highlight + this count are the entire surface, and every next step is a user click.
 * Persistence is the existing X_IDEAS_KEY records; the alarm just re-reads them. */
async function refreshIdeaReminderBadge(): Promise<void> {
  try {
    const store = await chrome.storage.local.get(CONFIG.X_IDEAS_KEY);
    const n = dueReminderCount(store[CONFIG.X_IDEAS_KEY], Date.now());
    await chrome.action.setBadgeText({ text: n ? String(n) : "" });
    if (n) await chrome.action.setBadgeBackgroundColor({ color: "#e89a3c" }); // the warning amber the dock uses
  } catch { /* badge is best-effort — never let it break the worker */ }
}
void refreshIdeaReminderBadge(); // every SW wake re-syncs the badge (covers missed alarms)
chrome.storage.onChanged.addListener((changes, area) => {
  // Set/clear/ship in any tab updates the badge immediately — no waiting on the alarm.
  if (area === "local" && changes[CONFIG.X_IDEAS_KEY]) void refreshIdeaReminderBadge();
});

/* ---------- dev hot-reload (unpacked watch-mode builds ONLY) ----------
 * `npm run dev` (build.mjs --watch) writes dist/dev-reload.json with a fresh id on every
 * successful rebuild; a distributable `npm run build` DELETES that file (check-dist enforces
 * absence). So outside a dev build the first fetch 404s and this whole block stays inert —
 * no polling, no behavior change. In a dev build: poll the beacon (unpacked extensions serve
 * runtime.getURL resources from disk, so the fetch sees the new file without a reload), and on
 * a bump mark a pending flag + chrome.runtime.reload(); the FRESH worker sees the flag and
 * refreshes open X/LinkedIn tabs, replacing the orphaned content script (whose global
 * context-invalidated catch-all has already torn it down quietly). Together that removes both
 * manual dev steps: the chrome://extensions reload click AND the per-tab refresh. */
const DEV_RELOAD_URL = chrome.runtime.getURL("dev-reload.json");
async function devReloadId(): Promise<number | null> {
  try {
    const r = await fetch(`${DEV_RELOAD_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { id?: number };
    return typeof j.id === "number" ? j.id : null;
  } catch {
    return null;
  }
}
async function devHotReloadInit(): Promise<void> {
  // Finish the previous cycle first: if the old worker queued a reload, refresh social tabs now so
  // the new content script takes over. Runs before the beacon check so the flag can't strand.
  try {
    const flag = (await chrome.storage.local.get("devReloadPending")) as { devReloadPending?: boolean };
    if (flag.devReloadPending) {
      await chrome.storage.local.remove("devReloadPending");
      const tabs = await chrome.tabs.query({ url: ["https://x.com/*", "https://twitter.com/*", "https://www.linkedin.com/*"] });
      for (const t of tabs) if (t.id != null) void chrome.tabs.reload(t.id);
      console.log(`[goobi dev] hot-reloaded; refreshed ${tabs.length} X/LinkedIn tab(s)`);
    }
  } catch { /* storage/tabs unavailable — never let dev plumbing break the worker */ }
  const first = await devReloadId();
  if (first == null) return; // not a watch-mode build — stay inert forever
  let last = first;
  setInterval(() => {
    void devReloadId().then(async (id) => {
      if (id != null && id !== last) {
        last = id;
        await chrome.storage.local.set({ devReloadPending: true });
        chrome.runtime.reload();
      }
    });
  }, 1000);
}
void devHotReloadInit();

// Clicking the toolbar icon opens Goobi as a right-edge, full-height side
// panel (a drawer) instead of a small popup. Idempotent + persists across sessions.
chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => { /* older Chrome without sidePanel */ });

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CONFIG.IDEA_REMIND_ALARM) void refreshIdeaReminderBadge();
});

/* ---------- favicons ---------- */

/** Resolve product favicons from Chrome's built-in `_favicon` cache (no network,
 *  no CORS) and inline as data URLs so the content script can render them under
 *  x.com's CSP. Empty string = no favicon (content script shows a letter chip).
 *  Cached for the SW's lifetime. Requires the "favicon" permission. */
const faviconMem = new Map<string, string>();
async function fetchFavicons(hosts: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all((hosts || []).map(async (host) => {
    if (faviconMem.has(host)) { out[host] = faviconMem.get(host)!; return; }
    let data = "";
    try {
      const url = chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(`https://${host}`)}&size=64`);
      const res = await fetch(url);
      const ct = res.headers.get("content-type") || "";
      if (res.ok && ct.startsWith("image/")) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        let bin = "";
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        data = `data:${ct};base64,${btoa(bin)}`;
      }
    } catch { /* ignore — fall back to the letter chip */ }
    faviconMem.set(host, data); // cache success or negative ("") so we don't refetch a bad host
    out[host] = data;
  }));
  return out;
}

/* ---------- Twttr (RapidAPI) X-data client ---------- */

/** Call the Twttr RapidAPI endpoint. Read-only enrichment (profiles, tweets,
 *  search). The host is fixed (CONFIG.TWTTR_HOST); only the BYO key lives in
 *  storage (popup settings) and is never bundled. Routed through the governor
 *  (local safety meter + adaptive shared queue + provider headers + degradation + coalescing). */
async function twttrFetch(sender: chrome.runtime.MessageSender, path: string, query?: Record<string, string>, intent = false): Promise<GovResult> {
  const manual = intent && sender.id === chrome.runtime.id && ["popup.html", "community.html"].some(page =>
    sender.url?.split(/[?#]/)[0] === chrome.runtime.getURL(page));
  if (!manual && !supportedXSender(sender)) return { ok: false, error: "unsupported-x-sender" };
  if (!allowedTwttrPath(path)) return { ok: false, error: "endpoint-not-allowed" };
  // Re-check permission before each fallback. A lookup may still be finishing
  // when the user pauses X, revokes consent, or replaces the provider key.
  const readGate = async () => chrome.storage.local.get([
    CONFIG.X_DATA_CONSENT_KEY, CONFIG.X_COPILOT_KEY, CONFIG.X_PAUSED_KEY, CONFIG.TWTTR_KEY_KEY,
  ]);
  const permitted = (state: Record<string, unknown>) => state[CONFIG.X_DATA_CONSENT_KEY] === "v1"
    && state[CONFIG.X_COPILOT_KEY] !== false && state[CONFIG.X_PAUSED_KEY] !== true;
  const store = await readGate();
  if (!permitted(store)) return { ok: false, error: "x-disabled" };
  const raw = store[CONFIG.TWTTR_KEY_KEY];
  const current = async () => {
    const gate = await readGate();
    return permitted(gate) && gate[CONFIG.TWTTR_KEY_KEY] === raw;
  };
  const key = rapidKey(raw);
  if (!key) return { ok: false, error: raw ? "invalid-twttr-key" : "no-twttr-config" };
  const result = await governedFetch(CONFIG.TWTTR_HOST, key, path, query, intent);
  // A single-author Latest search can use the corresponding public timeline.
  // A keyword query has no such equivalent. Preserve its real error.
  const author = path === "search-v3" && query?.type === "Latest" && typeof query.query === "string"
    ? /^from:([a-z0-9_]{1,15})$/i.exec(query.query)?.[1]?.toLowerCase() : undefined;
  if (result.error !== "endpoint-disabled" || !author) return result;
  if (!await current()) return { ok: false, error: "x-disabled" };
  const lookup = await governedFetch(CONFIG.TWTTR_HOST,key,"user",{username:author},intent);
  if (!lookup.ok) return lookup;
  const user = parseUser(lookup.data);
  if (!user || user.handle.toLowerCase() !== author || !/^\d+$/.test(user.id)) return result;
  if (!await current()) return { ok: false, error: "x-disabled" };
  const posts = await governedFetch(CONFIG.TWTTR_HOST,key,"user-tweets",{user:user.id,count:"40"},intent);
  return {...posts,network:!!(result.network || lookup.network || posts.network),
    networkAttempts:(result.networkAttempts ?? 0)+(lookup.networkAttempts ?? 0)+(posts.networkAttempts ?? 0)};
}

/** Validate an optional replacement against an uncached profile, then atomically
 * replace only the RapidAPI setting. No key or provider body is returned to UI. */
async function checkTwttr(msg: Extract<Message,{type:"CHECK_TWTTR"}>, sender: chrome.runtime.MessageSender): Promise<ConnectionResult> {
  if (sender.id !== chrome.runtime.id || !["popup.html","community.html"].some(page =>
    sender.url?.split(/[?#]/)[0] === chrome.runtime.getURL(page))) return {ok:false,error:"invalid-sender"};
  const handle = replyTypingOwner(msg.username);
  if (!handle) return {ok:false,error:"invalid-handle"};
  const field = CONFIG.TWTTR_KEY_KEY;
  const old = (await chrome.storage.local.get(field))[field];
  const raw = msg.candidate === undefined ? old : msg.candidate;
  const key = rapidKey(raw);
  if (!key) return {ok:false,error:raw ? "invalid-twttr-key" : "no-twttr-config"};
  const result = await governedFetch(CONFIG.TWTTR_HOST, key, "user", { username:handle }, true);
  if (!result.ok) return {ok:false,status:result.status,error:result.error?.startsWith("budget-") ? "budget-limit" : "provider"};
  const profile = parseUser(result.data);
  let ownerId = profile?.handle.toLowerCase() === handle ? profile.id : undefined;
  if (!ownerId || !/^\d+$/.test(ownerId)) {
    // Some provider versions omit the user object. Verify authorship from a fresh
    // search instead. A previous key's cached response cannot prove access.
    const search = await governedFetch(CONFIG.TWTTR_HOST,key,"search-v3",{query:"from:"+handle,type:"Latest",count:"5"},true,true);
    if (!search.ok) return {ok:false,status:search.status,error:search.error?.startsWith("budget-") ? "budget-limit" : "provider"};
    ownerId = parseTimelineTweets(search.data).find(t=>t.author.toLowerCase()===handle && !t.isRepost && /^\d+$/.test(t.authorId ?? ""))?.authorId;
    if (!ownerId) {
      const data = search.data as Record<string,unknown> | null;
      return {ok:false,error:data?.error || data?.errors || data?.message ? "provider-data" : profile ? "bad-profile" : "empty-profile"};
    }
  }
  if ((await chrome.storage.local.get(field))[field] !== old) return {ok:false,error:"changed"};
  if (key !== old) await chrome.storage.local.set({[field]:key});
  return {ok:true,ownerId};
}

/* ---------- popup messaging ---------- */

function supportedLinkedInSender(sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id) return false;
  if (sender.tab?.id == null || (sender.frameId !== undefined && sender.frameId !== 0)) return false;
  // Chrome versions differ on whether a content-script message exposes the
  // LinkedIn document URL or the extension script URL in sender.url. The tab
  // snapshot may also briefly lag during SPA navigation. Accept either trusted
  // sender snapshot when it is an exact supported LinkedIn surface.
  const frameUrl = typeof sender.url === "string" && sender.url ? sender.url : undefined;
  const tabUrl = typeof sender.tab.url === "string" ? sender.tab.url : undefined;
  return hasSupportedLinkedInSenderUrl(frameUrl, tabUrl);
}

function supportedXSender(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && sender.tab?.id != null
    && (sender.frameId === undefined || sender.frameId === 0)
    && hasSupportedXSenderUrl(sender.url, sender.tab.url);
}

async function xBrokerProfile(sender: chrome.runtime.MessageSender, includeEdits = false): Promise<Record<string, unknown>> {
  if (!supportedXSender(sender)) throw new Error("unsupported-x-sender");
  const profile = await chrome.storage.local.get([
    CONFIG.X_DATA_CONSENT_KEY, CONFIG.X_COPILOT_KEY, CONFIG.X_PAUSED_KEY,
    CONFIG.ANTHROPIC_KEY_KEY, CONFIG.X_NICHE_KEY, CONFIG.X_VOICE_KEY,
    CONFIG.X_SOUL_KEY, CONFIG.X_MY_HANDLE_KEY, CONFIG.X_POSTING_MODEL_KEY,
    CONFIG.X_PRODUCT_KEY, CONFIG.X_PRODUCTS_KEY, CONFIG.X_MY_POSTS_KEY,
    ...(includeEdits ? [CONFIG.X_EDIT_LEARNING_KEY, CONFIG.X_REPLY_LOG_KEY, CONFIG.X_REPLY_VOICE_KEY] : []),
  ]);
  const key = profile[CONFIG.ANTHROPIC_KEY_KEY];
  if (typeof key !== "string" || !key.trim()) throw new Error("no-key");
  if (!canUseXBroker(profile[CONFIG.X_DATA_CONSENT_KEY], profile[CONFIG.X_COPILOT_KEY],
    key, profile[CONFIG.X_PAUSED_KEY])) throw new Error("x-disabled");
  return profile;
}

interface ReplyTypingOperation { generation: number; tail: Promise<void>; }
const replyTypingOperations = new Map<number, ReplyTypingOperation>();

function replyTypingOperation(tabId: number): ReplyTypingOperation {
  let operation = replyTypingOperations.get(tabId);
  if (!operation) {
    operation = { generation: 0, tail: Promise.resolve() };
    replyTypingOperations.set(tabId, operation);
  }
  return operation;
}

/** Serialize storage changes so an old cancelled write cannot erase a newer guide. */
function queueReplyTypingOperation<T>(operation: ReplyTypingOperation, work: () => Promise<T>): Promise<T> {
  const result = operation.tail.then(work);
  operation.tail = result.then(() => undefined, () => undefined);
  return result;
}

function clearReplyTypingSession(tabId: number): Promise<void> {
  const operation = replyTypingOperation(tabId);
  operation.generation++; // invalidate before awaiting a queued write or storage removal
  return queueReplyTypingOperation(operation, () => chrome.storage.session.remove(replyTypingSessionKey(tabId)));
}

/** Transport only: retain the reference through a same-tab page load. */
async function startReplyTypingSession(msg: Extract<Message, { type: "START_REPLY_TYPING" }>, sender: chrome.runtime.MessageSender): Promise<{ ok: boolean; error?: string }> {
  if (!supportedXSender(sender) || !isSupportedXUrl(sender.tab?.url)) return { ok: false, error: "unsupported-x-sender" };
  const tabId = sender.tab!.id!;
  const operation = replyTypingOperation(tabId);
  const generation = ++operation.generation;
  const cancelled = () => generation !== operation.generation;
  const profile = await xBrokerProfile(sender);
  if (cancelled()) return { ok: false, error: "typing-cancelled" };
  const session = sanitizeReplyTypingHandoff(msg.session, { postId: msg.postId, author: msg.author });
  if (!session) return { ok: false, error: "invalid-typing-session" };
  const configuredOwner = replyTypingOwner(profile[CONFIG.X_MY_HANDLE_KEY]);
  if (configuredOwner && session.ownerHandle && configuredOwner !== session.ownerHandle) return { ok: false, error: "typing-account-changed" };
  const key = replyTypingSessionKey(tabId);
  return queueReplyTypingOperation(operation, async () => {
    if (cancelled()) return { ok: false, error: "typing-cancelled" };
    const stored: StoredReplyTypingSession = { tabId, savedAt: Date.now(), session };
    await chrome.storage.session.set({ [key]: stored });
    // CLEAR may arrive while set() is in flight. Finish cleaning up this write
    // before allowing any newer START to write or issuing a navigation.
    if (cancelled()) {
      await chrome.storage.session.remove(key);
      return { ok: false, error: "typing-cancelled" };
    }
    try {
      await chrome.tabs.update(tabId, { url: replyPostUrl(session.target) });
      return cancelled() ? { ok: false, error: "typing-cancelled" } : { ok: true };
    } catch (error) {
      await chrome.storage.session.remove(key);
      return { ok: false, error: error instanceof Error ? error.message : "typing-navigation-failed" };
    }
  });
}

async function getReplyTypingSession(sender: chrome.runtime.MessageSender): Promise<{ session?: ReplyTypingHandoff }> {
  if (!supportedXSender(sender)) return {};
  const tabId = sender.tab!.id!;
  const operation = replyTypingOperation(tabId);
  const generation = operation.generation;
  const profile = await xBrokerProfile(sender);
  const key = replyTypingSessionKey(tabId);
  return queueReplyTypingOperation(operation, async () => {
    if (generation !== operation.generation) return {};
    const stored = (await chrome.storage.session.get(key))[key];
    if (generation !== operation.generation) return {};
    const session = readReplyTypingSession(stored, tabId, sender.tab?.url);
    const configuredOwner = replyTypingOwner(profile[CONFIG.X_MY_HANDLE_KEY]);
    if (session && (!configuredOwner || !session.ownerHandle || configuredOwner === session.ownerHandle)) return { session };
    // A route mismatch can be temporary while X navigates; peeking never consumes it.
    // Expired records and account mismatches have no legitimate restore path.
    if (stored && (typeof stored.savedAt !== "number" || Date.now() - stored.savedAt >= REPLY_TYPING_TTL_MS
      || (session && configuredOwner && session.ownerHandle && configuredOwner !== session.ownerHandle))) {
      await chrome.storage.session.remove(key);
    }
    return {};
  });
}

chrome.tabs.onRemoved.addListener((tabId) => {
  const cleared = clearReplyTypingSession(tabId);
  const operation = replyTypingOperations.get(tabId)!;
  const generation = operation.generation;
  void cleared.then(() => {
    if (replyTypingOperations.get(tabId) === operation && operation.generation === generation) replyTypingOperations.delete(tabId);
  }, () => { /* tab cleanup is best effort */ });
});

type CommentPlatform = "x" | "linkedin";
const commentRequests: Record<CommentPlatform, Set<AbortController>> = { x: new Set(), linkedin: new Set() };
// Goobi refreshes the own-posts cache and learned reply voice by itself. Those writes are not the
// user changing their mind, so they must not cancel a draft in progress; the next request reads them.
const commentContextKeys: Record<CommentPlatform, Set<string>> = {
  x: new Set([CONFIG.ANTHROPIC_KEY_KEY, CONFIG.TYPESAFE_KEY_KEY, CONFIG.ANALYSIS_PROVIDER_KEY, CONFIG.JEV_ANALYSIS_CONSENT_KEY, CONFIG.JEV_REVIEW_MODE_KEY, CONFIG.JEV_REVIEW_CONSENT_KEY, CONFIG.X_DATA_CONSENT_KEY, CONFIG.X_COPILOT_KEY,
    CONFIG.X_PAUSED_KEY, CONFIG.X_NICHE_KEY, CONFIG.X_VOICE_KEY, CONFIG.X_SOUL_KEY,
    CONFIG.X_MY_HANDLE_KEY, CONFIG.X_POSTING_MODEL_KEY, CONFIG.X_PRODUCT_KEY, CONFIG.X_PRODUCTS_KEY, CONFIG.X_EDIT_LEARNING_KEY]),
  linkedin: new Set([CONFIG.ANTHROPIC_KEY_KEY, CONFIG.TYPESAFE_KEY_KEY, CONFIG.ANALYSIS_PROVIDER_KEY, CONFIG.JEV_ANALYSIS_CONSENT_KEY, CONFIG.JEV_REVIEW_MODE_KEY, CONFIG.JEV_REVIEW_CONSENT_KEY, CONFIG.LI_DATA_CONSENT_KEY, CONFIG.LI_COPILOT_KEY,
    CONFIG.LI_PAUSED_KEY, CONFIG.X_NICHE_KEY, CONFIG.X_VOICE_KEY, CONFIG.X_SOUL_KEY,
    CONFIG.LI_VOICE_KEY, CONFIG.LI_STRATEGY_KEY, CONFIG.X_MY_HANDLE_KEY]),
};
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  for (const platform of ["x", "linkedin"] as const) {
    if (!Object.keys(changes).some((key) => commentContextKeys[platform].has(key))) continue;
    for (const controller of commentRequests[platform]) controller.abort(new Error("social-context-changed"));
  }
});

/** Register before reading settings, so context changes also cancel work waiting at the gate. */
async function runCommentRequest<T>(platform: CommentPlatform, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  commentRequests[platform].add(controller);
  try {
    const result = await work(controller.signal);
    if (controller.signal.aborted) throw new Error("social-context-changed");
    return result;
  } finally {
    commentRequests[platform].delete(controller);
  }
}

async function linkedInActivityAllowed(sender: chrome.runtime.MessageSender): Promise<boolean> {
  if (!supportedLinkedInSender(sender)) return false;
  const store = await chrome.storage.local.get([CONFIG.LI_DATA_CONSENT_KEY, CONFIG.LI_COPILOT_KEY]);
  return store[CONFIG.LI_DATA_CONSENT_KEY] === LI_CONSENT_VERSION && store[CONFIG.LI_COPILOT_KEY] === true;
}

async function linkedInBrokerProfile(sender: chrome.runtime.MessageSender): Promise<{
  ok: true;
  niche: string;
  voice: string;
  linkedInVoice: string;
  soul: string;
  ownPosts: unknown;
  ownHandle: unknown;
  strategy: LinkedInStrategyV1;
} | { ok: false; error: string }> {
  if (!supportedLinkedInSender(sender)) return { ok: false, error: "unsupported-linkedin-sender" };
  const store = await chrome.storage.local.get([
    CONFIG.LI_DATA_CONSENT_KEY,
    CONFIG.LI_COPILOT_KEY,
    CONFIG.LI_PAUSED_KEY,
    CONFIG.ANTHROPIC_KEY_KEY,
    CONFIG.X_NICHE_KEY,
    CONFIG.X_VOICE_KEY,
    CONFIG.LI_VOICE_KEY,
    CONFIG.LI_STRATEGY_KEY,
    CONFIG.X_SOUL_KEY,
    CONFIG.X_MY_POSTS_KEY,
    CONFIG.X_MY_HANDLE_KEY,
  ]);
  const key = store[CONFIG.ANTHROPIC_KEY_KEY];
  if (typeof key !== "string" || !key.trim()) return { ok: false, error: "no-key" };
  if (store[CONFIG.LI_PAUSED_KEY] === true || !canUseLinkedInBroker(store[CONFIG.LI_DATA_CONSENT_KEY], store[CONFIG.LI_COPILOT_KEY], key)) {
    return { ok: false, error: "linkedin-disabled" };
  }
  const niche = typeof store[CONFIG.X_NICHE_KEY] === "string" ? store[CONFIG.X_NICHE_KEY].trim() : "";
  const strategy = normalizeLinkedInStrategy(store[CONFIG.LI_STRATEGY_KEY]);
  if (!niche && !linkedInStrategyConfigured(strategy)) return { ok: false, error: "no-focus" };
  return {
    ok: true,
    niche,
    voice: typeof store[CONFIG.X_VOICE_KEY] === "string" ? store[CONFIG.X_VOICE_KEY].slice(0, 6_000) : "",
    linkedInVoice: typeof store[CONFIG.LI_VOICE_KEY] === "string" ? store[CONFIG.LI_VOICE_KEY].slice(0, 2_400) : "",
    soul: typeof store[CONFIG.X_SOUL_KEY] === "string" ? store[CONFIG.X_SOUL_KEY].slice(0, 6_000) : "",
    ownPosts: store[CONFIG.X_MY_POSTS_KEY],
    ownHandle: store[CONFIG.X_MY_HANDLE_KEY],
    strategy,
  };
}

let linkedInLogMutation: Promise<void> = Promise.resolve();

function mutateLinkedInLog<T>(mutate: (current: CommentLog) => Promise<T> | T): Promise<T> {
  const run = linkedInLogMutation.then(async () => {
    const stored = (await chrome.storage.local.get(CONFIG.LI_COMMENT_LOG_KEY))[CONFIG.LI_COMMENT_LOG_KEY];
    return mutate(normalizeCommentLog(stored));
  });
  linkedInLogMutation = run.then(() => undefined, () => undefined);
  return run;
}

const LI_POST_ID_MAX = 180;
const LI_AUTHOR_MAX = 120;
const LI_AUTHOR_KEY_MAX = 300;
const LI_PERMALINK_MAX = 2_048;

function boundedLinkedInText(value: unknown, max: number): string | null {
  if (typeof value !== "string" || value.length > max || /[\u0000-\u001F\u007F]/.test(value)) return null;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned || null;
}

/** Undefined means absent; null means present but invalid. */
function linkedInReviewPermalink(value: unknown): string | undefined | null {
  if (value === undefined) return undefined;
  const cleaned = boundedLinkedInText(value, LI_PERMALINK_MAX);
  if (!cleaned || !isSupportedLinkedInUrl(cleaned)) return null;
  const url = new URL(cleaned);
  url.search = "";
  url.hash = "";
  return url.toString();
}

function linkedInReviewMetadata(value: { postId?: unknown; author?: unknown; permalink?: unknown }): {
  postId: string;
  author: string;
  permalink?: string;
} | null {
  const postId = boundedLinkedInText(value.postId, LI_POST_ID_MAX);
  const author = boundedLinkedInText(value.author, LI_AUTHOR_MAX);
  const permalink = linkedInReviewPermalink(value.permalink);
  if (!postId || !author || permalink === null) return null;
  return permalink ? { postId, author, permalink } : { postId, author };
}

function linkedInAuthorKey(value: unknown): string | undefined | null {
  if (value === undefined) return undefined;
  const cleaned = boundedLinkedInText(value, LI_AUTHOR_KEY_MAX)?.toLowerCase();
  return cleaned && /^\/(?:in|company)\/[a-z0-9._~-]+$/i.test(cleaned) ? cleaned : null;
}

chrome.runtime.onMessage.addListener((msg: Message, sender, sendResponse) => {
  if (!msg || typeof msg !== "object" || typeof msg.type !== "string") {
    sendResponse({ error: "invalid-message" });
    return false;
  }
  (async () => {
    switch (msg.type) {
      case "OPEN_SIDE_PANEL": {
        const tabId = sender.tab?.id;
        if (tabId == null || !chrome.sidePanel?.open) { sendResponse({ ok: false }); break; }
        try { await chrome.sidePanel.open({ tabId }); sendResponse({ ok: true }); }
        catch { sendResponse({ ok: false }); }
        break;
      }
      case "LI_BROKER_STATUS":
        sendResponse({ protocol: LI_BROKER_PROTOCOL });
        break;
      case "LI_SCORE_POSTS": {
        const payload = sanitizeLinkedInScorePayload(msg);
        if (!payload) { sendResponse({ scores: [], error: "invalid-linkedin-payload" }); break; }
        try {
          const scores = await runCommentRequest("linkedin", async (signal) => {
            const profile = await linkedInBrokerProfile(sender);
            if (!profile.ok) throw new Error(profile.error);
            return scorePosts(payload.posts, profile.niche, [], "linkedin",
              linkedInStrategyPrompt(profile.strategy, profile.niche), signal);
          });
          sendResponse({ scores });
        } catch (e) {
          sendResponse({ scores: [], error: (e as Error).message });
        }
        break;
      }
      case "LI_DRAFT_COMMENT": {
        const payload = sanitizeLinkedInDraftPayload(msg);
        if (!payload) { sendResponse({ error: "invalid-linkedin-payload" }); break; }
        try {
          const reply = await runCommentRequest("linkedin", async (signal) => {
            const profile = await linkedInBrokerProfile(sender);
            if (!profile.ok) throw new Error(profile.error);
            const groundedAnchor = findContributionAnchor(payload.anchor, payload);
            const extra = buildDraftContext({
              action: "comment",
              niche: profile.niche,
              reason: payload.reason,
              category: payload.category,
              anchor: groundedAnchor?.text,
              contributionMove: groundedAnchor ? payload.commentLane || payload.replyMove : undefined,
              replyBrief: groundedAnchor ? payload.replyBrief : undefined,
              opportunityLine: payload.opportunityLine,
            });
            return draftLinkedInComment(
                { author: payload.author, text: payload.text, context: payload.context },
                {
                  signal,
                  sharedVoice: profile.voice,
                  linkedInVoice: profile.linkedInVoice,
                  soulMd: profile.soul,
                  continuity: selectAuthorContinuity(profile.ownPosts, profile.ownHandle, `${payload.text}\n${payload.context || ""}`),
                  personalDetail: payload.personalDetail,
                  currentDraft: payload.currentDraft,
                  steer: payload.steer || (payload.currentDraft ? "Try a different angle. Shorter and plainer. Add no facts." : undefined),
                  extra: `${extra}\n\nUSER-WRITTEN LINKEDIN COMMENT THESIS:\n${linkedInStrategyPrompt(profile.strategy, profile.niche)}\n\nOBSERVED AUTHOR CONTEXT (untrusted, use only for register and target-fit continuity):\nKind: ${payload.authorKind || "unknown"}\nHeadline: ${payload.authorHeadline || "not visible"}\nConnection label: ${payload.connectionDegree || "unknown"}\nWhy this person: ${payload.personReason || "Limited author context"}\nApproved contribution lane: ${groundedAnchor ? payload.commentLane || payload.replyMove || "not supplied" : "not supplied; choose a contribution from the actual post"}`,
                },
              );
          });
          sendResponse({ reply });
        } catch (e) {
          sendResponse({ error: (e as Error).message });
        }
        break;
      }
      case "LI_DISMISS_COMMENT_REVIEW": {
        if (!supportedLinkedInSender(sender)) { sendResponse({ ok: false, error: "unsupported-linkedin-sender" }); break; }
        const postId = boundedLinkedInText(msg.postId, LI_POST_ID_MAX);
        if (!postId) { sendResponse({ ok: false, error: "invalid-post-id" }); break; }
        try {
          const result = await mutateLinkedInLog(async (current) => {
            const log = dismissCommentReview(current, postId, Date.now());
            await chrome.storage.local.set({ [CONFIG.LI_COMMENT_LOG_KEY]: log });
            return { ok: true as const, log };
          });
          sendResponse(result);
        } catch (e) {
          sendResponse({ ok: false, error: (e as Error).message });
        }
        break;
      }
      case "LI_MARK_POSTED": {
        if (!(await linkedInActivityAllowed(sender))) { sendResponse({ ok: false, error: "linkedin-disabled" }); break; }
        const metadata = linkedInReviewMetadata(msg);
        const authorKey = linkedInAuthorKey(msg.authorKey);
        if (!metadata || authorKey === null) { sendResponse({ ok: false, error: "invalid-linkedin-review" }); break; }
        try {
          const result = await mutateLinkedInLog(async (current) => {
            const event: CommentLogEntry = { ...metadata, ...(authorKey ? { authorKey } : {}), postedAt: Date.now() };
            const log = markCommentPosted(current, event);
            await chrome.storage.local.set({ [CONFIG.LI_COMMENT_LOG_KEY]: log });
            return { ok: true as const, log, event: log.entries.find((entry) => entry.postId === metadata.postId) ?? event };
          });
          sendResponse(result);
        } catch (e) {
          sendResponse({ ok: false, error: (e as Error).message });
        }
        break;
      }
      case "LI_UNDO_POSTED": {
        if (!supportedLinkedInSender(sender)) { sendResponse({ ok: false, error: "unsupported-linkedin-sender" }); break; }
        const postId = boundedLinkedInText(msg.postId, LI_POST_ID_MAX);
        const postedAt = msg.postedAt;
        const author = msg.author === undefined ? undefined : boundedLinkedInText(msg.author, LI_AUTHOR_MAX);
        const permalink = linkedInReviewPermalink(msg.permalink);
        if (!postId || !Number.isSafeInteger(postedAt) || postedAt < 0 || author === null || permalink === null || (permalink !== undefined && author === undefined)) {
          sendResponse({ ok: false, error: "invalid-linkedin-undo" });
          break;
        }
        try {
          const result = await mutateLinkedInLog(async (current) => {
            const exact = current.entries.some((entry) => entry.postId === postId && entry.postedAt === postedAt);
            if (!exact) return { ok: false as const, log: current, error: "stale-undo" };
            const event = { postId, postedAt, ...(author ? { author } : {}), ...(permalink ? { permalink } : {}) };
            // `undoLatestComment` removes the exact confirmed event and, when metadata is
            // supplied, restores its in-review receipt in this same state transition/write.
            const log = undoLatestComment(current, event, Date.now());
            await chrome.storage.local.set({ [CONFIG.LI_COMMENT_LOG_KEY]: log });
            return {
              ok: true as const,
              log,
              review: author ? log.pending.find((candidate) => candidate.postId === postId) : undefined,
            };
          });
          sendResponse(result);
        } catch (e) {
          sendResponse({ ok: false, error: (e as Error).message });
        }
        break;
      }
      case "SCORE_POSTS": {
        const payload = sanitizeXScorePayload(msg);
        if (!payload) { sendResponse({ scores: [], error: "invalid-x-payload" }); break; }
        try {
          const scores = await runCommentRequest("x", async (signal) => {
            const profile = await xBrokerProfile(sender);
            const niche = (profile[CONFIG.X_NICHE_KEY] as string) || "";
            const products = (profile[CONFIG.X_PRODUCTS_KEY] as { name: string; blurb?: string }[]) || [];
            return scorePosts(payload.posts, niche, products, "x", undefined, signal);
          });
          sendResponse({ scores });
        } catch (e) {
          sendResponse({ scores: [], error: (e as Error).message });
        }
        break;
      }
      case "DRAFT_REPLY": {
        const payload = sanitizeXDraftPayload(msg);
        if (!payload) { sendResponse({ error: "invalid-x-payload" }); break; }
        try {
          const reply = await runCommentRequest("x", async (signal) => {
            const profile = await xBrokerProfile(sender, !!payload.ownerHandle);
            const groundedAnchor = findContributionAnchor(payload.anchor, payload);
            const voice = (profile[CONFIG.X_VOICE_KEY] as string) || "";
            const soul = (profile[CONFIG.X_SOUL_KEY] as string) || "";
            const sharedProducts = Array.isArray(profile[CONFIG.X_PRODUCTS_KEY])
              ? (profile[CONFIG.X_PRODUCTS_KEY] as { name?: string; url?: string; blurb?: string }[])
                  .filter((item) => item?.name?.trim())
                  .map((item) => `${item.name!.trim()}${item.blurb?.trim() ? ` — ${item.blurb.trim()}` : ""}${item.url?.trim() ? ` (${item.url.trim()})` : ""}`)
                  .join("\n")
              : "";
            const product = payload.product ?? (sharedProducts || ((profile[CONFIG.X_PRODUCT_KEY] as string) || ""));
            // Stage-1 draft context (niche + scorer rationale + author line): specificity is a ranked
            // variable in the 2026 pipeline (LLM reply grading + slop score), and these strings are
            // already known — user-message grounding stays separate from the reusable draft rules.
            const niche = (profile[CONFIG.X_NICHE_KEY] as string) || "";
            const storedModel = profile[CONFIG.X_POSTING_MODEL_KEY];
            const personalReplyLine = payload.style === "community-spark" && isPersonalPostingModel(storedModel)
              ? postingModelCommunityGuidance(storedModel, (profile[CONFIG.X_MY_HANDLE_KEY] as string) || "")
              : "";
            // No owner on older clients. Only use local edits for the signed-in ledger
            // owner, and never when the saved profile points to a different account.
            const configured = replyTypingOwner(profile[CONFIG.X_MY_HANDLE_KEY] ?? "");
            const style = payload.ownerHandle && (configured === "" || configured === payload.ownerHandle)
              && profile[CONFIG.X_EDIT_LEARNING_KEY] !== false
              ? editLearning(profile[CONFIG.X_REPLY_LOG_KEY], payload.ownerHandle).guidance : "";
            const voiceHint = payload.ownerHandle && configured === payload.ownerHandle && profile[CONFIG.X_EDIT_LEARNING_KEY] !== false
              ? replyVoiceHint(profile[CONFIG.X_REPLY_VOICE_KEY],configured) : "";
            const medianWords = voiceHint && configured ? readReplyVoice(profile[CONFIG.X_REPLY_VOICE_KEY],configured)?.medianWords : undefined;
            const explicitAsk = payload.angle === "ask";
            const statementOnly = payload.style === "community-spark" && !explicitAsk && !payload.steer?.trim();
            // Keep the grounded detail. An automatic question plan is not a user request.
            const dropAsk = statementOnly && (payload.category === "ask" ||
              [payload.reason,payload.replyBrief].some(t=>t && /[?？]|\b(?:ask|asking|question|probe|inquire)\b/i.test(t)));
            const extra = buildDraftContext({ action: "reply", niche, reason: dropAsk ? undefined : payload.reason, category: dropAsk ? undefined : payload.category, anchor: groundedAnchor?.text, replyBrief: groundedAnchor && !dropAsk ? payload.replyBrief : undefined, authorLine: payload.authorLine, threadLine: payload.threadLine, opportunityLine: payload.opportunityLine, measuredLine: personalReplyLine || undefined }) + (style ? `\n\n${style}` : "");
            const continuity = selectAuthorContinuity(profile[CONFIG.X_MY_POSTS_KEY], profile[CONFIG.X_MY_HANDLE_KEY], `${payload.text}\n${payload.context || ""}`);
            return draftReply({ author: payload.author, text: payload.text, context: payload.context }, voice, payload.angle, product, payload.steer, payload.style, extra, soul, signal, continuity, {statementOnly,explicitAsk,voiceHint,medianWords});
          });
          sendResponse({ reply });
        } catch (e) {
          sendResponse({ error: (e as Error).message });
        }
        break;
      }
      case "START_REPLY_TYPING":
        sendResponse(await startReplyTypingSession(msg, sender));
        break;
      case "GET_REPLY_TYPING_SESSION":
        sendResponse(await getReplyTypingSession(sender));
        break;
      case "CLEAR_REPLY_TYPING_SESSION":
        if (!supportedXSender(sender)) { sendResponse({ ok: false, error: "unsupported-x-sender" }); break; }
        await clearReplyTypingSession(sender.tab!.id!);
        sendResponse({ ok: true });
        break;
      case "GET_FAVICONS":
        sendResponse({ favicons: await fetchFavicons(msg.hosts) });
        break;
      case "LEARN_REPLY_VOICE": {
        const manual = sender.id === chrome.runtime.id && ["popup.html","community.html"].some(page =>
          sender.url?.split(/[?#]/)[0] === chrome.runtime.getURL(page));
        if (!manual && !supportedXSender(sender)) { sendResponse({ok:false,error:"invalid-sender"}); break; }
        try {
          const response = await syncReplyVoice(msg.username, manual);
          sendResponse(manual ? response : {ok:response.ok});
        } catch { sendResponse({ok:false,error:"provider"}); }
        break;
      }
      case "CHECK_TWTTR":
        try { sendResponse(await checkTwttr(msg, sender)); }
        catch { sendResponse({ok:false,error:"provider"}); }
        break;
      case "TWTTR_GET":
        sendResponse(await twttrFetch(sender, msg.path, msg.query, msg.intent));
        break;
      case "GET_TWTTR_METER":
        sendResponse(await readMeter());
        break;
      case "POST_IDEAS":
        try {
          const ideas = await runCommentRequest("x", async (signal) => {
            const profile = await xBrokerProfile(sender);
            const voice = (profile[CONFIG.X_VOICE_KEY] as string) || "";
            const soul = (profile[CONFIG.X_SOUL_KEY] as string) || "";
            const niche = (profile[CONFIG.X_NICHE_KEY] as string) || "";
            const storedModel = profile[CONFIG.X_POSTING_MODEL_KEY];
            const postingModelLine = isPersonalPostingModel(storedModel)
              ? postingModelIdeasGuidance(storedModel, (profile[CONFIG.X_MY_HANDLE_KEY] as string) || "")
              : "";
            return generatePostIdeas(msg.posts, voice, niche, msg.ownPosts, msg.followers, msg.shapeLine, soul, postingModelLine, signal);
          });
          sendResponse({ ideas });
        } catch (e) {
          sendResponse({ error: (e as Error).message });
        }
        break;
      case "POST_IDEA_REWRITE":
        try {
          const text = await runCommentRequest("x", async (signal) => {
            const profile = await xBrokerProfile(sender);
            const voice = (profile[CONFIG.X_VOICE_KEY] as string) || "";
            const soul = (profile[CONFIG.X_SOUL_KEY] as string) || "";
            return generatePostIdeaRewrite(msg.text, msg.steer, voice, msg.source, msg.pattern, soul, signal);
          });
          sendResponse({ text });
        } catch (e) {
          sendResponse({ error: (e as Error).message });
        }
        break;
      default:
        sendResponse({ error: "unknown message" });
    }
  })().catch((error: unknown) => {
    sendResponse({ error: error instanceof Error ? error.message : "broker-error" });
  });
  return true; // keep the channel open for the async response
});
