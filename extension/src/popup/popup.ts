import { CONFIG } from "../lib/config";
import { shouldShowXOnboarding } from "../lib/x-onboarding";
import { renderXOnboarding, handleXOnboardingAction } from "./x-onboarding";
import { archivableTabs, idleMinutes, normalizeUrl } from "../lib/heuristics";
import { recall, type RankedResult } from "../lib/claude-client";
import { REPLY_ANGLES } from "../lib/prompts";
import { replyPaceStatus, REPLY_PACE_CAUTION, REPLY_PACE_EASEOFF, type RepLevel, type ReplyPaceLane } from "../lib/reply-hygiene";
import { mountGoobi, type GoobiHandle } from "../lib/goobi";
import { parseUser, pickVoiceSamples, buildVoiceProfile } from "../lib/twttr";
import { DEFAULT_DAILY_GOALS, normalizeDailyGoals, type DailyGoals } from "../lib/daily-goals";
import { normalizeSoul, SOUL_TEMPLATE } from "../lib/soul";
import { JEV_CONSENT_VERSION, type JevObservation } from "../lib/jev-shadow";
import { activeProfileChange, declareProfileChange, invalidateProfileChange, mergeGrowthStores, PROFILE_CHANGE_MIN_OBSERVED_DAYS, PROFILE_CHANGE_VARIABLES, PROFILE_CHANGE_WINDOW_DAYS, profileChangeLabel, readProfileChange, settleProfileChanges, summarizeGrowthWindow, type GrowthStore, type ProfileChangeVariable } from "../lib/growth-loop";
import { buildOutcomeDashboard, type OutcomeDashboardVM } from "../lib/outcome-dashboard";
import { LEARN_MULT_MAX, N_MIN_OUT, type LearnReply } from "../lib/learn-stats";
import { buildPersonalPostingModel, isPersonalPostingModel, postingModelIsActive, type PersonalPostingModel, type PostingPatternStat } from "../lib/posting-analytics";
import type { AdviceResult, Message, ProductItem } from "../lib/types";
import { LI_CONSENT_VERSION } from "../lib/linkedin-policy";
import { linkedInStrategyConfigured, normalizeLinkedInStrategy, type LinkedInStrategyV1 } from "../lib/linkedin-strategy";

const IS_EXT = typeof chrome !== "undefined" && !!chrome.tabs;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;",
  );
}

/** Product icon: renders a colored letter chip immediately, then upgrades to the
 *  real favicon (Chrome's built-in `_favicon` cache — no network, no CORS) IF it
 *  loads. Never goes blank: if `_favicon` is unavailable (the "favicon" permission
 *  isn't granted yet, or the site isn't in Chrome's cache) the letter chip stays.
 *  Call hydrateProductIcons() after the rows are in the DOM. */
function productIconHTML(p?: ProductItem): string {
  const n = (p?.name || "").trim();
  const ch = (n[0] || "✦").toUpperCase();
  let h = 0; for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  const bg = n ? `hsl(${h % 360} 55% 42%)` : "#5a4a36";
  const style = `flex:0 0 auto;width:16px;height:16px;border-radius:4px;display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;color:#fff;overflow:hidden;background:${bg}`;
  let favAttr = "";
  const url = (p?.url || "").trim();
  if (url && !/^(javascript|data|blob|vbscript):/i.test(url)) {
    try {
      const norm = url.startsWith("http") ? url : `https://${url}`;
      if (new URL(norm).hostname) favAttr = ` data-fav="${esc(chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(norm)}&size=32`))}"`;
    } catch { /* no usable URL — letter chip only */ }
  }
  return `<span class="picon"${favAttr} style="${style}">${esc(ch)}</span>`;
}

/** Upgrade letter chips to real favicons wherever Chrome has one cached. Idempotent
 *  (each chip is wired at most once); on load failure the letter chip is left alone. */
function hydrateProductIcons(): void {
  document.querySelectorAll<HTMLElement>("span.picon[data-fav]").forEach((el) => {
    const fav = el.getAttribute("data-fav"); el.removeAttribute("data-fav");
    if (!fav) return;
    const img = new Image();
    img.onload = () => { el.textContent = ""; el.style.background = "transparent"; img.style.cssText = "width:16px;height:16px;object-fit:contain;display:block"; el.appendChild(img); };
    img.src = fav;
  });
}
/** One editable product row: separate Name / URL / Description fields. */
function productRow(p?: ProductItem): string {
  const ist = "width:100%;box-sizing:border-box;background:var(--row);border:.5px solid var(--line-strong);border-radius:8px;color:var(--t1);padding:7px;font-family:inherit;font-size:12px;outline:none";
  return `<div class="prodrow" style="border:.5px solid var(--line-strong);border-radius:10px;padding:8px;margin-bottom:8px">
    <div style="display:flex;gap:6px;align-items:center">
      ${productIconHTML(p)}
      <input class="pname" aria-label="Product name" placeholder="Product name" value="${esc(p?.name ?? "")}" style="${ist}"/>
      <button data-action="del-product" title="Remove product" aria-label="Remove product" style="flex:0 0 auto;background:none;border:0;color:#b6a892;font-size:14px;cursor:pointer;padding:7px">✕</button>
    </div>
    <input class="purl" aria-label="Product URL" placeholder="https://yourproduct.com (optional)" value="${esc(p?.url ?? "")}" style="${ist};margin-top:6px"/>
    <input class="pdesc" aria-label="Product description" placeholder="One-liner: what it does, who it's for" value="${esc(p?.blurb ?? "")}" style="${ist};margin-top:6px"/>
  </div>`;
}
/** Read the current product rows from the DOM (named rows only). */
function collectProducts(): ProductItem[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".prodrow")).map((r) => ({
    name: (r.querySelector(".pname") as HTMLInputElement | null)?.value.trim() || "",
    url: (r.querySelector(".purl") as HTMLInputElement | null)?.value.trim() || undefined,
    blurb: (r.querySelector(".pdesc") as HTMLInputElement | null)?.value.trim() || undefined,
  })).filter((p) => p.name);
}
/** Persist the current product rows (and clear the legacy single-product key). */
async function saveProducts(): Promise<ProductItem[]> {
  const products = collectProducts();
  await chrome.storage.local.set({ [CONFIG.X_PRODUCTS_KEY]: products });
  await chrome.storage.local.remove(CONFIG.X_PRODUCT_KEY);
  return products;
}
function idleLabel(min: number | undefined): string {
  if (min == null) return "No activity data";
  return min < 60 ? `Idle ${min}m` : `Idle ${Math.round(min / 60)}h`;
}
function gib(bytes: number): number {
  return Math.round((bytes / 1073741824) * 10) / 10;
}
/** Human data size for the Twttr budget meter ("142 MB", "1.84 GB"). */
function fmtData(bytes: number): string {
  const mb = bytes / 1048576;
  return mb < 1024 ? `${mb.toFixed(mb < 10 ? 1 : 0)} MB` : `${(mb / 1024).toFixed(2)} GB`;
}

const GROUP_HEX: Record<string, string> = {
  grey: "#5f6671", blue: "#0a84ff", red: "#ff453a", yellow: "#ffd60a",
  green: "#30d158", pink: "#ff375f", purple: "#8b5cf6", cyan: "#40c8e0", orange: "#ff9f0a",
};

