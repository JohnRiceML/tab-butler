import { CONFIG } from "../lib/config";
import { archivableTabs, idleMinutes } from "../lib/heuristics";
import { replyPaceStatus, type RepLevel, type ReplyPaceLane } from "../lib/reply-hygiene";
import { DEFAULT_DAILY_GOALS, normalizeDailyGoals, type DailyGoals } from "../lib/daily-goals";
import { normalizeSoul } from "../lib/soul";
import { JEV_CONSENT_VERSION, type JevObservation } from "../lib/jev-review";
import { buildOutcomeDashboard, type OutcomeDashboardVM } from "../lib/outcome-dashboard";
import type { LearnReply } from "../lib/learn-stats";
import { isPersonalPostingModel, type PersonalPostingModel } from "../lib/posting-analytics";
import type { ProductItem } from "../lib/types";
import { LI_CONSENT_VERSION } from "../lib/linkedin-policy";
import { linkedInStrategyConfigured, normalizeLinkedInStrategy, type LinkedInStrategyV1 } from "../lib/linkedin-strategy";
import { IS_EXT, GROUP_HEX, gib, dayKeyOf, send } from "./popup-shared";

/** ViewData assembly for the popup: one read of tabs, memory and storage shaped for both panels. */

export interface GroupVM { title: string; hex: string; count: number; active: boolean; idle: number | undefined; }
export interface ViewData {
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
  outcomes: OutcomeDashboardVM; // measured-outcomes dashboard (pure shaping of the reply log)
  postingModel: PersonalPostingModel | null; // aggregate-only model imported locally from the owner's X analytics CSV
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

export const MOCK: ViewData = {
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

export async function getData(): Promise<ViewData> {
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
