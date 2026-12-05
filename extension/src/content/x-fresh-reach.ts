/**
 * Fresh Reach radar (X content script): discover larger accounts through governed Top + Latest
 * searches, keep a persistent per-niche/per-owner radar of them, and persist the author-reach and
 * radar caches across sessions. Pure scoring lives in ../lib/fresh-reach.ts; this file is the
 * stateful content-script half. Split out of x-copilot.ts, which still owns the dock UI.
 */
import { CONFIG } from "../lib/config";
import { parseTimelineTweets, nicheSearchQuery, type TwttrTweet } from "../lib/twttr";
import { looksLikeRT, isEnglish, isBait } from "../lib/idea-quality";
import { AUTHOR_REACH_TTL_MS, HEAVY_HITTER_TTL_MS } from "../lib/twttr-policy";
import { FRESH_REACH_TOP_LENSES, freshReachCounterTotal, freshReachPostSignals, mergeFreshReachCounters, strongestFreshReachEvidence, type FreshReachShortlistAccount } from "../lib/fresh-reach";
import {
  authorReach, currentFreshReachShortlist, getLocal, getSelf, myFollowers, myHandle, normalizeWatchHandle,
  renderDock, safeSet, selfHandle, send, toast, xNiche,
  type HeavyHitterEntry, type HeavyHitterStore, type TwttrGetResponse,
} from "./x-copilot";

/* ---- Fresh Reach radar: discover larger accounts through governed Top + Latest searches ---- */
/** Cross-session persistence for the two coverage caches — implements the governor's stated v2.
 *  MERGE-into-stored (never overwrite: the long-session memory bound clears the in-memory maps,
 *  and a plain write would wipe the compounding history), prune past-TTL on both load and write,
 *  cap sizes. authorReach is PUBLIC author data (no owner stamp); heavyHitters is derived from
 *  the user's niche QUERY, so it's stamped with the niche and flushed when the niche changes. */
