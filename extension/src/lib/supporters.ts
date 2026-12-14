/** Device-local relationship evidence. Only direct replies and mentions count.
 * A two-way activity label does not mean the accounts follow each other. */

import { isConfirmedReply, type LearnReply } from "./learn-stats";

const DAY_MS = 86_400_000;
const recencyW = (ageDays: number): number => Math.pow(0.5, Math.max(ageDays, 0) / 30); // HALF_LIFE_DAYS=30

export const N_MIN = 3;        // min scored events to rank/label an account
export const ROW_THIN = 3;
export const GLOBAL_THIN = 12; // below this many total scored events, show only "still learning"
const HI = 0.5, LO = 0.2;      // mutual/fan/one-way thresholds on the squashed axes
const RING_WINDOW = 8, RING_PCT = 0.4; // closed-loop (pod) detector
// FIXED squash references (NOT the cohort mean) so a pair's label can't shift when an unrelated
// account joins — the invariance the reciprocity contract promises. SUP_REF ≈ "a clear supporter"
// in recency-weighted engagements; INVEST_REF ≈ the neutral reply-quality mean.
export const SUP_REF = 4;
export const INVEST_REF = 0.5;

export type EngagedKind = "reply" | "mention" | "repost" | "like";
const SCORED: Record<EngagedKind, boolean> = { reply: true, mention: true, repost: false, like: false };

/** "reply" identifies the recipient. Its scope separately identifies what they replied to.
 * Only a verified original parent can establish a visit to one of the owner's posts. */
export type ReplyScope = "original" | "thread" | "unknown";
export interface EngagedRecord {
  legacy?: boolean; ownerHandle?: string; at: number; handle: string; kind: EngagedKind;
  postId?: string; replyToId?: string; replyScope?: ReplyScope;
  followers?: number; avatar?: string; name?: string; text?: string; key: string;
}
export interface SupporterAgg {
  handle: string; support: number; nSup: number; activeDays: number; replyDays: number;
  lastReplyAt: number; replyWeight: number; events: number; replies: number; mentions: number;
  originalPosts: number; originalDays: number; originalWeight: number; lastOriginalAt: number; threadReplies: number;
  likes: number; reposts: number; followers?: number; avatar?: string; name?: string; lastAt: number;
}
export interface SupportResult { supporters: Record<string, SupporterAgg>; muSup: number; totalScored: number; }
export type Rel = "mutual" | "fan" | "one-way-you" | "acquaintance";

const statusId = (id: unknown): id is string => typeof id === "string" && /^\d+$/.test(id);
const dayOf = (at: number): number => Math.floor(at / DAY_MS);
const visitWeight = (dates: Map<number, number>, now: number): number => {
  let weight = 0;
  for (const [day, credit] of dates) weight += credit * 0.5 ** ((dayOf(now) - day) / 14);
  return weight;
};
type SurfaceRisk = (text: string) => string | undefined;

/** A long discussion is one visit. Credit a person once per original parent, on the first
 * observed date, even when a later reply to that same post arrives after fresh outreach. */
function originalVisits(records: EngagedRecord[], surfaceRisk?: SurfaceRisk) {
  const first = new Map<string, { at: number; credit: number }>();
  let lastAt = 0;
  for (const e of records) {
    if (e.kind !== "reply" || e.legacy || e.replyScope !== "original" || !statusId(e.replyToId) ||
        !statusId(e.postId) || e.replyToId === e.postId) continue;
    const risk = e.text && surfaceRisk?.(e.text);
    if (risk === "promotional") continue;
    const credit = risk === "generic" ? 0.5 : 1;
    const prev = first.get(e.replyToId);
    if (!prev || dayOf(e.at) < dayOf(prev.at)) first.set(e.replyToId, { at: e.at, credit });
    else if (dayOf(e.at) === dayOf(prev.at)) {
      prev.credit = Math.max(prev.credit, credit);
      prev.at = Math.min(prev.at, e.at);
    }
    lastAt = Math.max(lastAt, e.at);
  }
  const dates = new Map<number, number>();
  for (const { at, credit } of first.values()) dates.set(dayOf(at), Math.max(credit, dates.get(dayOf(at)) ?? 0));
  return { first, dates, lastAt };
}