const ICON: Record<string, string> = {
  layout: `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18"/></svg>`,
  search: `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>`,
  sparkles: `<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.6l1.9 5L19 9.4l-5.1 1.8L12 16l-1.9-4.8L5 9.4l5.1-1.8z"/></svg>`,
  undo: `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8a9 9 0 1 1-2 5.7"/><path d="M3 3v5h5"/></svg>`,
  archive: `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/><path d="M10 12h4"/></svg>`,
  lock: `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
};

interface GroupVM { title: string; hex: string; count: number; active: boolean; idle: number | undefined; }
interface ViewData {
  smart: boolean;
  pressure: { label: string; color: string };
  mem: { pct: number; used: number; total: number; hasData: boolean };
  idleCount: number;
  groups: GroupVM[];
  archivedCount: number;
  dedupe: boolean;
  hasKey: boolean;
  xConsent: boolean;
  xEnabled: boolean;
  liConsent: boolean;
  liEnabled: boolean;
  liActivity: { pending: number; today: number; total: number; recent: { author: string; at: number }[] };
  xNiche: string;
  xVoice: string;
  liVoice: string;
  liStrategy: LinkedInStrategyV1;
  xSoul: string;
  jev: { selected: boolean; fastAnalysis: boolean; hasKey: boolean; enabled: boolean; observations: JevObservation[] };
  dailyGoals: DailyGoals;
  products: ProductItem[];
  xDefaultAngle: string;
  xDefaultProduct: string;
  twttrKey: string;
  xMyHandle: string;
  xPremium: string;
  twttrMeter: {
    requests: number; bytes: number;
    providerRequestLimit?: number; providerRequestsRemaining?: number; providerRequestResetAt?: number; providerObservedAt?: number;
    providerRateLimit?: number; providerRateRemaining?: number; providerRateResetAt?: number;
    schedulerQueueDepth?: number; schedulerActive?: number; schedulerRatePerSecond?: number; schedulerPausedUntil?: number;
  } | null;
  replyStats: { today: number; week: number; total: number; days: { label: string; count: number; today: boolean }[] };
  safety: { level: RepLevel; label: string; repliesThisHour: number; countedReplies: number; pressure: number; warmReplies: number; resetAt?: number; accountsToday: number };
  todaySent: string[]; // snippets of today's sent replies — the playground treats
  signals: { measureDay: string; settled: number; fitN: number; backs: number; inboundN: number; inboundAgeD: number | null; ownAgeH: number | null; profileAgeD: number | null; reachN: number; heavyN: number } | null;
  growthOwner: string; // normalized handle whose growth store the popup reads ("" = not configured)
  growthStore: GrowthStore | null; // dock-collected follower/post history; null = never collected
  outcomes: OutcomeDashboardVM; // measured-outcomes dashboard (pure shaping of the reply log)
  postingModel: PersonalPostingModel | null; // aggregate-only model imported locally from the owner's X analytics CSV
}

/** Local YYYY-MM-DD — must match the content script's dayKey() so the popup reads
 *  the same per-day buckets. */
function dayKeyOf(ts: number): string {
  const d = new Date(ts); const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function computeReplyStats(daily: Record<string, number>, total: number): ViewData["replyStats"] {
  const now = Date.now(), DAY = 86_400_000, lab = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const days: { label: string; count: number; today: boolean }[] = [];
  let week = 0;
  for (let i = 6; i >= 0; i--) {
    const ts = now - i * DAY, c = daily[dayKeyOf(ts)] || 0;
    week += c;
    days.push({ label: lab[new Date(ts).getDay()], count: c, today: i === 0 });
  }
  return { today: daily[dayKeyOf(now)] || 0, week, total: total || 0, days };
}

/** LinkedIn completion is an explicit user mark, not a platform verification.
 *  Keep this receipt separate from X pace, goals, and measured outcomes. */
function computeLinkedInActivity(value: unknown): ViewData["liActivity"] {
  const rawEntries = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { entries?: unknown[] }).entries)
      ? (value as { entries: unknown[] }).entries
      : [];
  const seen = new Set<string>();
  const entries: { author: string; at: number }[] = [];
  for (const candidate of rawEntries) {
    if (!candidate || typeof candidate !== "object") continue;
    const row = candidate as { postId?: unknown; author?: unknown; postedAt?: unknown };
    const at = Number(row.postedAt);
    if (!Number.isFinite(at) || at <= 0 || Number.isNaN(new Date(at).getTime())) continue;
    const postId = typeof row.postId === "string" ? row.postId.trim() : "";
    if (postId && seen.has(postId)) continue;
    if (postId) seen.add(postId);
    const author = typeof row.author === "string" && row.author.trim() ? row.author.trim() : "LinkedIn member";
    entries.push({ author, at });
  }
  entries.sort((left, right) => right.at - left.at);
  const object = value && typeof value === "object" ? value as { total?: unknown; pending?: unknown[] } : undefined;
  const pendingIds = new Set<string>();
  for (const candidate of Array.isArray(object?.pending) ? object.pending : []) {
    if (!candidate || typeof candidate !== "object") continue;
    const row = candidate as { postId?: unknown; copiedAt?: unknown; lastCopiedAt?: unknown };
    const postId = typeof row.postId === "string" ? row.postId.trim() : "";
    const at = Number(row.lastCopiedAt ?? row.copiedAt);
    if (!postId || seen.has(postId) || pendingIds.has(postId) || !Number.isFinite(at) || at <= 0 || Number.isNaN(new Date(at).getTime())) continue;
    pendingIds.add(postId);
  }
  const declared = Number(object?.total);
  const total = Math.max(entries.length, Number.isFinite(declared) && declared > 0 ? Math.floor(declared) : 0);
  const todayKey = dayKeyOf(Date.now());
  return {
    pending: pendingIds.size,
    today: entries.filter((entry) => dayKeyOf(entry.at) === todayKey).length,
    total,
    recent: entries.slice(0, 3),
  };
}

const MOCK: ViewData = {
  smart: true,
  pressure: { label: "System pressure: Normal", color: "var(--green)" },
  mem: { pct: 79, used: 14.2, total: 18, hasData: true },
  idleCount: 14,
  groups: [
    { title: "counsel-post dev", hex: GROUP_HEX.green, count: 6, active: true, idle: 2 },
    { title: "LinkedIn research", hex: GROUP_HEX.blue, count: 9, active: false, idle: 120 },
    { title: "Stripe + billing docs", hex: GROUP_HEX.purple, count: 4, active: true, idle: 5 },
  ],
  archivedCount: 6,
  dedupe: true,
  hasKey: false,
  xConsent: false,
  xEnabled: false,
  liConsent: false,
  liEnabled: false,
  liActivity: { pending: 0, today: 0, total: 0, recent: [] },
  xNiche: "",
  xVoice: "",
  liVoice: "",
  liStrategy: normalizeLinkedInStrategy(undefined),
  xSoul: "",
  jev: { selected: false, fastAnalysis: false, hasKey: false, enabled: false, observations: [] },
  dailyGoals: DEFAULT_DAILY_GOALS,
  products: [],
  xDefaultAngle: "",
  xDefaultProduct: "",
  twttrKey: "",
  xMyHandle: "",
  xPremium: "",
  twttrMeter: { requests: 1240, bytes: 142 * 1024 * 1024, providerRequestLimit: 10_000, providerRequestsRemaining: 8_760, providerObservedAt: Date.now() },
  signals: null,
  growthOwner: "",
  growthStore: null,
  postingModel: null,
  outcomes: buildOutcomeDashboard([], Date.now()),
  replyStats: { today: 7, week: 35, total: 142, days: [
    { label: "Mo", count: 5, today: false }, { label: "Tu", count: 3, today: false },
    { label: "We", count: 8, today: false }, { label: "Th", count: 4, today: false },
    { label: "Fr", count: 6, today: false }, { label: "Sa", count: 2, today: false },
    { label: "Su", count: 7, today: true },
  ] },
  safety: { level: "healthy", label: "healthy pace", repliesThisHour: 6, countedReplies: 6, pressure: 5.4, warmReplies: 2, accountsToday: 5 },
  todaySent: ["Retention beats acquisition — the cost is already sunk", "Ship daily, measure weekly", "WhatsApp groups are underrated for GTM"],
};

function memInfo(): Promise<{ capacity: number; availableCapacity: number } | null> {
  return new Promise((res) => {
    try {
      if (!chrome.system?.memory) return res(null);
      chrome.system.memory.getInfo((i) => res(i));
    } catch {
      res(null);
    }
  });
}

async function getData(): Promise<ViewData> {
  if (!IS_EXT) return MOCK;
  const now = Date.now();
  const win = await chrome.windows.getCurrent();
  const tabs = await chrome.tabs.query({ windowId: win.id });
  const tabGroups = await chrome.tabGroups.query({ windowId: win.id });

  const groups: GroupVM[] = tabGroups.map((g) => {
    const inGroup = tabs.filter((t) => t.groupId === g.id);
    const idles = inGroup.map((t) => idleMinutes(t, now)).filter((x): x is number => x != null);
    const minIdle = idles.length ? Math.min(...idles) : undefined;
    const active = inGroup.some((t) => t.active) || (minIdle != null && minIdle < 30);
    return { title: g.title ?? "Group", hex: GROUP_HEX[g.color] ?? GROUP_HEX.grey, count: inGroup.length, active, idle: minIdle };
  });

  const m = await memInfo();
  const hasMem = !!m && m.capacity > 0;
  const mem = hasMem
    ? { pct: Math.round(((m!.capacity - m!.availableCapacity) / m!.capacity) * 100), used: gib(m!.capacity - m!.availableCapacity), total: gib(m!.capacity), hasData: true }
    : { pct: 0, used: 0, total: 0, hasData: false };
  const freePct = hasMem ? (m!.availableCapacity / m!.capacity) * 100 : 100;
  const pressure =
    freePct > 25 ? { label: "System pressure: Normal", color: "var(--green)" }
    : freePct > 12 ? { label: "System pressure: Warning", color: "var(--amber)" }
    : { label: "System pressure: High", color: "var(--red)" };

  const store = await chrome.storage.local.get([CONFIG.ARCHIVE_KEY, CONFIG.SMART_ENABLED_KEY, CONFIG.AUTO_DEDUPE_KEY, CONFIG.ANTHROPIC_KEY_KEY, CONFIG.X_COPILOT_KEY, CONFIG.X_DATA_CONSENT_KEY, CONFIG.LI_COPILOT_KEY, CONFIG.LI_DATA_CONSENT_KEY, CONFIG.LI_COMMENT_LOG_KEY, CONFIG.LI_VOICE_KEY, CONFIG.LI_STRATEGY_KEY, CONFIG.X_NICHE_KEY, CONFIG.X_VOICE_KEY, CONFIG.X_SOUL_KEY, CONFIG.X_DAILY_GOALS_KEY, CONFIG.X_PRODUCT_KEY, CONFIG.X_PRODUCTS_KEY, CONFIG.X_DEFAULT_ANGLE_KEY, CONFIG.X_DEFAULT_PRODUCT_KEY, CONFIG.TWTTR_KEY_KEY, CONFIG.X_MY_HANDLE_KEY, CONFIG.X_PREMIUM_KEY, CONFIG.X_REPLY_LOG_KEY, CONFIG.X_PACE_RESET_KEY, CONFIG.X_LEARN_STATS_KEY, CONFIG.X_LEARN_LOOP_KEY, CONFIG.X_SUPPORTERS_KEY, CONFIG.X_PROFILE_KEY, CONFIG.X_MY_POSTS_KEY, CONFIG.X_AUTHOR_REACH_KEY, CONFIG.X_HEAVY_HITTERS_KEY, CONFIG.X_POSTING_MODEL_KEY]);
  const jevStore = await chrome.storage.local.get([CONFIG.ANALYSIS_PROVIDER_KEY, CONFIG.JEV_ANALYSIS_CONSENT_KEY, CONFIG.TYPESAFE_KEY_KEY, CONFIG.JEV_REVIEW_MODE_KEY, CONFIG.JEV_REVIEW_CONSENT_KEY, CONFIG.JEV_REVIEW_LOG_KEY]);
  const productsArr = (store[CONFIG.X_PRODUCTS_KEY] as ProductItem[]) || [];
  const archive = store[CONFIG.ARCHIVE_KEY] as unknown[] | undefined;
  const rawLog = store[CONFIG.X_REPLY_LOG_KEY] as { ownerHandle?: string; daily?: Record<string, number>; total?: number; times?: number[]; sent?: { at: number; author?: string; snippet?: string; score?: number; lane?: ReplyPaceLane; outcome?: { likes?: number; replies?: number; authorReplied?: boolean; frozen?: boolean } }[] } | undefined;
  const configuredReplyOwner = String(store[CONFIG.X_MY_HANDLE_KEY] || "").trim().replace(/^@+/, "").toLowerCase();
  const storedReplyOwner = String(rawLog?.ownerHandle || "").trim().replace(/^@+/, "").toLowerCase();
  const log = !storedReplyOwner || storedReplyOwner === configuredReplyOwner ? rawLog : undefined;
  const dailySum = log?.daily ? Object.values(log.daily).reduce((a, b) => a + (b || 0), 0) : 0;
  const replyStats = computeReplyStats(log?.daily || {}, log?.total ?? dailySum);
  const laneByAt = new Map((log?.sent || []).filter((record) => record.lane).map((record) => [record.at, record.lane]));
  const pace = replyPaceStatus((log?.times || []).map((at) => ({ at, lane: laneByAt.get(at) })), now, Number(store[CONFIG.X_PACE_RESET_KEY]) || undefined);
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const sentToday = (log?.sent || []).filter((s) => s.at >= midnight.getTime());
  const accountsToday = new Set(sentToday.filter((s) => s.author).map((s) => s.author)).size;
  const todaySent = sentToday.filter((s) => s.snippet).map((s) => s.snippet as string).slice(-30);
  const safety = { ...pace, accountsToday };

  let twttrMeter: ViewData["twttrMeter"] = null;
  if (store[CONFIG.TWTTR_KEY_KEY]) {
    try { twttrMeter = await send<NonNullable<ViewData["twttrMeter"]>>({ type: "GET_TWTTR_METER" }); } catch { twttrMeter = null; }
  }

  // Profile-change experiment: read the dock-collected growth store for the configured handle.
  // Settling here freezes any window that finished while only the popup was opened.
  const growthOwner = ((store[CONFIG.X_MY_HANDLE_KEY] as string) || "").trim().replace(/^@+/, "").toLowerCase();
  let growthStore: GrowthStore | null = null;
  if (growthOwner) {
    const gkey = `${CONFIG.X_GROWTH_LOOP_KEY}:${growthOwner}`;
    const raw = (await chrome.storage.local.get(gkey))[gkey] as GrowthStore | undefined;
    if (raw?.version === 1) {
      const settled = settleProfileChanges(raw, now);
      growthStore = settled.store;
      if (settled.settled) await chrome.storage.local.set({ [gkey]: mergeGrowthStores(raw, settled.store, growthOwner, now) });
    }
  }

  return {
    smart: Boolean(store[CONFIG.SMART_ENABLED_KEY]),
    pressure,
    mem,
    idleCount: archivableTabs(tabs, now).length,
    groups,
    archivedCount: archive?.length ?? 0,
    dedupe: store[CONFIG.AUTO_DEDUPE_KEY] !== false,
    hasKey: Boolean(store[CONFIG.ANTHROPIC_KEY_KEY]),
    xConsent: store[CONFIG.X_DATA_CONSENT_KEY] === "v1",
    xEnabled: store[CONFIG.X_DATA_CONSENT_KEY] === "v1" && Boolean(store[CONFIG.ANTHROPIC_KEY_KEY]) && store[CONFIG.X_COPILOT_KEY] !== false,
    liConsent: store[CONFIG.LI_DATA_CONSENT_KEY] === LI_CONSENT_VERSION,
    liEnabled: store[CONFIG.LI_DATA_CONSENT_KEY] === LI_CONSENT_VERSION && Boolean(store[CONFIG.ANTHROPIC_KEY_KEY]) && (Boolean(String(store[CONFIG.X_NICHE_KEY] || "").trim()) || linkedInStrategyConfigured(store[CONFIG.LI_STRATEGY_KEY])) && store[CONFIG.LI_COPILOT_KEY] === true,
    liActivity: computeLinkedInActivity(store[CONFIG.LI_COMMENT_LOG_KEY]),
    xNiche: (store[CONFIG.X_NICHE_KEY] as string) || "",
    xVoice: (store[CONFIG.X_VOICE_KEY] as string) || "",
    liVoice: (store[CONFIG.LI_VOICE_KEY] as string) || "",
    liStrategy: normalizeLinkedInStrategy(store[CONFIG.LI_STRATEGY_KEY]),
    xSoul: normalizeSoul(store[CONFIG.X_SOUL_KEY]),
    jev: { selected: jevStore[CONFIG.ANALYSIS_PROVIDER_KEY] === "jev", fastAnalysis: jevStore[CONFIG.ANALYSIS_PROVIDER_KEY] === "jev" && jevStore[CONFIG.JEV_ANALYSIS_CONSENT_KEY] === "v1", hasKey: Boolean(jevStore[CONFIG.TYPESAFE_KEY_KEY]),
      enabled: jevStore[CONFIG.JEV_REVIEW_MODE_KEY] === "shadow" && jevStore[CONFIG.JEV_REVIEW_CONSENT_KEY] === JEV_CONSENT_VERSION,
      observations: Array.isArray(jevStore[CONFIG.JEV_REVIEW_LOG_KEY]) ? jevStore[CONFIG.JEV_REVIEW_LOG_KEY].slice(-50) : [] },
    dailyGoals: normalizeDailyGoals(store[CONFIG.X_DAILY_GOALS_KEY]),
    products: productsArr.length ? productsArr : (store[CONFIG.X_PRODUCT_KEY] ? [{ name: "", blurb: store[CONFIG.X_PRODUCT_KEY] as string }] : []),
    xDefaultAngle: (store[CONFIG.X_DEFAULT_ANGLE_KEY] as string) || "",
    xDefaultProduct: (store[CONFIG.X_DEFAULT_PRODUCT_KEY] as string) || "",
    twttrKey: (store[CONFIG.TWTTR_KEY_KEY] as string) || "",
    xMyHandle: (store[CONFIG.X_MY_HANDLE_KEY] as string) || "",
    xPremium: (store[CONFIG.X_PREMIUM_KEY] as string) || "",
    twttrMeter,
    replyStats,
    safety,
    todaySent,
    growthOwner,
    growthStore,
    postingModel: isPersonalPostingModel(store[CONFIG.X_POSTING_MODEL_KEY]) ? store[CONFIG.X_POSTING_MODEL_KEY] : null,
    // Stored sent-records are full SentRecords; the narrow inline type above only names the
    // fields THIS file touches directly — the dashboard lib reads the rest structurally.
    outcomes: buildOutcomeDashboard((log?.sent ?? []) as LearnReply[], now, store[CONFIG.X_LEARN_LOOP_KEY] === true),
    signals: (() => {
      // Signal health: the honest gates make panels legitimately QUIET — this makes the silence
      // inspectable (how much data each learner has, how fresh each harvest is) so "quiet" and
      // "broken" stop looking identical.
      const sent = log?.sent ?? [];
      const settled = sent.filter((r) => r.outcome?.frozen === true && (r.outcome.likes != null || r.outcome.replies != null));
      const learnS = store[CONFIG.X_LEARN_STATS_KEY] as { measureDay?: string } | undefined;
      const inboundArr = (store[CONFIG.X_SUPPORTERS_KEY] as { at: number }[] | undefined) ?? [];
      const prof = store[CONFIG.X_PROFILE_KEY] as { at?: number } | undefined;
      const own = store[CONFIG.X_MY_POSTS_KEY] as { at?: number } | undefined;
      const reach = store[CONFIG.X_AUTHOR_REACH_KEY] as Record<string, unknown> | undefined;
      const heavy = store[CONFIG.X_HEAVY_HITTERS_KEY] as { entries?: Record<string, unknown> } | undefined;
      const now = Date.now(), DAY = 86_400_000;
      const lastInbound = inboundArr.length ? Math.max(...inboundArr.map((e) => e.at)) : null;
      return {
        measureDay: learnS?.measureDay || "never",
        settled: settled.length,
        fitN: settled.filter((r) => r.score != null).length,
        backs: sent.filter((r) => r.outcome?.authorReplied).length,
        inboundN: inboundArr.length,
        inboundAgeD: lastInbound ? Math.round((now - lastInbound) / DAY) : null,
        ownAgeH: own?.at ? Math.round((now - own.at) / 3_600_000) : null,
        profileAgeD: prof?.at ? Math.round((now - prof.at) / DAY) : null,
        reachN: reach ? Object.keys(reach).length : 0,
        heavyN: heavy?.entries ? Object.keys(heavy.entries).length : 0,
      };
    })(),
  };
}

/** "Replies sent" showcase — totals + a 7-day trend. Pure read of the per-day
 *  tally (no API). The "what's working" panel comes once the measure pass lands. */
function replyShowcaseHTML(s: ViewData["replyStats"]): string {
  const max = Math.max(1, ...s.days.map((d) => d.count));
  const bars = s.days.map((d) => {
    const h = Math.max(2, Math.round((d.count / max) * 52));
    const fill = d.count ? (d.today ? "var(--green)" : "var(--brand)") : "var(--line-strong)";
    return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">
      <div title="${d.count} on ${esc(d.label)}" style="width:100%;height:${h}px;background:${fill};border-radius:3px 3px 0 0"></div>
      <div style="font-size:11px;color:${d.today ? "var(--green)" : "var(--t3)"}">${esc(d.label)}</div>
    </div>`;
  }).join("");
  const tile = (n: number, l: string) =>
    `<div style="flex:1;background:var(--row);border-radius:9px;padding:9px 10px">
      <div style="font-size:21px;font-weight:500;line-height:1">${n}</div>
      <div style="font-size:10.5px;color:var(--t3);margin-top:3px">${l}</div></div>`;
  const hint = s.total ? "" : `<div class="dim" style="font-size:10.5px;margin-top:8px">Draft a reply, post it on X, then confirm it in Goobi — your count starts there.</div>`;
  return `<div class="li" style="display:block">
    <div class="name" style="margin-bottom:8px">Replies sent <span class="dim" style="font-weight:400">— how the copilot is helping</span></div>
    <div style="display:flex;gap:8px">${tile(s.today, "today")}${tile(s.week, "this week")}${tile(s.total, "all time")}</div>
    <div style="display:flex;align-items:flex-end;gap:7px;height:64px;margin-top:10px">${bars}</div>
    ${hint}
  </div>`;
}

/** "Account safety" — surfaces the reputation/anti-spam protection so it's a
 *  visible feature, not silent plumbing. Reads the same numbers the nudges use. */
/** "Signal health" — why the honest panels are quiet, in numbers: each learner's data volume,
 *  each harvest's freshness, and the distance to the gates that unlock measured claims. */
function signalHealthHTML(g: ViewData["signals"]): string {
  if (!g) return "";
  const row = (k: string, v: string, hint: string) => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;padding:2px 0" title="${k}"><span class="dim">${k}</span><span style="color:var(--t1);text-align:right">${v}${hint ? ` <span class="dim">${hint}</span>` : ""}</span></div>`;
  const today = dayKeyOf(Date.now());
  return `<div class="li" style="display:block">
    <div class="name" style="margin-bottom:4px">Signal health <span class="dim" style="font-weight:400">— why quiet panels are quiet</span></div>
    ${row("Outcome measure pass", g.measureDay === today ? "ran today ✓" : g.measureDay === "never" ? "never" : g.measureDay, g.measureDay === "never" ? "(needs the RapidAPI key + a dock open)" : "")}
    ${row("Settled reply outcomes", String(g.settled), `(fit-alignment check unlocks at 12 — ${Math.min(g.fitN, 12)}/12)`)}
    ${row("↩ Engaged-back credits", String(g.backs), g.inboundN ? "" : "(visit /notifications to feed this)")}
    ${row("Notifications harvest", g.inboundN ? `${g.inboundN} events` : "empty", g.inboundAgeD != null ? `(last ${g.inboundAgeD === 0 ? "today" : `${g.inboundAgeD}d ago`})` : "(visit your notifications page)")}
    ${row("Own-posts cache", g.ownAgeH != null ? `${g.ownAgeH}h old` : "empty", g.ownAgeH == null ? "(open the dock on x.com)" : "")}
    ${row("Profile-coach harvest", g.profileAgeD != null ? `${g.profileAgeD === 0 ? "today" : `${g.profileAgeD}d ago`}` : "never", g.profileAgeD == null ? "(visit your own profile once)" : "")}
    ${row("Coverage caches", `${g.reachN} authors · ${g.heavyN} heavy hitters`, "")}
    <div class="dim" style="font-size:10px;margin-top:5px">Every learner stays silent below its min-N gate rather than guessing — these numbers are the distance to each gate.</div>
  </div>`;
}