const REACH_PERSIST_MAX = 600, HEAVY_PERSIST_MAX = 400;
type ReachEntry = { followers?: number; following?: number; bio?: string; at: number };
export function mergeHeavyHitterEntry(stored: HeavyHitterEntry | undefined, live: HeavyHitterEntry): HeavyHitterEntry {
  if (!stored) return live;
  const allIds = [...new Set([...(stored.openingPostIds ?? []), ...(live.openingPostIds ?? [])])];
  const ids = allIds.slice(-20);
  const checkCounts = mergeFreshReachCounters(stored.checkCounts, live.checkCounts, stored.checks ?? 0, live.checks ?? 0);
  const openingBaseCount = Math.max(
    stored.openingBaseCount ?? stored.strongOpenings ?? stored.openingPostIds?.length ?? 0,
    live.openingBaseCount ?? live.strongOpenings ?? live.openingPostIds?.length ?? 0,
  );
  const openingEventIds = [...new Set([...(stored.openingEventIds ?? []), ...(live.openingEventIds ?? [])])];
  const liveIsNewer = (live.lastSeenAt ?? live.at ?? 0) >= (stored.lastSeenAt ?? stored.at ?? 0);
  const shortlist = (live.shortlistAt ?? 0) >= (stored.shortlistAt ?? 0) ? live : stored;
  const now = Date.now();
  const storedFallback = stored.lastSeenAt ?? stored.discoveredAt ?? stored.at;
  const liveFallback = live.lastSeenAt ?? live.discoveredAt ?? live.at;
  const distribution = strongestFreshReachEvidence(
    { value: stored.distributionScore, observedAt: stored.distributionObservedAt ?? storedFallback },
    { value: live.distributionScore, observedAt: live.distributionObservedAt ?? liveFallback },
    now,
  );
  const viewRate = strongestFreshReachEvidence(
    { value: stored.viewRate, observedAt: stored.viewRateObservedAt ?? storedFallback },
    { value: live.viewRate, observedAt: live.viewRateObservedAt ?? liveFallback },
    now,
  );
  const peakViews = strongestFreshReachEvidence(
    { value: stored.peakViews, observedAt: stored.peakViewsObservedAt ?? storedFallback },
    { value: live.peakViews, observedAt: live.peakViewsObservedAt ?? liveFallback },
    now,
  );
  const peakEngagements = strongestFreshReachEvidence(
    { value: stored.peakEngagements, observedAt: stored.peakEngagementsObservedAt ?? storedFallback },
    { value: live.peakEngagements, observedAt: live.peakEngagementsObservedAt ?? liveFallback },
    now,
  );
  return {
    ...stored, ...live,
    followers: liveIsNewer ? live.followers : stored.followers,
    engRate: liveIsNewer ? live.engRate : stored.engRate,
    n: Math.max(stored.n, live.n),
    at: Math.max(stored.at ?? 0, live.at ?? 0) || undefined,
    discoveredAt: Math.min(stored.discoveredAt ?? Infinity, live.discoveredAt ?? Infinity) === Infinity ? undefined : Math.min(stored.discoveredAt ?? Infinity, live.discoveredAt ?? Infinity),
    lastSeenAt: Math.max(stored.lastSeenAt ?? 0, live.lastSeenAt ?? 0) || undefined,
    lastCheckedAt: Math.max(stored.lastCheckedAt ?? 0, live.lastCheckedAt ?? 0) || undefined,
    checkCounts: Object.keys(checkCounts).length ? checkCounts : undefined,
    checks: freshReachCounterTotal(checkCounts) || undefined,
    openingPostIds: ids.length ? ids : undefined,
    openingBaseCount: openingBaseCount || undefined,
    openingEventIds: openingEventIds.length ? openingEventIds : undefined,
    strongOpenings: Math.max(openingBaseCount + openingEventIds.length, allIds.length, stored.strongOpenings ?? 0, live.strongOpenings ?? 0) || undefined,
    distributionScore: distribution.value,
    distributionObservedAt: distribution.observedAt,
    viewRate: viewRate.value,
    viewRateObservedAt: viewRate.observedAt,
    peakViews: peakViews.value,
    peakViewsObservedAt: peakViews.observedAt,
    peakEngagements: peakEngagements.value,
    peakEngagementsObservedAt: peakEngagements.observedAt,
    source: stored.source === "top" || live.source === "top" ? "top" : (live.source ?? stored.source),
    shortlisted: shortlist.shortlisted,
    replyViewOutcomes: shortlist.replyViewOutcomes,
    replyViewScore: shortlist.replyViewScore,
    bestReplyViews: shortlist.bestReplyViews,
    shortlistAt: shortlist.shortlistAt,
  };
}
async function persistReachCaches(): Promise<void> {
  // Two-tab note: this read-modify-write can drop the OTHER tab's increments (both merge from the
  // same stored snapshot; last writer wins). Accepted — every entry is a TTL'd, refetchable cache.
  const now = Date.now();
  // authorReach: merge fresh, real entries (pending/failed are session-only states, never persisted)
  const storedR = (await getLocal(CONFIG.X_AUTHOR_REACH_KEY)) as Record<string, ReachEntry> | undefined;
  const mergedR: Record<string, ReachEntry> = {};
  for (const [k, v] of Object.entries(storedR ?? {})) if (v && now - v.at < AUTHOR_REACH_TTL_MS) mergedR[k] = v;
  for (const [k, v] of authorReach) if (!v.pending && !v.failed && now - v.at < AUTHOR_REACH_TTL_MS) mergedR[k] = { followers: v.followers, following: v.following, bio: v.bio, at: v.at };
  const rKeys = Object.keys(mergedR);
  if (rKeys.length > REACH_PERSIST_MAX) for (const k of rKeys.sort((a, b) => mergedR[a].at - mergedR[b].at).slice(0, rKeys.length - REACH_PERSIST_MAX)) delete mergedR[k];
  safeSet({ [CONFIG.X_AUTHOR_REACH_KEY]: mergedR });
  // heavyHitters: same merge, stamped with the niche that produced it
  const niche = xNiche.trim();
  const ownerHandle = normalizeWatchHandle(await myHandle() || getSelf());
  if (niche && ownerHandle) {
    const storedH = (await getLocal(CONFIG.X_HEAVY_HITTERS_KEY)) as HeavyHitterStore | undefined;
    const mergedH: Record<string, HeavyHitterEntry> = {};
    if (storedH?.ownerHandle === ownerHandle && storedH.niche === niche) for (const [k, v] of Object.entries(storedH.entries ?? {})) if (v?.at && now - v.at < HEAVY_HITTER_TTL_MS) mergedH[k] = v;
    for (const [k, v] of heavyHitters) if (v.at && now - v.at < HEAVY_HITTER_TTL_MS) mergedH[k] = mergeHeavyHitterEntry(mergedH[k], v);
    const hKeys = Object.keys(mergedH);
    if (hKeys.length > HEAVY_PERSIST_MAX) for (const k of hKeys.sort((a, b) => (mergedH[a].at ?? 0) - (mergedH[b].at ?? 0)).slice(0, hKeys.length - HEAVY_PERSIST_MAX)) delete mergedH[k];
    safeSet({ [CONFIG.X_HEAVY_HITTERS_KEY]: { ownerHandle, niche, entries: mergedH } });
  }
}
let persistReachTimer: number | undefined;
export function schedulePersistReach(): void {
  if (persistReachTimer) clearTimeout(persistReachTimer);
  persistReachTimer = setTimeout(() => { persistReachTimer = undefined; void persistReachCaches(); }, 2000) as unknown as number;
}