/** An observed association, never evidence that outreach caused a reply. The caller supplies
 * one owner's ledger. Reject unconfirmed drafts, answers to inbound posts, same-day replies,
 * repeat comments on the same original and thread continuations. Overlapping seven-day
 * windows still credit each new original at most once. Missing outcomes stay unobserved. */
export interface OriginalReturn { posts: number; days: number; lastAt: number; weight: number }
export function originalReturns(inbound: EngagedRecord[], confirmed: (LearnReply & { postId?: string; ownerHandle?: string })[],
    owner: string, now: number, surfaceRisk?: SurfaceRisk): Record<string, OriginalReturn> {
  const out: Record<string, OriginalReturn> = Object.create(null);
  const me = inboundHandle(owner);
  if (!me) return out;
  const owned = inbound.filter(e => inboundHandle(e.ownerHandle) === me && Number.isFinite(e.at) && e.at <= now && now - e.at <= 60 * DAY_MS);
  const answers = new Set(owned.map(e => e.postId).filter(statusId));
  const outreach = new Map<string, number[]>();
  for (const r of confirmed) {
    const handle = inboundHandle(r.author);
    if (!handle || handle === me || !Number.isFinite(r.at) || r.at > now || now - r.at > 60 * DAY_MS ||
        !isConfirmedReply(r) || (r.ownerHandle && inboundHandle(r.ownerHandle) !== me) ||
        r.lane === "inbound" || r.source === "showed-up" || (r.postId && answers.has(r.postId))) continue;
    (outreach.get(handle) ?? outreach.set(handle, []).get(handle)!).push(r.at);
  }
  const by = new Map<string, EngagedRecord[]>();
  for (const e of owned) {
    const handle = inboundHandle(e.handle);
    if (outreach.has(handle)) (by.get(handle) ?? by.set(handle, []).get(handle)!).push(e);
  }
  for (const [handle, records] of by) {
    const visits = originalVisits(records, surfaceRisk);
    let posts = 0, lastAt = 0;
    const dates = new Map<number, number>();
    for (const { at, credit } of visits.first.values()) {
      if (!outreach.get(handle)!.some(t => dayOf(t) < dayOf(at) && at - t <= 7 * DAY_MS)) continue;
      posts++;
      lastAt = Math.max(lastAt, at);
      dates.set(dayOf(at), Math.max(credit, dates.get(dayOf(at)) ?? 0));
    }
    if (posts) out[handle] = { posts, days: dates.size, lastAt, weight: visitWeight(dates, now) };
  }
  return out;
}

/** Count raw events for display, but only the newest scored event on each UTC date
 * earns weight. One busy thread cannot manufacture a history of return visits. */
export function aggregateSupporters(inbound: EngagedRecord[], now: number, surfaceRisk?: (text: string) => string | undefined): SupportResult {
  const by = new Map<string, EngagedRecord[]>();
  let totalScored = 0;
  for (const e of inbound) {
    const handle = inboundHandle(e.handle);
    if (!handle || !Number.isFinite(e.at) || e.at > now || now - e.at > 60 * DAY_MS) continue;
    (by.get(handle) ?? by.set(handle, []).get(handle)!).push(e);
    if (SCORED[e.kind]) totalScored++;
  }

  const supporters: Record<string, SupporterAgg> = Object.create(null);
  for (const [handle, evs] of by) {
    let sw = 0, lastAt = 0, followers: number | undefined, fAt = -1, avatar: string | undefined, name: string | undefined;
    let replies = 0, mentions = 0, likes = 0, reposts = 0;
    const days = new Map<number, number>(), replyDates = new Map<number, number>();
    let lastReplyAt = 0;
    for (const e of evs) {
      if (e.kind === "reply") replies++; else if (e.kind === "mention") mentions++; else if (e.kind === "like") likes++; else reposts++;
      if (!SCORED[e.kind]) continue;
      if (e.at > lastAt) { lastAt = e.at; avatar = e.avatar ?? avatar; name = e.name ?? name; }
      if (e.followers != null && e.at >= fAt) { followers = e.followers; fAt = e.at; }
      const day = Math.floor(e.at / DAY_MS);
      days.set(day, Math.max(e.at, days.get(day) ?? e.at));
      if (e.kind === "reply") {
        // Only the best interaction per day counts. Short specific replies still
        // get full credit. A bare reaction carries some presence, but less signal.
        const credit = e.text && surfaceRisk?.(e.text) === "generic" ? 0.5 : 1;
        replyDates.set(day, Math.max(credit, replyDates.get(day) ?? 0));
        lastReplyAt = Math.max(lastReplyAt, e.at);
      }
    }
    for (const at of days.values()) sw += recencyW((now - at) / DAY_MS);
    if (sw <= 0) continue; // like/repost-only accounts can't be scored — they don't rank (honest)
    // Follower count describes audience size, not the strength of a relationship.
    // Separate the ranking signal from historical activity counts and labels.
    // Two-week half-life keeps old visits from looking like a current connection.
    const replyWeight = visitWeight(replyDates, now);
    const originals = originalVisits(evs, surfaceRisk);
    const threadReplies = evs.filter(e => e.kind === "reply" && !e.legacy && e.replyScope === "thread").length;
    const support = sw;
    supporters[handle] = {
      originalPosts: originals.first.size, originalDays: originals.dates.size, lastOriginalAt: originals.lastAt,
      originalWeight: visitWeight(originals.dates, now), threadReplies, handle, support, nSup: sw, activeDays: days.size, replyDays: replyDates.size, lastReplyAt, replyWeight, events: evs.length, replies, mentions, likes, reposts, followers, avatar, name, lastAt };
  }
  const vals = Object.values(supporters);
  const muSup = vals.length ? vals.reduce((s, x) => s + x.support, 0) / vals.length : 0; // informational only — fuseMutual uses the FIXED SUP_REF, not this
  return { supporters, muSup, totalScored };
}