/** Profile-change experiment — a METHOD, never a number. Single-subject: the user declares the
 *  ONE variable they changed (bio / pin / banner / name); Goobi compares the 14 days before and
 *  after from its own dock-collected snapshots. No external benchmark exists for bio→follow (the
 *  circulating figures aren't backed by real experiments), so the account's own labeled data is
 *  the only honest source — below the observation gate the panel says "collecting", never guesses. */
function profileExperimentHTML(d: ViewData): string {
  const DAY = 86_400_000, now = Date.now();
  const method = `<div class="dim" style="font-size:10.5px;line-height:1.45;margin-bottom:8px">Change ONE thing, log it, and Goobi compares followers/day across the ${PROFILE_CHANGE_WINDOW_DAYS} days before and after — from its own logged data, labeled ✓ measured. One uncontrolled variable: the result is a read, not causation, and there is no “good” target number to hit.</div>`;
  const shell = (inner: string) => `<div class="li" style="display:block"><div class="name" style="margin-bottom:4px">Profile-change experiment</div>${method}${inner}</div>`;
  if (!d.growthOwner) return shell(`<div class="dim" style="font-size:11px">Set your X handle (in “X data features”) so Goobi knows which account's growth history to read.</div>`);
  const store = d.growthStore;
  if (!store) return shell(`<div class="dim" style="font-size:11px">No growth history for @${esc(d.growthOwner)} yet — open Goobi's dock on x.com so daily follower snapshots start logging. The baseline builds from there.</div>`);
  const active = activeProfileChange(store);
  let body: string;
  if (active) {
    const read = readProfileChange(store, active, now);
    const when = new Date(active.changedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const lines = read.lines.map((l) => `<div style="font-size:11.5px;color:var(--t1);margin-top:4px">${esc(l)}</div>`).join("");
    const caveats = read.caveats.map((c) => `<div class="dim" style="font-size:10.5px;margin-top:4px">${esc(c)}</div>`).join("");
    body = `<div style="border:.5px solid var(--line-strong);border-radius:10px;padding:9px 10px;margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><span style="font-size:12px;font-weight:500;color:var(--t1)">${esc(profileChangeLabel(active.variable))} · changed ${esc(when)}</span><span class="dim" style="font-size:10.5px">${esc(read.state)}</span></div>
      <div style="font-size:11.5px;color:var(--t1);margin-top:5px">${esc(read.headline)}</div>
      ${lines}${caveats}
      <button class="act danger" data-action="gx-invalidate" data-id="${esc(active.id)}" style="margin-top:7px;padding-left:0">I changed something else too — void this read</button>
    </div>`;
  } else {
    const baseline = summarizeGrowthWindow(store, now - PROFILE_CHANGE_WINDOW_DAYS * DAY, now - 1);
    const enough = baseline.observedDays >= PROFILE_CHANGE_MIN_OBSERVED_DAYS;
    const today = dayKeyOf(now);
    body = `<div style="border:.5px solid var(--line-strong);border-radius:10px;padding:9px 10px;margin-bottom:8px">
      <div class="dim" style="font-size:10.5px">Baseline on hand: <b style="color:var(--t1)">${baseline.observedDays} of ${PROFILE_CHANGE_WINDOW_DAYS}</b> days observed ✓ measured (a clean read needs ≥${PROFILE_CHANGE_MIN_OBSERVED_DAYS} on each side)${enough ? "" : " — keep the dock open daily before changing anything, or the read will say exactly that"}.</div>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
        <label class="sr-only" for="gxvar">Variable changed</label>
        <select class="control" id="gxvar" style="flex:1;min-width:118px">${PROFILE_CHANGE_VARIABLES.map((v) => `<option value="${v.id}">${esc(v.label)}</option>`).join("")}</select>
        <label class="sr-only" for="gxdate">Date of the change</label>
        <input class="control" id="gxdate" type="date" value="${today}" max="${today}" style="flex:1;min-width:118px"/>
        <button class="btn" data-action="gx-declare">Log the change</button>
      </div>
    </div>`;
  }
  const history = (store.profileChanges ?? []).filter((p) => p.status !== "active").slice(0, 2);
  const hist = history.map((p) => {
    const read = p.outcome ?? readProfileChange(store, p, now);
    const when = new Date(p.changedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return `<div class="dim" style="font-size:10.5px;margin-top:4px" title="${esc([...read.lines, ...read.caveats].join(" · "))}">${esc(profileChangeLabel(p.variable))} · ${esc(when)} — ${esc(read.state === "read" ? read.lines[0] ?? read.headline : read.headline)}</div>`;
  }).join("");
  return shell(body + hist);
}

/** "Measured outcomes" — the per-angle / per-account / timing reads the learning loop already
 *  computes, made visible. Rendering only: every number and every gate comes from
 *  outcome-dashboard.ts (which inherits learn-stats' min-N constants). Labeling contract:
 *  ✓ = measured from this account's own logged replies; ✦ = effort-only (where you invest),
 *  never a payoff claim. Below a gate a row doesn't render — the "still learning" state
 *  names exactly what's missing instead of guessing. */
function measuredOutcomesHTML(vm: ViewData["outcomes"]): string {
  const angleLabel = (id: string) => REPLY_ANGLES.find((a) => a.id === id)?.label ?? id;
  const sourceLabel = (id: string) => ({ feed: "Timeline", search: "Niche search", target: "Saved targets", "fresh-reach": "Fresh Reach" } as Record<string, string>)[id] ?? id;
  const laneLabel = (id: string) => ({ inbound: "Warm inbound", continue: "Keep it going", community: "Build community", discovery: "Earn reach" } as Record<string, string>)[id] ?? id;
  const signed = (p: number) => `${p >= 0 ? "+" : ""}${p}%`;
  const row = (left: string, right: string, title = "") =>
    `<div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;padding:2px 0"${title ? ` title="${esc(title)}"` : ""}><span class="dim">${left}</span><span style="color:var(--t1);text-align:right">${right}</span></div>`;
  const head = (t: string) => `<div style="font-size:10px;color:var(--t3);margin:8px 0 2px;text-transform:uppercase;letter-spacing:.05em">${t}</div>`;
  const missingRows = vm.missing.map((s) => `<div class="dim" style="font-size:10.5px;padding:2px 0">· ${esc(s)}</div>`).join("");
  const verLine = `<div class="dim" style="font-size:10.5px;margin-top:5px">${vm.verification.confirmed} of ${vm.verification.attempted} logged replies confirmed on X${vm.verification.pending ? ` · ${vm.verification.pending} pending match` : ""}.</div>`;
  const shell = (inner: string) => `<div class="li" style="display:block">
    <div class="name" style="margin-bottom:4px">Measured outcomes <span class="dim" style="font-weight:400">— what your own results say</span></div>${inner}
    <div class="dim" style="font-size:10px;margin-top:6px">Correlation, not causation — measured on your own replies.</div>
  </div>`;
  if (vm.state === "learning") {
    return shell(`<div style="font-size:11.5px;color:var(--t1)">Still learning — nothing measured to show yet. What's missing:</div>${missingRows}${verLine}`);
  }
  const parts: string[] = [];
  // Fit check first — it says whether the scoring these reads rest on is real for THIS account.
  const fit = vm.fit;
  if (fit.kind === "measured") {
    parts.push(head("Fit check"));
    parts.push(`<div style="font-size:11px;color:var(--t1)">Baseline priority ↔ reach-normalized engagement ${fit.rho >= 0.2 ? "aligned" : "did not reliably align"}: ρ=${fit.rho.toFixed(2)} over ${fit.n} settled replies ✓</div>`);
    if (fit.viewRho != null) parts.push(`<div style="font-size:11px;color:var(--t1);margin-top:3px">Baseline priority ↔ X-reported reply views ${fit.viewRho >= 0.2 ? "aligned" : "did not reliably align"}: ρ=${fit.viewRho.toFixed(2)} over ${fit.viewN} settled replies ✓</div>`);
    const tiltCopy = fit.tilting
      ? `Measured account results now gently tilt opportunity ranking (clamped ±${Math.round((LEARN_MULT_MAX - 1) * 100)}%).`
      : !fit.learningEnabled
        ? fit.tiltEligible
          ? "Ranking stays untouched — the measured tilt gate is met, but the experimental learning switch remains off pending the real-data backtest."
          : "Ranking stays untouched — the experimental learning switch is off, and the measured tilt gate is not met yet."
        : "Ranking stays untouched — learning is enabled, but the measured fit gate is not met.";
    parts.push(`<div class="dim" style="font-size:10px;margin-top:2px">${tiltCopy}</div>`);
  }
  if (vm.angles.length) {
    parts.push(head("By angle"));
    for (const a of vm.angles) parts.push(row(`${esc(angleLabel(a.angle))}${a.best ? " ★" : ""}`, `${signed(a.relPct)} vs your mean · n=${a.n} ✓`, a.best ? "Clearly above your average, post-shrinkage — the measured-best angle" : "Reach-normalized engagement vs your own measured mean"));
  }
  if (vm.sources.length) {
    parts.push(head("By discovery source"));
    for (const c of vm.sources) parts.push(row(esc(sourceLabel(c.key)), `${signed(c.relPct)} vs your mean · n=${c.n} ✓`, "Settled, reach-normalized reply engagement. Diagnostic only; this does not change ranking."));
  }
  if (vm.lanes.length) {
    parts.push(head("By recommendation lane"));
    for (const c of vm.lanes) parts.push(row(esc(laneLabel(c.key)), `${signed(c.relPct)} vs your mean · n=${c.n} ✓`, "Settled, reach-normalized reply engagement. Diagnostic only; this does not change ranking."));
  }
  if (vm.accountsTop.length) {
    parts.push(head("By account"));
    const acctRow = (a: (typeof vm.accountsTop)[number], prefix = "") => a.tier === "measured" && a.relPct != null
      ? row(`${prefix}@${esc(a.handle)}`, `${signed(a.relPct)} vs your mean · ${a.nOut} outcomes ✓`, `confidence ${a.confidence}/3 · ${a.backs} engaged you back · ${a.n} replies logged`)
      : row(`${prefix}@${esc(a.handle)}`, `where you invest · ${a.n} replies ✦`, `Effort only — no measured payoff claim until ${a.nOut}/${N_MIN_OUT} settled outcomes exist. Confidence ${a.confidence}/3.`);
    for (const a of vm.accountsTop) parts.push(acctRow(a));
    if (vm.accountBottom) parts.push(acctRow(vm.accountBottom, "lowest: "));
  }
  if (vm.timing.length) {
    parts.push(head("By post age at reply time"));
    for (const t of vm.timing) parts.push(row(esc(t.label), `${t.relPct != null ? `${signed(t.relPct)} · ` : ""}n=${t.n} ✓`));
    if (vm.ageGradient) parts.push(`<div class="dim" style="font-size:10px;margin-top:2px">Fresh (&lt;15m) earned ${vm.ageGradient.ratio.toFixed(1)}× stale (&gt;1h) — n=${vm.ageGradient.freshN} vs ${vm.ageGradient.staleN} ✓</div>`);
  }
  if (vm.missing.length) {
    parts.push(head("Still locked"));
    parts.push(missingRows);
  }
  parts.push(verLine);
  return shell(parts.join(""));
}

function accountSafetyHTML(s: ViewData["safety"]): string {
  const HEX: Record<RepLevel, string> = { healthy: "#4fae6a", caution: "#e89a3c", easeoff: "#d6604a" };
  const CAP: Record<RepLevel, string> = { healthy: "Healthy", caution: "Caution", easeoff: "Ease off" };
  const SUB: Record<RepLevel, string> = {
    healthy: "Adaptive pressure is clear. Warm conversations count less and older activity fades gradually.",
    caution: "Adaptive pace pressure is building — slow down and favor warm conversations.",
    easeoff: "Adaptive pace pressure is high — it will decay with time; take a break or reset Goobi's local baseline.",
  };
  const c = HEX[s.level];
  const pacePct = Math.min(100, Math.round((s.pressure / REPLY_PACE_EASEOFF) * 100));
  const cautionPct = Math.round((REPLY_PACE_CAUTION / REPLY_PACE_EASEOFF) * 100);
  const resetAge = s.resetAt ? Math.max(0, Math.floor((Date.now() - s.resetAt) / 60_000)) : undefined;
  // Emoji glyphs (no icon font is bundled, so Tabler <i class="ti …"> rendered as tofu).
  const row = (icon: string, color: string, title: string, detail: string, extra = "") =>
    `<div style="display:flex;align-items:flex-start;gap:10px;padding:9px 0;border-top:.5px solid var(--line)">
      <span style="flex:0 0 auto;width:24px;height:24px;border-radius:6px;background:${color}24;display:inline-flex;align-items:center;justify-content:center;font-size:13px" aria-hidden="true">${icon}</span>
      <div style="flex:1"><div style="font-size:12px;font-weight:500;color:var(--t1)">${title}</div><div style="font-size:10.5px;color:var(--t3);margin-top:2px;line-height:1.35">${detail}</div>${extra}</div>
    </div>`;
  const bar = `<div style="height:5px;border-radius:3px;background:var(--row);margin-top:6px;position:relative;overflow:hidden">
    <div style="height:100%;width:${pacePct}%;background:${c};border-radius:3px"></div>
    <div style="position:absolute;top:-2px;bottom:-2px;left:${cautionPct}%;width:1.5px;background:var(--t3)" title="Goobi's local caution line (${REPLY_PACE_CAUTION} pressure)"></div></div>`;
  return `<div class="li" style="display:block">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px">
      <div class="name">Account safety</div>
      <div style="display:flex;align-items:center;gap:6px">${s.repliesThisHour || s.resetAt ? `<button class="act" data-action="reset-pace" title="Reset only Goobi's local adaptive pressure. Reply history, duplicate checks, daily progress, and X limits stay unchanged.">↺ Reset meter</button>` : ""}<span style="font-size:10.5px;font-weight:500;color:${c};background:${c}24;padding:3px 9px;border-radius:999px">● ${CAP[s.level]}</span></div>
    </div>
    <div style="font-size:10.5px;color:var(--t3);line-height:1.4">${SUB[s.level]}</div>
    ${row("⏱️", c, "Adaptive reply pace", `${s.pressure.toFixed(1)}/${REPLY_PACE_EASEOFF} pressure from ${s.countedReplies} counted · ${s.repliesThisHour} recorded in the last hour${s.warmReplies ? ` · ${s.warmReplies} warm` : ""}. Full weight for 15m, then gradual decay.`, bar)}
    ${s.resetAt ? row("↺", "#c68a4e", "Local baseline reset", `${resetAge}m ago · earlier replies remain in history but no longer drive Goobi's meter. This does not reset X activity, limits, or enforcement.`) : ""}
    ${row("👥", "#4fae6a", "Spread across accounts", `${s.accountsToday} different ${s.accountsToday === 1 ? "account" : "accounts"} today, not hammering one thread`)}
    ${row("✅", "#4fae6a", "Keep replies relevant", "Review the context, use a civil tone, and avoid repetitive replies. These are local guides, not guarantees about X enforcement.")}
    ${row("🖐️", "#c68a4e", "You stay in control", "Type your reply in X with Goobi's reference, then review and post yourself. Goobi never clicks Reply, fills the composer, or submits. Manual typing does not guarantee X will not flag a reply.")}
  </div>`;
}

/* ---------- render ---------- */

function ring(pct: number): string {
  const C = 2 * Math.PI * 42;
  const off = C * (1 - pct / 100);
  const color = pct > 85 ? "var(--red)" : pct > 65 ? "var(--amber)" : "var(--blue)";
  return `<div class="ring"><svg width="92" height="92" viewBox="0 0 92 92" aria-hidden="true">
    <circle cx="46" cy="46" r="42" fill="none" stroke="#262b35" stroke-width="7"/>
    <circle cx="46" cy="46" r="42" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round"
      stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 46 46)"/>
  </svg><div class="pct"><b>${pct}%</b><span>used</span></div></div>`;
}

function memCard(d: ViewData): string {
  const left = d.mem.hasData ? ring(d.mem.pct) : `<div class="ring"><div class="pct"><b>—</b><span>mem</span></div></div>`;
  const headRight = d.mem.hasData ? `<div class="dim">${d.mem.used} / ${d.mem.total} GB</div>` : "";
  const free = d.mem.hasData ? Math.round((d.mem.total - d.mem.used) * 10) / 10 : 0;
  const legend = d.mem.hasData
    ? `<div class="legend"><span><span class="dot" style="background:var(--blue)"></span>${d.mem.used} GB used</span><span><span class="dot" style="background:#3a3f4a"></span>${free} GB free</span></div>`
    : `<div class="legend"><span class="dim">Add the system.memory permission to show this.</span></div>`;
  return `<div class="card"><div class="mem">${left}
    <div class="grow mem-meta"><div class="row-flex between"><div class="big">System memory</div>${headRight}</div>${legend}</div>
  </div></div>`;
}

function groupRow(g: GroupVM): string {
  const active = `<span class="status" style="color:var(--green)"><span class="dot" style="background:var(--green)"></span>Active</span>`;
  const idle = g.idle == null
    ? `<span class="status muted">No activity data</span>`
    : `<span class="status" style="color:var(--amber)">${esc(idleLabel(g.idle))}</span>`;
  return `<div class="li"><div class="sq" style="background:${g.hex}">${ICON.layout}</div>
    <div class="grow"><div class="name trunc">${esc(g.title)}</div><div class="sub">${g.count} tabs</div></div>
    ${g.active ? active : idle}</div>`;
}

function keyRow(d: ViewData): string {
  if (d.hasKey) {
    return `<div class="li"><div class="grow"><div class="name">Anthropic key</div><div class="sub">✓ stored locally · calls Anthropic directly</div></div><button class="act danger" data-action="clear-key">Remove</button></div>`;
  }
  return `<div class="li" style="display:block"><label class="field" for="keyinput">Anthropic key <span class="field-hint">— required for Smart</span></label>
    <div class="input-action"><input class="control" id="keyinput" type="password" placeholder="sk-ant-..." autocomplete="off"/><button class="btn" data-action="save-key">Save</button></div></div>`;
}

let expanded = false;
type PanelTab = "tabs" | "x";
// The X copilot is the product today; the tab manager remains available as the
// secondary surface. Starting on Tabs made the first-run path contradict that.
let activeTab: PanelTab = "x";
let playground = false;                 // Goobi's playground screen (click the mascot to open)
let pgGoobi: GoobiHandle | null = null; // the big playground Goobi
let pgTotal = 0;                        // treats to feed = replies sent today
let postingImportState: { kind: "loading" | "error"; message: string } | null = null;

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

function postingPattern(model: PersonalPostingModel, id: string): PostingPatternStat | undefined {
  return model.patterns.find((pattern) => pattern.id === id);
}

function postingImportStateHTML(): string {
  if (!postingImportState) return "";
  const role = postingImportState.kind === "error" ? "alert" : "status";
  return `<div class="model-import-state ${postingImportState.kind}" role="${role}">${postingImportState.kind === "loading" ? `<span class="spin" aria-hidden="true"></span>` : ""}<span>${esc(postingImportState.message)}</span></div>`;
}

/** A compact evidence receipt: what was imported, what cleared the sample gate, and where it is used. */
function personalPostingModelHTML(d: ViewData): string {
  const model = d.postingModel;
  const active = postingModelIsActive(model, d.xMyHandle);
  const chooser = `<input class="sr-only" id="xanalyticscsv" type="file" accept=".csv,text/csv" aria-describedby="xanalyticshelp"/><button class="btn${model ? "" : " primary"}" data-action="choose-posting-csv" ${postingImportState?.kind === "loading" ? "disabled" : ""}>${postingImportState?.kind === "loading" ? "Reading locally…" : model ? "Replace CSV" : "Choose X analytics CSV"}</button>`;
  if (!model) return `<div class="li" style="display:block">
    <div class="posting-receipt" aria-label="Personal posting model status">
      <div class="receipt-step"><span>Imported</span><b>Waiting for CSV</b></div>
      <div class="receipt-arrow" aria-hidden="true">→</div>
      <div class="receipt-step"><span>Learned</span><b>Sample-gated patterns</b></div>
      <div class="receipt-arrow" aria-hidden="true">→</div>
      <div class="receipt-step"><span>Applied</span><b>Ideas + Spark</b></div>
    </div>
    <div class="dim" id="xanalyticshelp" style="font-size:10.5px;line-height:1.5;margin:9px 0">Export Account analytics → Content from X, then import the CSV here. Goobi stores only aggregate counts and rates in Chrome local storage. Those aggregates go to Claude only when you click Ideas or draft with Community Spark enabled (the default; it can be turned off in the draft panel); raw rows are never saved or uploaded.</div>
    ${chooser}${postingImportStateHTML()}
  </div>`;

  const patterns = model.recommendations.patterns.map((id) => postingPattern(model, id)).filter((item): item is PostingPatternStat => !!item);
  const learned = patterns.length ? patterns.map((item) => item.label).join(" + ") : "No structure cleared the gate";
  const dateRange = model.range.from && model.range.to ? `${model.range.from} → ${model.range.to}` : "date range unavailable";
  const mismatch = !active ? `<div class="model-warning">Paused: this model belongs to @${esc(model.ownerHandle)}, but the saved handle is ${d.xMyHandle ? `@${esc(d.xMyHandle.replace(/^@+/, ""))}` : "empty"}. Save the matching handle or replace the CSV.</div>` : "";
  const chips = patterns.map((item) => `<span class="model-chip" title="${item.posts} posts · ${item.followsPer1k.toFixed(1)} follows per 1K impressions · ${item.confidence} correlation">${esc(item.label)} · ${item.confidence}</span>`).join("");
  return `<div class="li" style="display:block">
    <div class="posting-receipt${active ? " ready" : " paused"}" aria-label="Personal posting model status">
      <div class="receipt-step"><span>Imported</span><b>${model.rows.toLocaleString()} rows</b></div>
      <div class="receipt-arrow" aria-hidden="true">→</div>
      <div class="receipt-step"><span>Learned</span><b>${esc(learned)}</b></div>
      <div class="receipt-arrow" aria-hidden="true">→</div>
      <div class="receipt-step"><span>Applied</span><b>${active ? "Ideas + Spark" : "Paused"}</b></div>
    </div>
    ${mismatch}
    <div class="model-chips">${chips || `<span class="model-chip muted">Exploratory only</span>`}</div>
    <div class="model-facts">
      <span><b>${model.originals.posts}</b> originals</span><span><b>${model.replies.posts}</b> replies</span><span><b>${model.originals.impressions.toLocaleString()}</b> original impressions</span>
    </div>
    <div class="dim" id="xanalyticshelp" style="font-size:10.5px;line-height:1.5;margin-top:7px">@${esc(model.ownerHandle)} · ${dateRange}. ${model.recommendations.originalLength ? `Original prior: ${model.recommendations.originalLength} characters. ` : ""}${model.recommendations.replyLength ? `Community Spark prior: ${model.recommendations.replyLength}. ` : ""}Historical correlation only. Raw rows were discarded; these aggregates go to Claude only for Ideas or drafts with Community Spark enabled.</div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap">${chooser}<button class="act danger" data-action="clear-posting-model">Clear model</button></div>${postingImportStateHTML()}
  </div>`;
}

function linkedInActivityTime(at: number): string {
  const date = new Date(at);
  const today = new Date();
  if (dayKeyOf(at) === dayKeyOf(today.getTime())) {
    return `Today, ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  }
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (dayKeyOf(at) === dayKeyOf(yesterday.getTime())) {
    return `Yesterday, ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** A local LinkedIn receipt only. It deliberately makes no platform-verification claim. */
function linkedInActivityHTML(activity: ViewData["liActivity"]): string {
  const recent = activity.recent.length
    ? `<div style="margin-top:8px" aria-label="Recent LinkedIn comments">${activity.recent.map((entry) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:3px 0;font-size:10.5px"><span class="trunc" style="color:var(--t1)">${esc(entry.author)}</span><time class="dim" datetime="${new Date(entry.at).toISOString()}" style="white-space:nowrap">${esc(linkedInActivityTime(entry.at))}</time></div>`).join("")}</div>`
    : `<div class="dim" style="font-size:10.5px;margin-top:8px">No LinkedIn comments recorded yet.</div>`;
  return `<div style="margin-top:10px;border:.5px solid rgba(67,137,202,.3);border-radius:10px;padding:9px 10px;background:rgba(7,18,31,.25)" aria-label="LinkedIn activity receipt">
    <div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px">
      <span class="name" style="font-size:11.5px">LinkedIn activity receipt</span>
      <span class="field-hint">local receipt · not platform verified</span>
    </div>
    <div style="display:flex;gap:8px;margin-top:8px">
      <div style="flex:1;background:var(--row);border-radius:8px;padding:7px 8px"><b style="font-size:17px;color:var(--t1)">${activity.pending}</b><div class="dim" style="font-size:9.5px;margin-top:2px">in review</div></div>
      <div style="flex:1;background:var(--row);border-radius:8px;padding:7px 8px"><b style="font-size:17px;color:var(--t1)">${activity.today}</b><div class="dim" style="font-size:9.5px;margin-top:2px">commented today</div></div>
      <div style="flex:1;background:var(--row);border-radius:8px;padding:7px 8px"><b style="font-size:17px;color:var(--t1)">${activity.total}</b><div class="dim" style="font-size:9.5px;margin-top:2px">commented total</div></div>
    </div>
    ${recent}
    <div class="dim" style="font-size:9.5px;line-height:1.4;margin-top:7px">“Copy &amp; review” immediately records Commented and removes the opportunity. This is a local workflow shortcut, not proof that LinkedIn received the comment. Undo is available in the LinkedIn dock.</div>
  </div>`;
}

function render(d: ViewData): string {
  if (playground) return renderPlayground(d);
  const all = d.groups;
  const shown = expanded ? all : all.slice(0, 3);
  const groupsList = shown.length
    ? `<div class="list">${shown.map(groupRow).join("")}</div>`
    : `<div class="list"><div class="empty">No groups yet — hit “Group ${d.smart ? "with Claude" : "by site"}”.</div></div>`;
  const groupCount = !expanded && all.length > 3 ? `3 of ${all.length} groups` : `${all.length} group${all.length === 1 ? "" : "s"}`;
  const expandRow = all.length > 3
    ? `<button class="btn" data-action="${expanded ? "collapse" : "expand"}" style="width:100%;margin-top:8px">${expanded ? "Collapse" : `Expand · view all ${all.length} groups`}</button>`
    : "";
  const analysisReady = !d.jev.selected || (d.jev.fastAnalysis && d.jev.hasKey);
  const providersReady = d.hasKey && analysisReady;
  const setupReady = providersReady && d.xConsent && !!d.xNiche.trim();
  const liStrategyConfigured = Boolean(d.liStrategy.vertical || d.liStrategy.reputationThesis || d.liStrategy.targetAudiences.length || d.liStrategy.targetContexts.length || d.liStrategy.contributionLanes.length || d.liStrategy.avoidTopics.length);
  const liProfileReady = liStrategyConfigured || Boolean(d.xNiche.trim());
  const liSetupReady = providersReady && d.liConsent && liProfileReady;
  const readyPlatforms = [d.xEnabled && setupReady ? "X" : "", d.liEnabled && liSetupReady ? "LinkedIn" : ""].filter(Boolean);
  const providerObservedAge = d.twttrMeter?.providerObservedAt != null ? Math.max(0, Date.now() - d.twttrMeter.providerObservedAt) : undefined;
  const providerObservedLabel = providerObservedAge == null ? "" : providerObservedAge < 60 * 60_000
    ? `${Math.max(1, Math.round(providerObservedAge / 60_000))}m ago`
    : `${Math.round(providerObservedAge / (60 * 60_000))}h ago`;
  const schedulerRate = d.twttrMeter?.schedulerRatePerSecond ?? 9;
  const schedulerRateLabel = schedulerRate > 0 && schedulerRate < 0.01 ? "<0.01" : schedulerRate.toFixed(schedulerRate < 1 ? 2 : 1);
  const schedulerPausedFor = d.twttrMeter?.schedulerPausedUntil != null
    ? Math.max(0, Math.ceil((d.twttrMeter.schedulerPausedUntil - Date.now()) / 1000))
    : 0;
  return `
  <header class="row-flex between">
    <div class="row-flex gap10"><button class="sq" id="goobi-face" data-action="open-playground" aria-label="Open Goobi's playground" title="Open Goobi's playground">${ICON.layout}</button><div class="wordmark"><div class="brand">Goobi</div><div class="tagline">Find the conversation. Draft the contribution. You post.</div></div></div>
    <span class="pill"><span class="dot" style="background:${readyPlatforms.length ? "var(--green)" : "var(--t3)"}"></span>${readyPlatforms.length ? `Ready for ${readyPlatforms.join(" + ")}` : "Finish setup"}</span>
  </header>

  <div class="vtabs" role="tablist" aria-label="Goobi tools">
    <button class="vtab${activeTab === "tabs" ? " on" : ""}" id="tab-tabs" role="tab" aria-selected="${activeTab === "tabs"}" aria-controls="view-tabs" data-action="switch-tab" data-tab="tabs">Tab tools</button>
    <button class="vtab${activeTab === "x" ? " on" : ""}" id="tab-x" role="tab" aria-selected="${activeTab === "x"}" aria-controls="view-x" data-action="switch-tab" data-tab="x">Conversations</button>
  </div>

  <div id="view-tabs" role="tabpanel" aria-labelledby="tab-tabs"${activeTab === "tabs" ? "" : " hidden"}>
  <label class="sr-only" for="q">Search tabs, archive and history</label><div class="search" style="margin-top:12px">${ICON.search}<input id="q" placeholder="Search tabs, archive &amp; history…" autocomplete="off"/><span class="kbd">↵ search</span></div>

  <div class="toolbar" style="margin-top:10px">
    <button class="btn primary" data-action="group">${ICON.layout} ${d.smart ? "Group with Claude" : "Group by site"}</button>
    <button class="btn" data-action="advise">${ICON.sparkles} Suggest cleanup</button>
    ${d.idleCount > 0 ? `<button class="btn" data-action="reclaim">${ICON.archive} Archive ${d.idleCount}</button>` : ""}
  </div>

  <div id="toparea"></div>

  ${memCard(d)}

  <div class="sec"><h2>Tab groups</h2><span class="dim">${groupCount}</span></div>
  ${groupsList}
  ${expandRow}

  <div class="sec"><h2>Settings</h2></div>
  <div class="list">
    <div class="li"><div class="grow"><div class="name">Claude grouping &amp; cleanup</div><div class="sub">opt in to AI grouping, suggestions, and archive search</div></div>
      <label class="switch"><input type="checkbox" id="smart" aria-label="Use Claude for tab grouping and cleanup" ${d.smart ? "checked" : ""}/><span class="track"><span class="knob"></span></span></label></div>
    <div class="li"><div class="grow"><div class="name">Auto-merge duplicate tabs</div><div class="sub">switch to the open tab instead of a copy</div></div>
      <label class="switch"><input type="checkbox" id="dedupe" aria-label="Auto-merge duplicate tabs" ${d.dedupe ? "checked" : ""}/><span class="track"><span class="knob"></span></span></label></div>
    ${d.smart ? keyRow(d) : ""}
  </div>

  <div class="footer-actions">
    <button class="btn" data-action="archived">${ICON.archive} Archived (${d.archivedCount})</button>
    <button class="btn" data-action="undo">${ICON.undo} Undo</button>
  </div>
  <div class="note">${ICON.lock}<div>RAM is system-wide (per-process detail lives in the <code>tb</code> CLI). Smart features are opt-in and send page titles + URLs to Claude — search also includes recent history.</div></div>
  </div>

  <div id="view-x" role="tabpanel" aria-labelledby="tab-x"${activeTab === "x" ? "" : " hidden"}>
  <div class="actions" style="margin-top:12px"><button class="act" data-action="x-onboarding-reopen">Guided X setup</button></div>
  <div class="sec"><h2>X reply copilot</h2><label class="switch" title="${d.xConsent ? "Turn the X copilot on or off" : "Review and accept the data disclosure first"}"><input type="checkbox" id="xon" aria-label="X reply copilot" ${d.xEnabled ? "checked" : ""} ${d.xConsent ? "" : "disabled"}/><span class="track"><span class="knob"></span></span></label></div>
  <div class="setup">
    <div class="setup-title">${setupReady ? "Your X copilot is ready" : "Find a conversation worth joining"}</div>
    <div class="setup-sub">${setupReady ? "Open X, choose a conversation, and ask Claude for a reply. Edit it, choose Start typing, and type into X's reply box at your own pace. You review and post yourself." : !analysisReady ? d.jev.fastAnalysis ? "Add your TypeSafe key below to reconnect Jev analysis." : "Review and accept Jev data use below to resume feed analysis." : "Connect Claude for drafts, add Jev for feed analysis, and tell Goobi what interests you. Keys stay in this browser."}</div>
    <div class="setup-steps">
      <div class="setup-step${providersReady && d.xConsent ? " done" : ""}">${providersReady && d.xConsent ? "✓" : "1"} Connect providers</div>
      <div class="setup-step${d.xNiche.trim() ? " done" : ""}">${d.xNiche.trim() ? "✓" : "2"} Set your focus</div>
      <div class="setup-step">3 Open X</div>
    </div>
    ${setupReady ? `<div class="actions" style="margin-top:12px"><button class="btn primary" data-action="open-url" data-url="https://x.com/home">Open X</button>${d.xEnabled ? "" : `<span class="field-hint">Turn on the X copilot above to see suggestions.</span>`}</div>` : ""}
  </div>
  <details class="fold" id="jev-analysis-settings"${d.jev.fastAnalysis && d.jev.hasKey ? "" : " open"}>
    <summary>1 · Jev analysis <span class="field-hint">${d.jev.selected ? !d.jev.fastAnalysis ? "review data use" : d.jev.hasKey ? "connected · Claude drafts" : "key needed" : "recommended · opt in"}</span></summary>
    <div class="list"><div class="li" style="display:block">
      <div class="data-disclosure"><b>Jev finds conversations. Claude writes your replies.</b> Enable Jev to analyze your feed with TypeSafe. Analysis sends visible X/LinkedIn post text, quoted context, displayed author details, your shared focus, and LinkedIn thesis to TypeSafe while the copilot scans. Jev selects opportunities; Claude writes comments when you click Draft. Jev errors stay visible; there is no automatic Claude fallback. This toggle does not send SOUL.md, personal facts, drafts, voice, or own-post history to Jev.
        <label class="data-consent"><input id="jevanalysis" type="checkbox" ${d.jev.fastAnalysis ? "checked" : ""}/> <span>Use Jev only for analysis. I agree to this TypeSafe data use.</span></label>
      </div>
      <label class="field" for="jevkey">TypeSafe API key <span class="field-hint">${d.jev.hasKey ? "— saved locally" : ""}</span></label>
      <input class="control" id="jevkey" type="password" autocomplete="off" placeholder="${d.jev.hasKey ? "Leave blank to keep saved key" : "Paste your TypeSafe key"}"/>
      <details class="fold" id="jev-review-settings"><summary>Optional draft review <span class="field-hint">${d.jev.enabled ? "on" : "off"}</span></summary>
      <p>Optional comment review is separate. Jev checks requested X replies and LinkedIn comments for unsupported experience, conflicts with your POV, and empty contributions. Observation mode records potential issues without changing or blocking drafts. Its judgments can be wrong.</p>
      <div class="data-disclosure" style="margin-top:10px">When enabled, each requested comment draft sends the selected post/context, final draft, SOUL.md, supplied personal facts (including a LinkedIn Real detail when provided), and bounded own-post history to TypeSafe. Comment review does not send ambient feed scans, DMs, voice samples, or browser history. Goobi keeps only the latest 50 review summaries locally, with no post, draft, or personal-detail text. Review may add up to four seconds; provider failures leave the draft unchanged.
        <label class="data-consent"><input id="jevconsent" type="checkbox" ${d.jev.enabled ? "checked" : ""}/> <span>I agree to this TypeSafe data use and want observation mode enabled.</span></label>
      </div>
      <div class="field-hint" style="margin-top:8px">${d.jev.observations.length ? `${d.jev.observations.filter(o => o.status === "reviewed").length} completed · ${d.jev.observations.filter(o => o.status === "reviewed" && o.flags?.length).length} with potential issues · ${d.jev.observations.filter(o => o.status === "unavailable").length} unavailable. These are model observations, not verified mistakes.` : "No reviews recorded yet."}</div>
      ${d.jev.observations.slice(-5).reverse().map(o => `<div class="field-hint" style="margin-top:5px">${o.platform === "linkedin" ? "LinkedIn" : "X"} · ${Number.isFinite(o.at) ? esc(new Date(o.at).toLocaleString()) : "Unknown time"} · ${o.status === "reviewed" ? `${Math.max(0, Math.round(o.latencyMs || 0))} ms · ${o.flags?.length ? esc(o.flags.join(", ")) : "No high confidence flags"}` : `Unavailable (${esc(o.error || "unknown")})`}</div>`).join("")}
      <button class="act" data-action="clear-jev-reviews" style="margin-top:8px">Clear summaries</button>
      </details>
      <div class="actions" style="margin-top:10px"><button class="btn primary" data-action="save-jev">Save Jev settings</button>${d.jev.hasKey ? `<button class="act" data-action="remove-jev">Disconnect Jev</button>` : ""}</div>
      <div class="field-hint" style="margin-top:6px">${d.jev.selected ? analysisReady ? "Feed analysis uses Jev. Claude is still required for drafts." : "Jev is selected, but analysis is paused until its key and consent are saved." : "Claude is selected for analysis and drafts. Jev starts only after you agree and save."}</div>
    </div></div>
  </details>

  <details class="fold" id="claude-setup"${d.hasKey && d.xConsent ? "" : " open"}>
    <summary>Claude drafts + X data use <span class="field-hint">${d.hasKey && d.xConsent ? "connected" : "required"}</span></summary>
    <div class="list"><div class="li" style="display:block">
    ${d.xConsent ? "" : `<div class="data-disclosure"><b>Before Goobi reads X</b>While the copilot is on, public post text, author handles, your saved focus, and saved product names/descriptions are sent to Anthropic automatically as you scroll. With separately enabled Jev fast analysis, post/context, author details, and focus go to TypeSafe instead; products are excluded so Goobi can score reply opportunities. Reply drafts and Ideas send the selected public content plus your voice, SOUL.md, and context only when you click; DMs send the selected voice and conversation context, not SOUL.md.<details class="fold"><summary>Optional tools and local storage</summary>Optional X-data features send handles and search queries to RapidAPI. An imported analytics CSV is parsed locally and its raw rows are discarded; only aggregate pattern/length evidence is sent to Claude when you click Ideas or draft with Community Spark enabled (the default; it can be turned off in the draft panel). Activity, drafts, DM notes, goals, SOUL.md, growth history, and the aggregate model stay in Chrome local storage; Goobi has no analytics or production server.</details><label class="data-consent"><input type="checkbox" id="xdataconsent"/> <span>I agree to this data use.</span></label>${d.hasKey ? `<button class="btn primary" data-action="accept-x-data" style="margin-top:9px">Agree and enable</button>` : ""}</div>`}
    ${d.hasKey ? `<div class="ready-line"><span class="ready-check">✓ Claude connected for drafts</span><button class="act danger" data-action="clear-key">Remove key</button></div>` : `<label class="field" for="xkeyinput" style="margin-top:12px">Claude for drafts <span class="field-hint">— Anthropic API key</span></label><div class="input-action"><input class="control" id="xkeyinput" type="password" placeholder="sk-ant-..." autocomplete="off" aria-describedby="xkeyhelp"/><button class="btn primary" data-action="save-x-key">Connect Claude + enable X</button></div><div class="field-hint" id="xkeyhelp" style="display:block;margin-top:6px">Stored locally in Chrome. Goobi never sends it to its own server.</div>`}
    </div></div>
  </details>

  <details class="fold profile-fold" id="shared-conversation-profile"${setupReady ? "" : " open"}>
    <summary>2 · Set your focus <span class="field-hint">${d.xNiche.trim() ? "saved" : "which conversations matter to you?"}</span></summary>
  <div class="list">
    <div class="li" style="display:block">
      <label class="field" for="xniche">Your topics <span class="field-hint">— also available to LinkedIn if you enable it</span></label>
      <textarea class="control" id="xniche" rows="2" placeholder="AI SaaS, indie founders, practical build lessons…">${esc(d.xNiche)}</textarea>
    </div>
    <details class="fold" id="conversation-voice"><summary>Voice and creative brief <span class="field-hint">optional</span></summary>
    <div class="li" style="display:block">
      <label class="field" for="xvoice">Shared conversation voice <span class="field-hint">— cross-platform fallback style</span></label>
      <textarea class="control" id="xvoice" rows="3" placeholder="Paste replies you're proud of, or describe your tone…">${esc(d.xVoice)}</textarea>
    </div>
    <div class="li" style="display:block">
      <label class="field" for="xsoul">Shared SOUL.md <span class="field-hint">— your digital brain: beliefs, stories, lessons, and approved language</span></label>
      <textarea class="control soul-control" id="xsoul" rows="9" maxlength="6000" spellcheck="true" placeholder="# What I believe&#10;- Specific beats polished&#10;&#10;# What I have earned the right to talk about&#10;- …">${esc(d.xSoul)}</textarea>
      <div class="soul-foot"><span>Voice controls style. Save the ideas you want to be known for, real stories, and phrases you stand behind. Goobi adapts them into drafts for your review. Keep tentative ideas labeled; replace template prompts with your own material.</span><button class="act" data-action="soul-template">${d.xSoul.trim() ? "Replace with template" : "Start with template"}</button></div>
    </div>
    </details>
    <div class="li"><button class="btn primary" data-action="save-x">Save focus and voice</button></div>
  </div>
  </details>

  <details class="fold" id="linkedin-setup">
    <summary>Add LinkedIn <span class="field-hint">${d.liEnabled ? "enabled" : "optional"}</span></summary>
  <div class="sec"><h2>LinkedIn comment copilot</h2><label class="switch" title="${!d.liConsent ? "Review and accept the LinkedIn data disclosure first" : !liProfileReady ? "Set the LinkedIn comment thesis or shared focus before turning on LinkedIn" : "Turn the LinkedIn copilot on or off"}"><input type="checkbox" id="lion" aria-label="LinkedIn comment copilot" ${d.liEnabled ? "checked" : ""} ${d.liConsent ? "" : "disabled"}/><span class="track"><span class="knob"></span></span></label></div>
  <div class="setup" style="background:linear-gradient(145deg,rgba(10,102,194,.14),rgba(214,154,92,.035));border-color:rgba(67,137,202,.35)">
    <div class="setup-title" style="display:flex;align-items:center;gap:8px"><span aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:5px;background:#0a66c2;color:white;font:700 13px system-ui">in</span>${liSetupReady ? "LinkedIn is ready" : !liProfileReady ? "Set your LinkedIn thesis" : "Add LinkedIn comments"}</div>
    <div class="setup-sub">${liSetupReady ? "Open LinkedIn to find worthwhile professional conversations. Goobi drafts from your LinkedIn voice first, copies comments, and leaves every Comment control and composer untouched." : !liProfileReady ? "Define who matters, which posts are worth joining, and what you can add—or use the shared focus as a fallback." : d.hasKey ? "LinkedIn uses its comment thesis, shared focus/SOUL when available, and optional comment voice. Its consent and activity ledger stay separate from X." : "Connect Claude here or in the X setup above. Your key stays in this browser and calls Anthropic directly."}</div>
    ${d.liConsent ? `<div class="ready-line"><span class="ready-check">✓ LinkedIn data use accepted</span><span class="field-hint">draft + copy only</span></div>` : `<div class="data-disclosure"><b>Before Goobi reads LinkedIn</b>While this copilot is on, post text visible in your LinkedIn feed, the displayed author name, bounded visible headline/person-or-company/connection-label context, your saved focus, and your LinkedIn comment thesis are sent to Anthropic automatically as you scroll (or TypeSafe when you separately enable Jev fast analysis) so Goobi can score post fit, person fit, and a truthful contribution. When you request a draft, the selected feed post, the same author context and thesis, Goobi's fit guidance, your shared focus, shared voice, LinkedIn voice, SOUL.md, and steer are sent to Anthropic; redrafting also sends your edited draft. If you add a Real detail, it is sent only for that draft and is not stored. Saved thesis and LinkedIn voice stay in Chrome local storage. Clicking Copy &amp; review immediately records a local Commented activity mark and removes the opportunity; Goobi cannot verify that LinkedIn received the comment, and Undo remains available. LinkedIn activity stays in its own Chrome local ledger. Goobi does not fetch profiles, read messages, click Comment, fill a composer, submit, react, connect, or follow.<label class="data-consent"><input type="checkbox" id="lidataconsent"/> <span>I agree to this LinkedIn data use.</span></label>${d.hasKey ? `<button class="btn primary" data-action="accept-li-data" style="margin-top:9px">${liProfileReady ? "Agree and enable" : "Agree + set thesis"}</button>` : `<label class="field" for="likeyinput" style="margin-top:10px">Anthropic API key</label><div class="input-action"><input class="control" id="likeyinput" type="password" placeholder="sk-ant-..." autocomplete="off"/><button class="btn primary" data-action="save-li-key">${liProfileReady ? "Connect + enable" : "Connect + set thesis"}</button></div>`}</div>`}
    <div class="ready-line"><span class="${liProfileReady ? "ready-check" : "field-hint"}">${liStrategyConfigured ? "✓ LinkedIn thesis set" : d.xNiche.trim() ? "✓ Shared focus available as fallback" : "LinkedIn thesis or shared focus required"}</span><button class="${liProfileReady ? "act" : "btn primary"}" data-action="focus-li-strategy" aria-controls="linkedin-comment-thesis">${liStrategyConfigured ? "Edit thesis" : "Set LinkedIn thesis"}</button></div>
    ${linkedInActivityHTML(d.liActivity)}
  </div>

  <details class="fold profile-fold" id="linkedin-comment-thesis"${liStrategyConfigured ? "" : " open"}>
    <summary>LinkedIn comment thesis <span class="field-hint">${liStrategyConfigured ? "person + post strategy saved" : "decide who and what deserves attention"}</span></summary>
    <div class="list">
      <div class="li" style="display:block">
        <label class="field" for="listrategyvertical">Your professional arena</label>
        <input class="control" id="listrategyvertical" maxlength="120" value="${esc(d.liStrategy.vertical)}" placeholder="AI SaaS products for small B2B teams"/>
      </div>
      <div class="li" style="display:block">
        <label class="field" for="listrategyreputation">What should people remember you for?</label>
        <textarea class="control" id="listrategyreputation" rows="2" maxlength="240" placeholder="Practical builder judgment: implementation details, tradeoffs, and lessons from shipping.">${esc(d.liStrategy.reputationThesis)}</textarea>
      </div>
      <div class="li" style="display:block">
        <label class="field" for="listrategyaudiences">People or organizations worth meeting <span class="field-hint">— one audience per line</span></label>
        <textarea class="control" id="listrategyaudiences" rows="4" placeholder="AI SaaS founders&#10;Product and engineering leaders&#10;B2B operators working on adoption">${esc(d.liStrategy.targetAudiences.join("\n"))}</textarea>
        <div class="field-hint" style="margin-top:6px">Goobi only treats a role as known when the visible post supports it. It never fetches the profile.</div>
      </div>
      <div class="li" style="display:block">
        <label class="field" for="listrategycontexts">Posts worth joining <span class="field-hint">— one situation per line</span></label>
        <textarea class="control" id="listrategycontexts" rows="4" placeholder="Build breakdowns and postmortems&#10;Activation, retention, or pricing experiments&#10;Customer workflow friction">${esc(d.liStrategy.targetContexts.join("\n"))}</textarea>
      </div>
      <div class="li" style="display:block">
        <label class="field" for="listrategylanes">Ways you can contribute credibly <span class="field-hint">— one per line</span></label>
        <textarea class="control" id="listrategylanes" rows="4" placeholder="Add an implementation detail&#10;Name a boundary condition&#10;Ask one decision-relevant question">${esc(d.liStrategy.contributionLanes.join("\n"))}</textarea>
      </div>
      <div class="li" style="display:block">
        <label class="field" for="listrategyavoid">Stay out of <span class="field-hint">— exclusions always win</span></label>
        <textarea class="control" id="listrategyavoid" rows="3" placeholder="Generic announcements&#10;Politics or culture-war threads&#10;Claims outside my expertise">${esc(d.liStrategy.avoidTopics.join("\n"))}</textarea>
      </div>
      <div class="li" style="display:block">
        <div class="field">Protect relationship variety</div>
        <div class="goal-inputs">
          <label><span>Cooldown hours</span><input class="control" id="listrategycooldown" type="number" min="24" max="336" value="${d.liStrategy.relationship.sameAuthorCooldownHours}"/></label>
          <label><span>Max / 7 days</span><input class="control" id="listrategymax7" type="number" min="1" max="7" value="${d.liStrategy.relationship.maxSameAuthor7d}"/></label>
          <label><span>Max / 30 days</span><input class="control" id="listrategymax30" type="number" min="1" max="20" value="${d.liStrategy.relationship.maxSameAuthor30d}"/></label>
        </div>
        <label class="data-consent" style="margin-top:8px"><input type="checkbox" id="listrategyoneauthor" ${d.liStrategy.relationship.oneActivePostPerAuthor ? "checked" : ""}/> <span>Show one best active post per author</span></label>
        <div style="display:flex;gap:8px;margin-top:10px"><button class="btn primary" data-action="save-li-strategy">Save LinkedIn thesis</button>${liStrategyConfigured ? `<button class="btn" data-action="clear-li-strategy">Clear thesis</button>` : ""}</div>
      </div>
    </div>
  </details>

  <details class="fold"><summary>LinkedIn comment voice <span class="field-hint">optional</span></summary><div class="list">
    <div class="li" style="display:block">
      <label class="field" for="livoice">LinkedIn comment voice <span class="field-hint">— optional · takes priority on LinkedIn</span></label>
      <textarea class="control" id="livoice" rows="4" maxlength="2400" spellcheck="true" placeholder="Describe how you want to sound here, or paste 2–5 LinkedIn comments you are proud of…">${esc(d.liVoice)}</textarea>
      <div class="field-hint" style="margin-top:6px">Used as style evidence only, never as proof that you have a job, client, result, or experience mentioned in an example. Stored locally and sent only when you request a LinkedIn draft.</div>
    </div>
    <div class="li"><button class="btn primary" data-action="save-x">Save voice</button></div>
  </div></details>
  </details>

  <details class="fold" id="x-extra-tools">
    <summary>Extra X tools <span class="field-hint">goals, products, data and progress</span></summary>
    <details class="fold"><summary>Daily goals <span class="field-hint">optional</span></summary><div class="list">
    <div class="li" style="display:block">
      <div class="field">X daily goals <span class="field-hint">— X only · zero turns a goal off</span></div>
      <div class="goal-inputs">
        <label><span>Replies</span><input class="control" id="xgoalreplies" type="number" min="0" max="30" inputmode="numeric" value="${d.dailyGoals.replies}"/></label>
        <label><span>Posts</span><input class="control" id="xgoalposts" type="number" min="0" max="5" inputmode="numeric" value="${d.dailyGoals.posts}"/></label>
        <label><span>DM people</span><input class="control" id="xgoaldms" type="number" min="0" max="5" inputmode="numeric" value="${d.dailyGoals.dms}"/></label>
      </div>
      <div class="field-hint" style="margin-top:7px">The X dock counts verified replies, detected/marked posts, and unique people you explicitly mark as DM'd. Safety limits still win over goals.</div>
      <button class="btn primary" data-action="save-x" style="margin-top:10px">Save goals</button>
    </div>
    </div></details>
  <details class="fold">
    <summary>X reply personalization <span class="field-hint">X-only products &amp; draft defaults</span></summary>
    <div class="list">
    <div class="li" style="display:block">
      <div class="field">X products <span class="field-hint">— X only · name, link &amp; a one-liner each</span></div>
      <div id="prodrows">${(d.products.length ? d.products : [undefined]).map((p) => productRow(p)).join("")}</div>
      <button class="btn" data-action="add-product" style="padding:6px 11px;font-size:12px">+ Add product</button>
      <div class="field-hint" style="margin-top:6px">On a “drop your product” post, the copilot tags the best-fit product and drafts with it.</div>
    </div>
    <div class="li" style="display:block">
      <div class="field">Draft defaults <span class="field-hint">— what each draft opens with</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <label class="sr-only" for="xdefangle">Default reply angle</label><select class="control" id="xdefangle" style="flex:1;min-width:130px">
          <option value="">Angle: Auto (per post)</option>
          ${REPLY_ANGLES.map((a) => `<option value="${a.id}" ${d.xDefaultAngle === a.id ? "selected" : ""}>Angle: ${esc(a.label)}</option>`).join("")}
        </select>
        ${d.products.some((p) => p.name) ? `<label class="sr-only" for="xdefproduct">Default product</label><select class="control" id="xdefproduct" style="flex:1;min-width:130px">
          <option value="">Product: Auto (best fit)</option>
          ${d.products.filter((p) => p.name).map((p) => `<option value="${esc(p.name)}" ${d.xDefaultProduct === p.name ? "selected" : ""}>Product: ${esc(p.name)}</option>`).join("")}
        </select>` : ""}
      </div>
    </div>
    </div>
  </details>

  <details class="fold"${d.postingModel ? " open" : ""}>
    <summary>X personal posting model <span class="field-hint">${d.postingModel ? `${d.postingModel.rows.toLocaleString()} rows · ${postingModelIsActive(d.postingModel, d.xMyHandle) ? "active" : "paused"}` : "your X CSV · local aggregates only"}</span></summary>
    <div class="list">${personalPostingModelHTML(d)}</div>
  </details>

  <details class="fold">
    <summary>X data features <span class="field-hint">optional · reach, search &amp; learning</span></summary>
    <div class="list">
    <div class="li" style="display:block">
      <label class="field" for="twttrkey">RapidAPI key <span class="field-hint">— for reach, search &amp; voice learning</span></label>
      <input class="control" id="twttrkey" type="password" autocomplete="off" placeholder="${d.twttrKey ? "Stored — leave blank to keep, or paste a new key" : "x-rapidapi-key from RapidAPI"}" value=""/>
      ${d.twttrKey ? `<div class="dim" style="font-size:10.5px;margin-top:4px;color:var(--green)">✓ Key stored. The field stays blank for safety — leave it blank to keep the saved key.</div>` : ""}
      <div class="dim" style="font-size:10.5px;margin-top:6px">Uses a third-party X data provider (twitter241 on RapidAPI), not X's official API. Programmatic X data access is outside X's API terms, so opt in knowingly. Stays off until you add a key.</div>
      ${d.twttrMeter ? `<div class="dim" style="font-size:10.5px;margin-top:6px">Local safety meter (UTC month): <b style="color:var(--t1)">${fmtData(d.twttrMeter.bytes)}</b> observed response-byte estimate · ${d.twttrMeter.requests.toLocaleString()} network calls.</div>
      <div class="dim" style="font-size:10.5px;margin-top:3px">${d.twttrMeter.providerRequestLimit != null && d.twttrMeter.providerRequestsRemaining != null
        ? `Provider plan last observed${providerObservedLabel ? ` ${providerObservedLabel}` : ""}: <b style="color:var(--t1)">${d.twttrMeter.providerRequestsRemaining.toLocaleString()}</b> / ${d.twttrMeter.providerRequestLimit.toLocaleString()} requests remaining.`
        : "Provider quota headers have not been observed yet."} RapidAPI's dashboard and your billing cycle are authoritative; the platform includes 10 GB per billing cycle before bandwidth fees.</div>
      <div class="dim" style="font-size:10.5px;margin-top:3px">Smart throttle: <b style="color:var(--t1)">${schedulerRateLabel} req/s</b> now · ${d.twttrMeter.schedulerActive ?? 0} active · ${d.twttrMeter.schedulerQueueDepth ?? 0} waiting${schedulerPausedFor ? ` · provider reset wait ${schedulerPausedFor}s` : ""}. Every X-data read shares this queue; clicks jump ahead, background work still gets a fair lane, and concurrency is capped at 8.${d.twttrMeter.providerRateLimit != null && d.twttrMeter.providerRateRemaining != null ? ` Provider window: ${d.twttrMeter.providerRateRemaining.toLocaleString()} / ${d.twttrMeter.providerRateLimit.toLocaleString()} remaining.` : ""}</div>` : ""}
    </div>
    <div class="li" style="display:block">
      <label class="field" for="xmyhandle">Your X handle <span class="field-hint">— for reach ranking &amp; voice learning</span></label>
      <div class="input-action">
        <input class="control" id="xmyhandle" placeholder="@yourhandle" value="${esc(d.xMyHandle)}"/>
        <button class="btn" data-action="learn-voice">Learn my voice</button>
      </div>
      <div class="dim" style="font-size:10.5px;margin-top:6px">Reads your recent replies (needs the RapidAPI key above) and fills the voice box in setup. Also sizes the “in reach” tag on the dock.</div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:8px">
        <label class="field-hint" for="xpremium" style="white-space:nowrap">X Premium tier</label>
        <select class="control" id="xpremium" style="flex:1">
          <option value="" ${d.xPremium === "" ? "selected" : ""}>(not set)</option>
          <option value="free" ${d.xPremium === "free" ? "selected" : ""}>Free</option>
          <option value="premium" ${d.xPremium === "premium" ? "selected" : ""}>Premium</option>
          <option value="premium+" ${d.xPremium === "premium+" ? "selected" : ""}>Premium+</option>
        </select>
      </div>
      <div class="dim" style="font-size:10.5px;margin-top:4px">An honest context flag — never changes any score. X documents only a slight verified-reply preference in conversation ranking and says the tier levels are still being tested. It is not an impressions guarantee.</div>
    </div>
    </div>
  </details>

  <details class="fold"${d.safety.level !== "healthy" ? " open" : ""}>
    <summary>X progress &amp; account safety <span class="field-hint">${d.replyStats.week} replies this week · ${esc(d.safety.label)}</span></summary>
    <div class="list">${replyShowcaseHTML(d.replyStats)}${accountSafetyHTML(d.safety)}</div>
  </details>

  <details class="fold">
    <summary>X profile experiment <span class="field-hint">one change · ${PROFILE_CHANGE_WINDOW_DAYS} days before vs after</span></summary>
    <div class="list">${profileExperimentHTML(d)}</div>
  </details>

  <details class="fold">
    <summary>X measured outcomes <span class="field-hint">${d.outcomes.state !== "ready" ? "still learning · min-N gated" : d.outcomes.settled > 0 ? `angles · sources · lanes · accounts · timing, from ${d.outcomes.settled} settled ${d.outcomes.settled === 1 ? "reply" : "replies"}` : "replies mapped · settled outcomes pending"}</span></summary>
    <div class="list">${measuredOutcomesHTML(d.outcomes)}</div>
  </details>

  <div class="dim" style="font-size:10.5px;margin:6px 2px 2px">Honesty gate: every learning panel stays silent below its minimum sample size — Goobi shows nothing rather than guessing.</div>
  <details class="fold">
    <summary>X data diagnostics <span class="field-hint">why X learning panels may be quiet</span></summary>
    <div class="list">${signalHealthHTML(d.signals)}</div>
  </details>
  <div class="actions"><button class="btn primary" data-action="save-x">Save extra settings</button></div>
  </details>
  <div class="note" style="margin-top:6px">${ICON.lock}<div>On x.com, ${d.jev.selected ? analysisReady ? "Jev analyzes timeline text; Claude writes requested comments" : "Jev analysis is paused until you finish its setup; Claude writes requested comments" : "Claude analyzes timeline text and writes requested comments"}. You type in X with a reference and post manually. Goobi never clicks Reply, fills X's composer, or submits. Finishing the typing challenge does not mark a reply as posted.</div></div>
  </div>`;
}

/* ---------- actions ---------- */

const app = document.getElementById("app") as HTMLDivElement;
const toastEl = document.getElementById("toast") as HTMLDivElement;
let toastTimer: number | undefined;

function toast(msg: string) {
  toastEl.textContent = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.textContent = ""), 3000) as unknown as number;
}

function top(): HTMLElement {
  return document.getElementById("toparea")!;
}
function showLoader(msg: string) {
  top().innerHTML = `<div class="loader"><span class="spin"></span>${esc(msg)}</div>`;
}

function send<T>(msg: Message): Promise<T> {
  return chrome.runtime.sendMessage(msg) as Promise<T>;
}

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

let lastRecs: AdviceResult | null = null;

function recVerb(kind: string): string {
  return kind === "archive" ? "Archive" : kind === "bookmark" ? "Save" : kind === "regroup" ? "Regroup" : "Close";
}

function renderRecs(r: AdviceResult) {
  lastRecs = r;
  if (!r.recommendations.length) {
    top().innerHTML = `<div class="empty">${esc(r.summary || "No suggestions right now.")}</div>`;
    return;
  }
  const dot = (c: string) => (c === "high" ? "var(--green)" : c === "medium" ? "var(--amber)" : "var(--t2)");
  top().innerHTML =
    `<div class="dim" style="margin:4px 4px 6px">${esc(r.summary)}</div><div class="list">` +
    r.recommendations
      .map((rec, i) => `<div class="li"><div class="sq" style="background:#1c1f26;color:${dot(rec.confidence)}">${ICON.sparkles}</div>
        <div class="grow"><div class="name">${esc(rec.title)}</div><div class="sub">${esc(rec.detail)}</div></div>
        <button class="btn" data-action="apply-rec" data-idx="${i}" style="padding:6px 12px;font-size:12px">${recVerb(rec.kind)}</button>
        <button class="act" data-action="dismiss-rec" data-idx="${i}" aria-label="Dismiss suggestion">✕</button></div>`)
      .join("") +
    `</div>`;
}

interface Cand { title: string; url: string; source: string; }
async function gatherCandidates(): Promise<Cand[]> {
  const seen = new Set<string>();
  const out: Cand[] = [];
  const add = (title: string | undefined, url: string | undefined, source: string) => {
    if (!url || !url.startsWith("http")) return;
    const k = normalizeUrl(url);
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ title: title || url, url, source });
  };
  for (const t of await chrome.tabs.query({})) add(t.title, t.url, "open");
  const arch = (await chrome.storage.local.get(CONFIG.ARCHIVE_KEY))[CONFIG.ARCHIVE_KEY] as { title: string; url: string }[] | undefined;
  for (const a of arch ?? []) add(a.title, a.url, "archive");
  if (chrome.history) {
    for (const h of await chrome.history.search({ text: "", startTime: Date.now() - 30 * 86400000, maxResults: 120 })) {
      add(h.title, h.url, "history");
    }
  }
  return out.slice(0, 120);
}

function renderRecallResults(query: string, results: RankedResult[]) {
  if (!results.length) {
    top().innerHTML = `<div class="empty">Nothing found for “${esc(query)}”.</div>`;
    return;
  }
  top().innerHTML =
    `<div class="dim" style="margin:4px 4px 6px">Results for “${esc(query)}”</div><div class="list">` +
    results
      .map((r) => `<div class="li click" role="button" tabindex="0" data-action="open-url" data-url="${esc(r.url)}">
        <div class="grow"><div class="name trunc">${esc(r.title)}</div><div class="sub trunc">${esc(r.why || r.url)}</div></div>
        <span class="status muted">${esc(r.source)}</span></div>`)
      .join("") +
    `</div>`;
}

async function doRecall(query: string) {
  showLoader("Searching everywhere…");
  try {
    const candidates = await gatherCandidates();
    renderRecallResults(query, await recall(query, candidates));
  } catch (err) {
    top().innerHTML = (err as Error).message === "no-key"
      ? `<div class="empty">Add your Anthropic key in Settings to search archive &amp; history.</div>`
      : `<div class="empty">Search failed — try again.</div>`;
  }
}

/** Load the configured handle's growth store for a profile-change write. Null when no handle is
 *  set or the dock has never collected — both cases the panel already explains. */
async function loadGrowthStore(): Promise<{ key: string; owner: string; store: GrowthStore } | null> {
  const raw = await chrome.storage.local.get(CONFIG.X_MY_HANDLE_KEY);
  const owner = ((raw[CONFIG.X_MY_HANDLE_KEY] as string) || "").trim().replace(/^@+/, "").toLowerCase();
  if (!owner) return null;
  const key = `${CONFIG.X_GROWTH_LOOP_KEY}:${owner}`;
  const store = (await chrome.storage.local.get(key))[key] as GrowthStore | undefined;
  if (!store || store.version !== 1) return null;
  return { key, owner, store };
}

/** Best-effort: resolve the user's own follower count and store it, so the
 *  on-page dock can size the "in reach" sweet-spot. Never throws. */
async function resolveMyFollowers(handle: string): Promise<void> {
  try {
    const res = await send<{ ok?: boolean; data?: unknown }>({ type: "TWTTR_GET", path: "user", query: { username: handle }, intent: true });
    const u = res?.ok ? parseUser(res.data) : null;
    if (u) await chrome.storage.local.set({ [CONFIG.X_MY_FOLLOWERS_KEY]: u.followers });
  } catch { /* best-effort */ }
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
  const id = el.dataset.id ? Number(el.dataset.id) : undefined;
  try {
    switch (el.dataset.action) {
      case "group": {
        toast("Grouping…");
        const r = await send<{ applied: number; smart: boolean }>({ type: "GROUP_NOW" });
        await refresh();
        toast(`Created ${r.applied} group(s)${r.smart ? " with Claude" : " by site"}.`);
        break;
      }
      case "reclaim": {
        const r = await send<{ archived: number }>({ type: "ARCHIVE_IDLE_NOW" });
        await refresh();
        toast(`Archived ${r.archived} idle tab(s). Undo anytime.`);
        break;
      }
      case "advise": {
        showLoader("Asking Claude…");
        const r = await send<AdviceResult>({ type: "ADVISE_NOW" });
        renderRecs(r);
        break;
      }
      case "undo": {
        const r = await send<{ restored: number }>({ type: "UNDO_LAST" });
        await refresh();
        toast(`Restored ${r.restored} tab(s).`);
        break;
      }
      case "archived": {
        const arch = ((await chrome.storage.local.get(CONFIG.ARCHIVE_KEY))[CONFIG.ARCHIVE_KEY] as { title: string }[] | undefined) ?? [];
        top().innerHTML = arch.length
          ? `<div class="list">${arch.slice(0, 12).map((a) => `<div class="li"><div class="grow"><div class="name trunc">${esc(a.title || "(untitled)")}</div></div></div>`).join("")}</div>`
          : `<div class="empty">Nothing archived yet.</div>`;
        break;
      }
      case "focus-tab": {
        if (id == null) return;
        const t = await chrome.tabs.get(id);
        await chrome.tabs.update(id, { active: true });
        if (t.windowId != null) await chrome.windows.update(t.windowId, { focused: true });
        window.close();
        break;
      }
      case "apply-rec": {
        const i = Number(el.dataset.idx);
        const rec = lastRecs?.recommendations[i];
        if (!rec) return;
        showLoader(`Applying: ${rec.title}…`);
        const res = await send<{ done: number; label: string }>({ type: "APPLY_REC", kind: rec.kind, tabIds: rec.tabIds });
        lastRecs!.recommendations.splice(i, 1);
        await refresh();
        renderRecs(lastRecs!);
        toast(`${res.label} ${res.done} tab(s). Undo anytime.`);
        break;
      }
      case "dismiss-rec": {
        const i = Number(el.dataset.idx);
        if (!lastRecs) return;
        lastRecs.recommendations.splice(i, 1);
        renderRecs(lastRecs);
        break;
      }
      case "save-jev": {
        const key = (document.getElementById("jevkey") as HTMLInputElement | null)?.value.trim();
        const fastAnalysis = (document.getElementById("jevanalysis") as HTMLInputElement | null)?.checked === true;
        const enabled = (document.getElementById("jevconsent") as HTMLInputElement | null)?.checked === true;
        const stored = await chrome.storage.local.get(CONFIG.TYPESAFE_KEY_KEY);
        if ((enabled || fastAnalysis) && !key && !stored[CONFIG.TYPESAFE_KEY_KEY]) { toast("Add your TypeSafe key to enable Jev."); return; }
        await chrome.storage.local.set({
          ...(key ? { [CONFIG.TYPESAFE_KEY_KEY]: key } : {}),
          [CONFIG.ANALYSIS_PROVIDER_KEY]: fastAnalysis ? "jev" : "claude",
          [CONFIG.JEV_ANALYSIS_CONSENT_KEY]: fastAnalysis ? "v1" : "",
          [CONFIG.JEV_REVIEW_MODE_KEY]: enabled ? "shadow" : "off",
          [CONFIG.JEV_REVIEW_CONSENT_KEY]: enabled ? JEV_CONSENT_VERSION : "",
        });
        await refresh();
        toast(fastAnalysis ? "Jev analyzes opportunities. Claude writes comments." : "Claude analyzes opportunities and writes comments.");
        break;
      }
      case "clear-jev-reviews": {
        await chrome.storage.local.remove(CONFIG.JEV_REVIEW_LOG_KEY);
        await refresh();
        toast("Review summaries cleared.");
        break;
      }
      case "remove-jev": {
        // Keep an explicit empty value so local seeding cannot reconnect this key.
        await chrome.storage.local.set({ [CONFIG.ANALYSIS_PROVIDER_KEY]: "claude", [CONFIG.JEV_ANALYSIS_CONSENT_KEY]: "", [CONFIG.JEV_REVIEW_MODE_KEY]: "off", [CONFIG.JEV_REVIEW_CONSENT_KEY]: "", [CONFIG.TYPESAFE_KEY_KEY]: "" });
        await chrome.storage.local.remove(CONFIG.JEV_REVIEW_LOG_KEY);
        await refresh();
        toast("Jev disconnected.");
        break;
      }
      case "save-key": {
        const input = document.getElementById("keyinput") as HTMLInputElement | null;
        const val = input?.value.trim();
        if (!val) return;
        await chrome.storage.local.set({ [CONFIG.ANTHROPIC_KEY_KEY]: val });
        await refresh();
        toast("Key saved — Smart now calls Anthropic directly.");
        break;
      }
      case "save-li-key": {
        const input = document.getElementById("likeyinput") as HTMLInputElement | null;
        const val = input?.value.trim();
        if (!val) { toast("Paste your Anthropic key first."); return; }
        const consent = document.getElementById("lidataconsent") as HTMLInputElement | null;
        const gate = await chrome.storage.local.get([CONFIG.LI_DATA_CONSENT_KEY, CONFIG.X_NICHE_KEY, CONFIG.LI_STRATEGY_KEY]);
        const alreadyConsented = gate[CONFIG.LI_DATA_CONSENT_KEY] === LI_CONSENT_VERSION;
        if (!alreadyConsented && !consent?.checked) { toast("Review the LinkedIn data disclosure and agree before connecting Claude."); return; }
        const hasProfile = Boolean(String(gate[CONFIG.X_NICHE_KEY] || "").trim()) || linkedInStrategyConfigured(gate[CONFIG.LI_STRATEGY_KEY]);
        await chrome.storage.local.set({ [CONFIG.ANTHROPIC_KEY_KEY]: val, [CONFIG.LI_DATA_CONSENT_KEY]: LI_CONSENT_VERSION, [CONFIG.LI_COPILOT_KEY]: hasProfile });
        await refresh();
        toast(hasProfile ? "LinkedIn connected and ready." : "Key and consent saved. LinkedIn stays off — set your comment thesis next.");
        break;
      }
      case "save-x-key": {
        const input = document.getElementById("xkeyinput") as HTMLInputElement | null;
        const val = input?.value.trim();
        if (!val) { toast("Paste your Anthropic key first."); return; }
        const consent = document.getElementById("xdataconsent") as HTMLInputElement | null;
        const alreadyConsented = (await chrome.storage.local.get(CONFIG.X_DATA_CONSENT_KEY))[CONFIG.X_DATA_CONSENT_KEY] === "v1";
        if (!alreadyConsented && !consent?.checked) { toast("Review the X data disclosure and agree before connecting Claude."); return; }
        await chrome.storage.local.set({ [CONFIG.ANTHROPIC_KEY_KEY]: val, [CONFIG.X_DATA_CONSENT_KEY]: "v1", [CONFIG.X_COPILOT_KEY]: true });
        await refresh();
        toast("Claude connected — set your focus, then reload X. Voice is optional.");
        break;
      }
      case "accept-x-data": {
        const consent = document.getElementById("xdataconsent") as HTMLInputElement | null;
        if (!consent?.checked) { toast("Check the agreement box first."); return; }
        await chrome.storage.local.set({ [CONFIG.X_DATA_CONSENT_KEY]: "v1", [CONFIG.X_COPILOT_KEY]: true });
        await refresh();
        toast("X data use accepted — reload X to start Goobi.");
        break;
      }
      case "accept-li-data": {
        const consent = document.getElementById("lidataconsent") as HTMLInputElement | null;
        if (!consent?.checked) { toast("Check the agreement box first."); return; }
        const profile = await chrome.storage.local.get([CONFIG.X_NICHE_KEY, CONFIG.LI_STRATEGY_KEY]);
        const hasProfile = Boolean(String(profile[CONFIG.X_NICHE_KEY] || "").trim()) || linkedInStrategyConfigured(profile[CONFIG.LI_STRATEGY_KEY]);
        await chrome.storage.local.set({ [CONFIG.LI_DATA_CONSENT_KEY]: LI_CONSENT_VERSION, [CONFIG.LI_COPILOT_KEY]: hasProfile });
        await refresh();
        toast(hasProfile ? "LinkedIn data use accepted — the copilot is ready." : "LinkedIn data use accepted. The copilot stays off — set your comment thesis next.");
        break;
      }
      case "focus-shared-profile": {
        const profile = document.getElementById("shared-conversation-profile") as HTMLDetailsElement | null;
        if (profile) profile.open = true;
        const focus = document.getElementById("xniche") as HTMLTextAreaElement | null;
        if (focus) {
          focus.focus();
          focus.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        }
        break;
      }
      case "focus-li-strategy": {
        const setup = document.getElementById("linkedin-setup") as HTMLDetailsElement | null;
        if (setup) setup.open = true;
        const profile = document.getElementById("linkedin-comment-thesis") as HTMLDetailsElement | null;
        if (profile) profile.open = true;
        const arena = document.getElementById("listrategyvertical") as HTMLInputElement | null;
        if (arena) {
          arena.focus();
          arena.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        }
        break;
      }
      case "clear-key": {
        await chrome.storage.local.remove([CONFIG.ANTHROPIC_KEY_KEY, CONFIG.SMART_ENABLED_KEY]);
        await chrome.storage.local.set({ [CONFIG.X_COPILOT_KEY]: false, [CONFIG.LI_COPILOT_KEY]: false });
        await refresh();
        toast("Key removed — Smart mode and both copilots are now off.");
        break;
      }
      case "reset-pace": {
        await chrome.storage.local.set({ [CONFIG.X_PACE_RESET_KEY]: Date.now() });
        await refresh();
        toast("Goobi's local pace meter reset. Reply history and X's own limits were not reset.");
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
      case "expand": { expanded = true; await refresh(); break; }
      case "collapse": { expanded = false; await refresh(); break; }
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
      case "soul-template": {
        const ta = document.getElementById("xsoul") as HTMLTextAreaElement | null;
        if (!ta) break;
        if (ta.value.trim() && !window.confirm("Replace your current SOUL.md with the starter template?")) break;
        ta.value = SOUL_TEMPLATE; ta.focus(); ta.scrollIntoView({ block: "center" });
        break;
      }
      case "choose-posting-csv": {
        (document.getElementById("xanalyticscsv") as HTMLInputElement | null)?.click();
        break;
      }
      case "save-li-strategy": {
        const value = (id: string): string => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? "";
        const strategy = normalizeLinkedInStrategy({
          vertical: value("listrategyvertical"),
          reputationThesis: value("listrategyreputation"),
          targetAudiences: value("listrategyaudiences"),
          targetContexts: value("listrategycontexts"),
          contributionLanes: value("listrategylanes"),
          avoidTopics: value("listrategyavoid"),
          relationship: {
            sameAuthorCooldownHours: value("listrategycooldown"),
            maxSameAuthor7d: value("listrategymax7"),
            maxSameAuthor30d: value("listrategymax30"),
            oneActivePostPerAuthor: (document.getElementById("listrategyoneauthor") as HTMLInputElement | null)?.checked !== false,
          },
        });
        await chrome.storage.local.set({ [CONFIG.LI_STRATEGY_KEY]: strategy });
        await refresh();
        toast("LinkedIn comment thesis saved. Visible opportunities will be rescored for person and post fit.");
        break;
      }
      case "clear-li-strategy": {
        await chrome.storage.local.remove(CONFIG.LI_STRATEGY_KEY);
        await refresh();
        toast("LinkedIn comment thesis cleared. Shared focus remains available as a fallback.");
        break;
      }
      case "clear-posting-model": {
        if (!window.confirm("Clear the aggregate personal posting model? You can rebuild it later by importing the CSV again.")) break;
        await chrome.storage.local.remove(CONFIG.X_POSTING_MODEL_KEY);
        postingImportState = null;
        await refresh();
        toast("Personal posting model cleared. No post history was deleted from X.");
        break;
      }
      case "save-x": {
        const niche = (document.getElementById("xniche") as HTMLTextAreaElement | null)?.value ?? "";
        const voice = (document.getElementById("xvoice") as HTMLTextAreaElement | null)?.value ?? "";
        const liVoice = ((document.getElementById("livoice") as HTMLTextAreaElement | null)?.value ?? "").trim().slice(0, 2_400);
        const soul = normalizeSoul((document.getElementById("xsoul") as HTMLTextAreaElement | null)?.value ?? "");
        const dailyGoals = normalizeDailyGoals({
          replies: (document.getElementById("xgoalreplies") as HTMLInputElement | null)?.value,
          posts: (document.getElementById("xgoalposts") as HTMLInputElement | null)?.value,
          dms: (document.getElementById("xgoaldms") as HTMLInputElement | null)?.value,
        });
        const defAngle = (document.getElementById("xdefangle") as HTMLSelectElement | null)?.value ?? "";
        const defProduct = (document.getElementById("xdefproduct") as HTMLSelectElement | null)?.value ?? "";
        const typedKey = ((document.getElementById("twttrkey") as HTMLInputElement | null)?.value ?? "").trim();
        const myHandle = ((document.getElementById("xmyhandle") as HTMLInputElement | null)?.value ?? "").trim().replace(/^@+/, "");
        const premium = (document.getElementById("xpremium") as HTMLSelectElement | null)?.value ?? "";
        const prev = await chrome.storage.local.get([CONFIG.X_MY_HANDLE_KEY, CONFIG.TWTTR_KEY_KEY, CONFIG.LI_STRATEGY_KEY]);
        const prevHandle = ((prev[CONFIG.X_MY_HANDLE_KEY] as string) || "").toLowerCase();
        const storedKey = (prev[CONFIG.TWTTR_KEY_KEY] as string) || "";
        const set: Record<string, unknown> = { [CONFIG.X_NICHE_KEY]: niche, [CONFIG.X_VOICE_KEY]: voice, [CONFIG.LI_VOICE_KEY]: liVoice, [CONFIG.X_SOUL_KEY]: soul, [CONFIG.X_DAILY_GOALS_KEY]: dailyGoals, [CONFIG.X_DEFAULT_ANGLE_KEY]: defAngle, [CONFIG.X_DEFAULT_PRODUCT_KEY]: defProduct, [CONFIG.X_MY_HANDLE_KEY]: myHandle, [CONFIG.X_PREMIUM_KEY]: premium };
        if (!niche.trim() && !linkedInStrategyConfigured(prev[CONFIG.LI_STRATEGY_KEY])) set[CONFIG.LI_COPILOT_KEY] = false;
        if (typedKey) set[CONFIG.TWTTR_KEY_KEY] = typedKey; // the key field isn't pre-filled, so only overwrite when a new one is typed
        if (!myHandle || myHandle.toLowerCase() !== prevHandle) set[CONFIG.X_MY_FOLLOWERS_KEY] = 0; // drop a stale follower base for a new/cleared handle
        await chrome.storage.local.set(set);
        const products = await saveProducts();
        toast(`${niche.trim() ? "Conversation settings saved" : linkedInStrategyConfigured(prev[CONFIG.LI_STRATEGY_KEY]) ? "Settings saved. LinkedIn uses its comment thesis" : "Settings saved. LinkedIn stays off until you add a comment thesis"}${products.length ? ` (${products.length} X product${products.length === 1 ? "" : "s"})` : ""}.`);
        if (myHandle && (typedKey || storedKey)) void resolveMyFollowers(myHandle); // best-effort, sizes the reach sweet-spot
        await refresh(); // re-render so the product favicon previews update
        break;
      }
      case "learn-voice": {
        // Feedback goes to toasts + this button + the voice box (all near the button),
        // NOT to #toparea at the top of the popup — that scrolls out of view down here.
        const btn = el as HTMLButtonElement;
        const handle = ((document.getElementById("xmyhandle") as HTMLInputElement | null)?.value ?? "").trim().replace(/^@+/, "");
        if (!handle) { toast("Type your X handle in the field first, then Learn my voice."); return; }
        // Persist any just-typed key first, so the SW sees it without a separate Save.
        const liveKey = ((document.getElementById("twttrkey") as HTMLInputElement | null)?.value ?? "").trim();
        if (liveKey) await chrome.storage.local.set({ [CONFIG.TWTTR_KEY_KEY]: liveKey });
        const orig = btn.textContent;
        btn.disabled = true; btn.textContent = "Reading…";
        toast(`Reading @${handle}'s recent replies…`);
        try {
          const ures = await send<{ ok?: boolean; status?: number; data?: unknown; error?: string }>({ type: "TWTTR_GET", path: "user", query: { username: handle }, intent: true });
          if (ures?.error === "no-twttr-config") { toast("No RapidAPI key saved yet — paste it above, then try again."); return; }
          if (ures?.error?.startsWith("budget-")) { toast("The local/provider X-data safety budget is nearly used — voice-learning is paused. Check RapidAPI for the billing-cycle reset."); return; }
          if (!ures?.ok) { toast(`Couldn't reach the X API${ures?.status ? ` (HTTP ${ures.status})` : ""}. ${ures?.status === 401 || ures?.status === 403 ? "Key invalid or not subscribed to twitter241." : "Check your RapidAPI key."}${ures?.error ? ` — ${ures.error}` : ""}`); return; }
          const user = parseUser(ures.data);
          if (!user?.id) {
            let raw = ""; try { raw = JSON.stringify(ures.data).slice(0, 200); } catch { /* ignore */ }
            console.warn("[goobi] /user found no user for", handle, raw || ures.data); // log the JSON, not [object Object]
            toast(`Couldn't find @${handle} via the API. Confirm the exact handle (copy it from your profile URL).${raw ? ` API said: ${raw}` : ""}`);
            return;
          }
          await chrome.storage.local.set({ [CONFIG.X_MY_HANDLE_KEY]: user.handle, [CONFIG.X_MY_FOLLOWERS_KEY]: user.followers });
          const hEl = document.getElementById("xmyhandle") as HTMLInputElement | null;
          if (hEl) hEl.value = user.handle; // reflect the canonical handle so a later Save persists it (not the raw typed value)
          const rres = await send<{ ok?: boolean; status?: number; data?: unknown; error?: string }>({ type: "TWTTR_GET", path: "user-replies-v2", query: { user: user.id, count: "40" }, intent: true });
          if (rres?.error?.startsWith("budget-")) { toast("The local/provider X-data safety budget is nearly used — voice-learning is paused. Check RapidAPI for the billing-cycle reset."); return; }
          if (!rres?.ok) { toast(`Found @${user.handle} but couldn't read replies${rres?.status ? ` (HTTP ${rres.status})` : ""}.`); return; }
          const samples = pickVoiceSamples(rres.data, user.id, 12);
          if (!samples.length) { toast(`@${user.handle} (${user.followers.toLocaleString()} followers): no recent replies to learn from. Reply to a few posts, then retry.`); return; }
          const voice = buildVoiceProfile(user.handle, samples);
          const ta = document.getElementById("xvoice") as HTMLTextAreaElement | null;
          if (ta) {
            const profile = document.getElementById("shared-conversation-profile") as HTMLDetailsElement | null;
            const voiceSettings = document.getElementById("conversation-voice") as HTMLDetailsElement | null;
            if (profile) profile.open = true;
            if (voiceSettings) voiceSettings.open = true;
            ta.value = voice; ta.scrollIntoView({ block: "center" });
          }
          await chrome.storage.local.set({ [CONFIG.X_VOICE_KEY]: voice });
          toast(`Learned your voice from ${samples.length} repl${samples.length === 1 ? "y" : "ies"} by @${user.handle}. Review the voice box, then Save.`);
        } catch {
          toast("Voice-learning failed. Check your RapidAPI key.");
        } finally {
          btn.disabled = false; btn.textContent = orig ?? "Learn my voice";
        }
        break;
      }
      case "add-product": {
        document.getElementById("prodrows")?.insertAdjacentHTML("beforeend", productRow());
        (document.querySelector("#prodrows .prodrow:last-child .pname") as HTMLInputElement | null)?.focus();
        break;
      }
      case "del-product": {
        el.closest(".prodrow")?.remove();
        await saveProducts(); // persist immediately so it can't reappear on reopen
        toast("Product removed.");
        break;
      }
      case "gx-declare": {
        const variable = ((document.getElementById("gxvar") as HTMLSelectElement | null)?.value ?? "bio") as ProfileChangeVariable;
        const dateStr = (document.getElementById("gxdate") as HTMLInputElement | null)?.value ?? "";
        const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
        if (!parts) { toast("Pick the date you made the change."); break; }
        const changedAt = new Date(+parts[1], +parts[2] - 1, +parts[3], 12).getTime(); // local noon dodges timezone edges
        const g = await loadGrowthStore();
        if (!g) { toast("No growth history yet — set your handle and open Goobi's dock on x.com first, so there is data to compare."); break; }
        const res = declareProfileChange(g.store, variable, changedAt, Date.now());
        if (res.error) { toast(res.error); break; }
        await chrome.storage.local.set({ [g.key]: mergeGrowthStores(g.store, res.store, g.owner, Date.now()) });
        await refresh();
        toast(`Logged the ${profileChangeLabel(variable).toLowerCase()} change — collecting the ${PROFILE_CHANGE_WINDOW_DAYS}-day after-window. Change nothing else on the profile meanwhile.`);
        break;
      }
      case "gx-invalidate": {
        const pcId = el.dataset.id; // string experiment id — not the numeric `id` above
        if (!pcId) break;
        if (!window.confirm("Void this read? Use this when more than one thing changed — neither change can be attributed, and Goobi records that honestly instead of guessing.")) break;
        const g = await loadGrowthStore();
        if (!g) break;
        const updated = invalidateProfileChange(g.store, pcId, "More than one thing changed inside the window, so no before/after can be attributed to the declared variable.", Date.now());
        await chrome.storage.local.set({ [g.key]: mergeGrowthStores(g.store, updated, g.owner, Date.now()) });
        await refresh();
        toast("Read voided — one variable at a time next run.");
        break;
      }
    }
  } catch (err) {
    console.error("action failed", el.dataset.action, err);
    toast("Something went wrong — try again.");
    if (el.dataset.action === "advise") top().innerHTML = `<div class="empty">Couldn't reach the suggestion service.</div>`;
  }
}