export let heavyHitters = new Map<string, HeavyHitterEntry>(); // persistent Fresh Reach radar: size, observed engagement, checks, and strong openings
export let heavyLoading = false;
export let showAllFreshRadar = false;
interface HeavyRefreshResult {
  discovered: number; total: number; budgetLimited: boolean;
  providerCalls: number; cacheHits: number;
  status?: number; error?: string;
}
const heavyFlights = new Map<string, Promise<HeavyRefreshResult>>();
export let heavyTried = false; // auto-discover once per session on entering Targets

/** Fold the max-10 settled reply-view keep-list into the durable radar. The reply ledger remains
 * the source of truth; these copied fields only keep API rotation/check timestamps useful. */
export function syncFreshReachShortlistIntoRadar(): FreshReachShortlistAccount[] {
  const shortlist = currentFreshReachShortlist();
  const desired = new Map(shortlist.map((winner) => [winner.handle, winner]));
  let changed = false;
  for (const [handle, entry] of heavyHitters) {
    const winner = desired.get(handle);
    if (!winner) {
      if (entry.shortlisted || entry.replyViewOutcomes != null || entry.replyViewScore != null || entry.bestReplyViews != null || entry.shortlistAt != null) {
        changed = true;
        delete entry.shortlisted;
        delete entry.replyViewOutcomes;
        delete entry.replyViewScore;
        delete entry.bestReplyViews;
        delete entry.shortlistAt;
      }
      continue;
    }
    desired.delete(handle);
    if (!entry.shortlisted || entry.followers !== winner.followers || entry.replyViewOutcomes !== winner.outcomes
      || entry.replyViewScore !== winner.replyViewScore || entry.bestReplyViews !== winner.bestReplyViews || entry.shortlistAt !== winner.lastOutcomeAt) changed = true;
    heavyHitters.set(handle, {
      ...entry,
      followers: winner.followers,
      at: Math.max(entry.at ?? 0, winner.lastOutcomeAt),
      discoveredAt: entry.discoveredAt ?? winner.lastOutcomeAt,
      shortlisted: true,
      replyViewOutcomes: winner.outcomes,
      replyViewScore: winner.replyViewScore,
      bestReplyViews: winner.bestReplyViews,
      shortlistAt: winner.lastOutcomeAt,
    });
    authorReach.set(winner.handle, { ...(authorReach.get(winner.handle) ?? { at: winner.lastOutcomeAt }), followers: winner.followers, at: Date.now() });
  }
  for (const winner of desired.values()) {
    if (!winner.followers) continue;
    changed = true;
    heavyHitters.set(winner.handle, {
      followers: winner.followers,
      engRate: 0,
      n: 0,
      at: winner.lastOutcomeAt,
      discoveredAt: winner.lastOutcomeAt,
      shortlisted: true,
      replyViewOutcomes: winner.outcomes,
      replyViewScore: winner.replyViewScore,
      bestReplyViews: winner.bestReplyViews,
      shortlistAt: winner.lastOutcomeAt,
    });
    authorReach.set(winner.handle, { followers: winner.followers, at: Date.now() });
  }
  if (changed) schedulePersistReach();
  return shortlist;
}

/** Fold niche-search authors into the persistent radar. Top and Latest are discovery evidence only;
 * every individual post still has to pass the strict live/content gates before it becomes a reply. */