const conf = (n: number): 0 | 1 | 2 | 3 => (n >= 8 ? 3 : n >= 3 ? 2 : n >= 1 ? 1 : 0);
export interface SupporterRow extends SupporterAgg { confidence: 0 | 1 | 2 | 3; thin: boolean; }
export function rankSupporters(r: SupportResult, max = 5): { ranked: SupporterRow[]; learning: SupporterRow[]; totalScored: number } {
  const rows = Object.values(r.supporters).map((s) => ({ ...s, confidence: conf(s.nSup), thin: s.nSup < ROW_THIN }));
  const ranked = rows.filter((s) => s.nSup >= N_MIN).sort((a, b) => b.replyWeight - a.replyWeight || b.support - a.support);
  const learning = rows.filter((s) => s.nSup < N_MIN).sort((a, b) => b.nSup - a.nSup);
  return { ranked: ranked.slice(0, max), learning, totalScored: r.totalScored };
}

/** Cohort-invariant squash: x/(x+ref) with a FIXED reference (SUP_REF / INVEST_REF constants, NOT
 *  the live cohort mean), so a pair's label can't shift just because an unrelated account joins. */
const squash = (x: number, ref: number): number => (x + ref <= 0 ? 0 : Math.max(x, 0) / (Math.max(x, 0) + Math.max(ref, 1e-9)));
export interface InvestLike { accounts: Record<string, { invest: number; nEff: number }>; muInvest: number; }
export interface MutualInfo { rel: Rel; mutual: number; balance: number; }

/** Fuse "who you show up with" (learn-stats invest) with "who shows up for you" (support)
 *  into a stable relationship label per handle. Both sides gated by N_MIN before a claim. */
export function fuseMutual(inv: InvestLike, sup: SupportResult): Record<string, MutualInfo> {
  const out: Record<string, MutualInfo> = {};
  const handles = new Set([...Object.keys(inv.accounts), ...Object.keys(sup.supporters)]);
  for (const h of handles) {
    const a = inv.accounts[h]; const s = sup.supporters[h];
    const nInvest = a?.nEff ?? 0, nSup = s?.nSup ?? 0;
    const investN = squash(a?.invest ?? 0, INVEST_REF); // FIXED ref → cohort-invariant (was inv.muInvest)
    const supportN = squash(s?.support ?? 0, SUP_REF);  // FIXED ref → cohort-invariant (was sup.muSup)
    let rel: Rel = "acquaintance";
    if (investN >= HI && supportN >= HI && nInvest >= N_MIN && nSup >= N_MIN && s?.replyDays >= 2) rel = "mutual";
    else if (supportN >= HI && investN < LO && nSup >= N_MIN) rel = "fan";
    else if (investN >= HI && supportN < LO && nInvest >= N_MIN) rel = "one-way-you";
    out[h] = { rel, mutual: Math.sqrt(Math.max(investN, 0) * Math.max(supportN, 0)), balance: supportN - investN };
  }
  return out;
}