let searchTabs: chrome.tabs.Tab[] = [];
async function onInput(e: Event) {
  const target = e.target as HTMLElement;
  if (target.id !== "q" || !IS_EXT) return;
  const q = (target as HTMLInputElement).value.trim().toLowerCase();
  if (!q) { top().innerHTML = ""; return; }
  if (!searchTabs.length) searchTabs = await chrome.tabs.query({ currentWindow: true });
  const hits = searchTabs
    .filter((t) => (t.title ?? "").toLowerCase().includes(q) || (t.url ?? "").toLowerCase().includes(q))
    .slice(0, 8);
  top().innerHTML = hits.length
    ? `<div class="list">${hits.map((t) => `<div class="li click" role="button" tabindex="0" data-action="focus-tab" data-id="${t.id}"><div class="grow"><div class="name trunc">${esc(t.title ?? "")}</div><div class="sub trunc">${esc(t.url ?? "")}</div></div></div>`).join("")}</div>`
    : `<div class="empty">No matches.</div>`;
}

async function onChange(e: Event) {
  if (!IS_EXT) return;
  const target = e.target as HTMLInputElement;
  if (target.id === "xanalyticscsv") {
    const file = target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) { postingImportState = { kind: "error", message: "That CSV is over 10 MB. Export a shorter X analytics range and retry." }; await refresh(); return; }
      const saved = await chrome.storage.local.get([CONFIG.X_MY_HANDLE_KEY, CONFIG.X_POSTING_MODEL_KEY]);
      const handle = ((saved[CONFIG.X_MY_HANDLE_KEY] as string) || "").trim().replace(/^@+/, "");
      if (!handle) { postingImportState = { kind: "error", message: "Set and save your X handle before importing analytics." }; await refresh(); return; }
      if (isPersonalPostingModel(saved[CONFIG.X_POSTING_MODEL_KEY]) && !window.confirm("Replace the current personal posting model with this CSV?")) return;
      postingImportState = { kind: "loading", message: "Reading and aggregating the CSV in this browser…" };
      await refresh();
      const model = buildPersonalPostingModel(await file.text(), handle);
      await chrome.storage.local.set({ [CONFIG.X_POSTING_MODEL_KEY]: model });
      postingImportState = null;
      await refresh();
      toast(`Model ready: ${model.originals.posts} originals and ${model.replies.posts} replies learned for @${model.ownerHandle}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not read that analytics CSV.";
      postingImportState = { kind: "error", message };
      await refresh();
      toast(message);
    } finally {
      target.value = ""; // allow selecting the same export again after a correction
    }
  } else if (target.id === "smart") {
    if (target.checked && !(await chrome.storage.local.get(CONFIG.ANTHROPIC_KEY_KEY))[CONFIG.ANTHROPIC_KEY_KEY]) {
      target.checked = false;
      toast("Add your Anthropic key before turning on Smart mode.");
      return;
    }
    await chrome.storage.local.set({ [CONFIG.SMART_ENABLED_KEY]: target.checked });
    await refresh();
    toast(target.checked ? "Smart mode on — Claude will group & advise." : "Smart mode off — local only.");
  } else if (target.id === "dedupe") {
    await chrome.storage.local.set({ [CONFIG.AUTO_DEDUPE_KEY]: target.checked });
    toast(target.checked ? "Auto-merge duplicates on." : "Auto-merge off.");
  } else if (target.id === "xon") {
    if (target.checked) {
      const gate = await chrome.storage.local.get([CONFIG.X_DATA_CONSENT_KEY, CONFIG.ANTHROPIC_KEY_KEY]);
      if (gate[CONFIG.X_DATA_CONSENT_KEY] !== "v1") {
        target.checked = false; toast("Review and accept the X data disclosure first."); return;
      }
      if (!gate[CONFIG.ANTHROPIC_KEY_KEY]) {
        target.checked = false; toast("Add your Anthropic key before turning on the X copilot."); return;
      }
    }
    await chrome.storage.local.set({ [CONFIG.X_COPILOT_KEY]: target.checked });
    toast(target.checked ? "X copilot on — reload x.com to apply." : "X copilot off — reload x.com.");
  } else if (target.id === "lion") {
    if (target.checked) {
      const gate = await chrome.storage.local.get([CONFIG.LI_DATA_CONSENT_KEY, CONFIG.ANTHROPIC_KEY_KEY, CONFIG.X_NICHE_KEY, CONFIG.LI_STRATEGY_KEY]);
      if (gate[CONFIG.LI_DATA_CONSENT_KEY] !== LI_CONSENT_VERSION) {
        target.checked = false; toast("Review and accept the LinkedIn data disclosure first."); return;
      }
      if (!gate[CONFIG.ANTHROPIC_KEY_KEY]) {
        target.checked = false; toast("Add your Anthropic key before turning on the LinkedIn copilot."); return;
      }
      if (!String(gate[CONFIG.X_NICHE_KEY] || "").trim() && !linkedInStrategyConfigured(gate[CONFIG.LI_STRATEGY_KEY])) {
        target.checked = false;
        await chrome.storage.local.set({ [CONFIG.LI_COPILOT_KEY]: false });
        toast("Set your LinkedIn comment thesis or shared focus before turning on the LinkedIn copilot.");
        return;
      }
    }
    await chrome.storage.local.set({ [CONFIG.LI_COPILOT_KEY]: target.checked });
    toast(target.checked ? "LinkedIn copilot on." : "LinkedIn copilot off.");
  }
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
app.addEventListener("input", onInput);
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