export function captureFreshRadarTweets(tweets: readonly TwttrTweet[], source: "top" | "latest"): number {
  const now = Date.now();
  let discovered = 0;
  const grouped = new Map<string, { followers: number; observedAt: number; rates: number[]; viewRates: number[]; distribution: number[]; views: number[]; engagements: number[] }>();
  for (const tweet of tweets) {
    if (tweet.isReply || !tweet.author || !tweet.followers || tweet.followers < Math.max(2, myFollowers * 2)) continue;
    if (!tweet.text || looksLikeRT(tweet.text) || !isEnglish(tweet.text, tweet.lang) || isBait(tweet.text)) continue;
    const handle = tweet.author.toLowerCase();
    if (!/^[a-z0-9_]{1,15}$/.test(handle) || handle === selfHandle) continue;
    const snapshotAt = tweet.observedAt ?? now;
    const signals = freshReachPostSignals(tweet, snapshotAt);
    const engagementRate = signals.engagementRate ?? 0;
    const group = grouped.get(handle) ?? { followers: tweet.followers, observedAt: snapshotAt, rates: [], viewRates: [], distribution: [], views: [], engagements: [] };
    group.followers = tweet.followers;
    group.observedAt = Math.min(group.observedAt, snapshotAt); // conservative when snapshots are mixed
    group.rates.push(engagementRate);
    if (signals.viewRate != null) group.viewRates.push(signals.viewRate);
    group.distribution.push(signals.distributionScore);
    if (tweet.views != null) group.views.push(tweet.views);
    if (signals.engagements != null) group.engagements.push(signals.engagements);
    grouped.set(handle, group);
  }
  const robust = (values: number[]): number => {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const median = sorted[Math.floor((sorted.length - 1) / 2)];
    return 0.65 * sorted[sorted.length - 1] + 0.35 * median;
  };
  for (const [handle, group] of grouped) {
    const evidenceAt = group.observedAt;
    const previous = heavyHitters.get(handle);
    if (!previous) discovered++;
    const observedRate = robust(group.rates);
    const observedDistribution = robust(group.distribution);
    const observedViewRate = robust(group.viewRates);
    const fallback = previous?.lastSeenAt ?? previous?.discoveredAt ?? previous?.at;
    const distribution = strongestFreshReachEvidence(
      { value: previous?.distributionScore, observedAt: previous?.distributionObservedAt ?? fallback },
      { value: observedDistribution, observedAt: evidenceAt },
      now,
    );
    const viewRate = strongestFreshReachEvidence(
      { value: previous?.viewRate, observedAt: previous?.viewRateObservedAt ?? fallback },
      { value: observedViewRate, observedAt: group.viewRates.length ? evidenceAt : undefined },
      now,
    );
    const peakViews = strongestFreshReachEvidence(
      { value: previous?.peakViews, observedAt: previous?.peakViewsObservedAt ?? fallback },
      { value: group.views.length ? Math.max(...group.views) : undefined, observedAt: group.views.length ? evidenceAt : undefined },
      now,
    );
    const peakEngagements = strongestFreshReachEvidence(
      { value: previous?.peakEngagements, observedAt: previous?.peakEngagementsObservedAt ?? fallback },
      { value: group.engagements.length ? Math.max(...group.engagements) : undefined, observedAt: group.engagements.length ? evidenceAt : undefined },
      now,
    );
    heavyHitters.set(handle, {
      ...previous,
      followers: group.followers,
      engRate: source === "top" ? observedRate : (previous?.engRate ?? observedRate),
      distributionScore: distribution.value,
      distributionObservedAt: distribution.observedAt,
      viewRate: viewRate.value,
      viewRateObservedAt: viewRate.observedAt,
      peakViews: peakViews.value,
      peakViewsObservedAt: peakViews.observedAt,
      peakEngagements: peakEngagements.value,
      peakEngagementsObservedAt: peakEngagements.observedAt,
      n: source === "top" ? group.rates.length : (previous?.n ?? group.rates.length),
      at: Math.max(previous?.at ?? 0, evidenceAt),
      discoveredAt: previous?.discoveredAt ?? evidenceAt,
      lastSeenAt: Math.max(previous?.lastSeenAt ?? 0, evidenceAt),
      source: previous?.source === "top" ? "top" : source,
    });
    authorReach.set(handle, { ...(authorReach.get(handle) ?? { at: evidenceAt }), followers: group.followers, at: Math.max(authorReach.get(handle)?.at ?? 0, evidenceAt) });
  }
  if (heavyHitters.size > HEAVY_PERSIST_MAX) {
    const overflow = heavyHitters.size - HEAVY_PERSIST_MAX;
    const oldest = [...heavyHitters.entries()].sort((a, b) => (a[1].at ?? 0) - (b[1].at ?? 0)).slice(0, overflow);
    for (const [handle] of oldest) heavyHitters.delete(handle);
  }
  if (grouped.size) schedulePersistReach();
  return discovered;
}
/** Top search supplies account-discovery evidence and normalized observed distribution. A manual
 * Fresh hunt uses the focused niche query and up to two rotating exploration queries; the governor
 * still owns caching and monthly-budget enforcement for every request. */