/** Reply cadence with one account (this week vs last), suppressed when the log is truncated. */
export function cadence(inbound: EngagedRecord[], handle: string, now: number, truncated: boolean): "up" | "flat" | "down" | null {
  if (truncated) return null;
  let last = 0, prev = 0;
  for (const e of inbound) { if (inboundHandle(e.handle) !== inboundHandle(handle) || !SCORED[e.kind]) continue; const d = (now - e.at) / DAY_MS; if (d < 7) last++; else if (d < 14) prev++; }
  if (!last && !prev) return null;
  if (!prev) return "up";
  const r = last / prev; return r >= 1.2 ? "up" : r <= 0.8 ? "down" : "flat";
}

/** The anti-pod guard: a CLOSED LOOP — a big share of your recent replies go to accounts who
 *  recently engaged you. This is a local diversity cue, not an X enforcement threshold. */
export function reciprocalConcentration(inbound: EngagedRecord[], outboundHandles: string[], now: number, sinceDays = 30): { pct: number; count: number } | null {
  const recent = outboundHandles.map(inboundHandle).filter(Boolean).slice(-RING_WINDOW);
  if (recent.length < RING_WINDOW) return null;
  const supporters = new Set(inbound.filter((e) => SCORED[e.kind] && e.at <= now && (now - e.at) / DAY_MS <= sinceDays).map((e) => inboundHandle(e.handle)));
  const loop = recent.filter((h) => supporters.has(h)).length;
  const pct = loop / recent.length;
  return pct >= RING_PCT ? { pct, count: loop } : null;
}

/** Canonical owner and participant identity across X DOM, search and reply-log records. */
function inboundHandle(raw: unknown): string {
  const handle = typeof raw === "string" ? raw.trim().replace(/^@+/, "").toLowerCase() : "";
  return /^[a-z0-9_]{1,15}$/.test(handle) ? handle : "";
}

/** A search page can include other users' replies, quoted posts and conversation context.
 * Require either an exact direct recipient or an actual mention in the outer text. */
export function inboundKind(owner: string, text: string, direct: boolean): "reply" | "mention" | undefined {
  const me = inboundHandle(owner);
  if (!me) return;
  if (direct) return "reply";
  if (new RegExp(`(?:^|[^a-z0-9_@])@${me}(?![a-z0-9_])`, "i").test(text.replace(/https?:\/\/\S+/gi, ""))) return "mention";
}

/** Enrich only the matching owner's direct replies. Other accounts, mentions and legacy
 * imports lack this proof even if their visible text happens to include the same handle. */
export function scopeInboundRecords(records: EngagedRecord[], owner: string, ownPostIds: ReadonlySet<string>, ownReplyIds?: ReadonlySet<string>): EngagedRecord[] {
  const me = inboundHandle(owner);
  if (!me) return records;
  let next: EngagedRecord[] | undefined;
  records.forEach((r, index) => {
    if (r.legacy || r.kind !== "reply" || inboundHandle(r.ownerHandle) !== me || !statusId(r.replyToId)
        || r.replyToId === r.postId || r.replyScope === "thread") return;
    const scope = ownReplyIds?.has(r.replyToId) ? "thread" : ownPostIds.has(r.replyToId) ? "original" : undefined;
    if (!scope || r.replyScope === scope) return;
    next ??= records.slice();
    next[index] = { ...r, replyScope: scope };
  });
  return next ?? records;
}

/** A richer search or history observation may upgrade the same DOM status. A later
 * stale tab must not discard that proof. Resolve conflicting scopes conservatively. */
function evidenceStrength(rec: EngagedRecord): number {
  if (rec.legacy) return 0;
  if (rec.kind !== "reply") return 1;
  if (!rec.replyToId) return 2;
  return rec.replyScope === "thread" ? 5 : rec.replyScope === "original" ? 4 : 3;
}

/** Bounded flat storage (also read by the popup). Stamping each event allows two accounts
 * to be mentioned by the same status without sharing their histories or completion state.
 * Old arrays predate the stamp and can only be attributed during migration. */