export function findHeavyHitters(silent = false, queryOverride?: string | readonly string[]): Promise<HeavyRefreshResult> {
  const niche = xNiche.trim();
  if (!niche) return Promise.resolve({ discovered: 0, total: heavyHitters.size, budgetLimited: false, providerCalls: 0, cacheHits: 0 });
  const requested = Array.isArray(queryOverride) ? queryOverride : [queryOverride || nicheSearchQuery(niche)];
  const queries = [...new Set(requested.map((query) => query.trim()).filter(Boolean))].slice(0, FRESH_REACH_TOP_LENSES);
  const flightKey = queries.join("\n");
  const existing = heavyFlights.get(flightKey);
  if (existing) return existing;
  heavyLoading = true; if (!silent) renderDock();
  let flight!: Promise<HeavyRefreshResult>;
  flight = (async () => { try {
    // LIVE-VERIFIED 2026-07: the provider's Top tab REJECTS search operators (-filter:/lang: →
    // zero results) while honoring the OR-topic form — so the query is operator-FREE and the
    // quality filtering happens entirely in the client-side screen below (isBait/RT/lang), which
    // was already in place. (The operator suffix added in the "hardening" pass silently killed
    // this feature: 0 parsed → empty pool, no error.)
    const results = await Promise.all(queries.map((query) => send<TwttrGetResponse>({
      type: "TWTTR_GET", path: "search-v3", query: { type: "Top", count: "40", query }, intent: true,
    })));
    const providerCalls = results.reduce((sum, result) => sum + (result?.networkAttempts ?? (result?.network ? 1 : 0)), 0);
    const cacheHits = results.filter((result) => result?.cached).length;
    const successful = results.filter((result) => result?.ok);
    const firstFailure = results.find((result) => !result?.ok);
    const firstError = firstFailure?.error;
    if (!successful.length) {
      if (!silent) {
        if (firstError === "no-twttr-config") toast("Add your RapidAPI key in the Goobi panel to expand the Fresh Reach radar.");
        else if (firstError?.startsWith("budget-")) toast("Local/provider X-data safety budget nearly used — check RapidAPI for the billing-cycle reset.");
        else if ([401, 402, 403].includes(firstFailure?.status ?? 0)) toast(`Fresh Reach radar blocked (HTTP ${firstFailure?.status}) — the key is invalid or not subscribed to twitter241.`);
        else if (firstFailure?.status === 429 || firstError?.startsWith("provider-backoff")) toast("Fresh Reach radar is waiting for the provider rate-limit/backoff window to reset.");
        else toast("Couldn't expand the Fresh Reach radar — try again.");
      }
      return {
        discovered: 0, total: heavyHitters.size,
        budgetLimited: !!firstError?.startsWith("budget-"),
        providerCalls, cacheHits,
        status: firstFailure?.status, error: firstError,
      };
    }
    const now = Date.now();
    for (const [handle, value] of heavyHitters) if (!value.at || now - value.at >= HEAVY_HITTER_TTL_MS) heavyHitters.delete(handle);
    const discovered = captureFreshRadarTweets(results.flatMap((result) => result?.ok
      ? parseTimelineTweets(result.data).map((post) => ({ ...post, observedAt: result.cachedAt ?? now }))
      : []), "top");
    return {
      discovered, total: heavyHitters.size,
      budgetLimited: results.some((result) => result?.error?.startsWith("budget-")),
      providerCalls, cacheHits,
    };
  } finally {
    if (heavyFlights.get(flightKey) === flight) heavyFlights.delete(flightKey);
    heavyLoading = heavyFlights.size > 0;
    if (!silent) renderDock();
  } })();
  heavyFlights.set(flightKey, flight);
  return flight;
}

/** Forget the radar when the scoring context (niche or X account) changes; re-discover lazily. */
export function resetFreshReachRadar(): void {
  heavyHitters = new Map(); heavyTried = false; showAllFreshRadar = false;
}
/** Auto-discover once per session on entering Targets. */
export function markFreshRadarTried(): void { heavyTried = true; }
export function toggleShowAllFreshRadar(): void { showAllFreshRadar = !showAllFreshRadar; }