export const SUPPORTERS_MAX = 5000;
export function mergeInboundRecords(raw: unknown, local: EngagedRecord[], now: number, legacyOwner = ""): EngagedRecord[] {
  const byKey = new Map<string, EngagedRecord>();
  for (const rec of [...(Array.isArray(raw) ? raw : []), ...local]) {
    if (!rec || (rec.text != null && typeof rec.text !== "string") || !Number.isFinite(rec.at) || rec.at > now || now - rec.at > 60 * DAY_MS) continue;
    const ownerHandle = inboundHandle(rec.ownerHandle ?? legacyOwner);
    const handle = inboundHandle(rec.handle);
    if (!ownerHandle || !handle || handle === ownerHandle || !Object.hasOwn(SCORED, rec.kind)) continue;
    const key = rec.postId ?? rec.key;
    if (typeof key !== "string" || !key || (SCORED[rec.kind as EngagedKind] && !/^\d+$/.test(key))) continue;
    const id = ownerHandle + ":" + key;
    const previous = byKey.get(id);
    const next: EngagedRecord = { ...rec, ...(!rec.ownerHandle ? { legacy: true } : {}), ownerHandle, handle, key,
      postId: rec.postId ?? (SCORED[rec.kind as EngagedKind] ? key : undefined) };
    if (next.legacy || next.kind !== "reply" || !statusId(next.replyToId) || next.replyToId === key) {
      delete next.replyToId;
      delete next.replyScope;
    } else if (next.replyScope !== "thread" && next.replyScope !== "original") next.replyScope = "unknown";
    if (previous && evidenceStrength(previous) >= evidenceStrength(next)) continue;
    byKey.set(id, next);
  }
  return [...byKey.values()].sort((a, b) => a.at - b.at || a.key.localeCompare(b.key) || a.ownerHandle!.localeCompare(b.ownerHandle!)).slice(-SUPPORTERS_MAX);
}

export interface SearchTweetLite {
  id: string; author: string; name?: string; text: string; postedAt?: number; followers?: number; avatar?: string;
  isReply: boolean; conversationId?: string; replyToId?: string; replyToUserId?: string; replyToHandle?: string; isRepost?: boolean;
}
export function inboundFromSearch(tweets: SearchTweetLite[], owner: string, known: Set<string> | Map<string, EngagedRecord>, now: number, maxAgeDays = 60,
    evidence: { ownerId?: string; ownPostIds?: ReadonlySet<string>; ownReplyIds?: ReadonlySet<string> } = {}): EngagedRecord[] {
  const me = inboundHandle(owner);
  if (!me) return [];
  const cut = now - maxAgeDays * DAY_MS;
  const out: EngagedRecord[] = [];
  const seen = new Set<string>();
  for (const t of tweets) {
    if (!t?.id || !/^\d+$/.test(t.id) || t.isRepost || seen.has(t.id) || (!("get" in known) && known.has(t.id))) continue;
    const handle = inboundHandle(t.author);
    const at = t.postedAt;
    if (!handle || handle === me || !t.text || at == null || !Number.isFinite(at) || at < cut || at > now) continue;
    const parent = statusId(t.replyToId) && t.replyToId !== t.id ? t.replyToId : undefined;
    const root = statusId(t.conversationId) ? t.conversationId : undefined;
    const ownOriginal = !!parent && !!evidence.ownPostIds?.has(parent);
    const ownReply = !!parent && !!evidence.ownReplyIds?.has(parent);
    const direct = t.replyToUserId && evidence.ownerId ? t.replyToUserId === evidence.ownerId
      : t.replyToHandle ? inboundHandle(t.replyToHandle) === me : ownOriginal || ownReply;
    const kind = inboundKind(me, t.text, direct);
    if (!kind) continue;
    const rec: EngagedRecord = { at, ownerHandle: me, handle, kind, postId: t.id, key: t.id, name: t.name,
      avatar: t.avatar, followers: t.followers, text: t.text.slice(0, 240) };
    if (direct && parent) {
      rec.replyToId = parent;
      rec.replyScope = ownReply || (root && root !== parent) ? "thread"
        : ownOriginal || root === parent ? "original" : "unknown";
    }
    const prior = "get" in known ? known.get(t.id) : undefined;
    if (prior && inboundHandle(prior.ownerHandle) === me && evidenceStrength(prior) >= evidenceStrength(rec)) continue;
    seen.add(t.id);
    out.push(rec);
  }
  return out.sort((a, b) => a.at - b.at);
}
