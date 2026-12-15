import { assessXContribution, xSurfaceRisk } from "./x-contribution";
import { X_PAYLOAD_LIMITS as limits } from "./x-policy";

const TARGET = 5;
const MAX_AGE = 24 * 60 * 60 * 1000;
const MAX_SKIPS = 100;

/** Enough of a qualified opportunity to reopen and draft without another feed scan. */
export interface DailyPick {
  id: string;
  author: string;
  text: string;
  score: number;
  reason: string;
  context?: string;
  postedAt?: number;
  name?: string;
  avatar?: string;
  verified?: boolean;
  followers?: number;
  replies?: number;
  likes?: number;
  views?: number;
  reposts?: number;
  quotes?: number;
  category?: string;
  source?: "feed" | "search" | "target" | "fresh-reach";
  anchor?: string;
  replyMove?: "add_detail" | "counterpoint" | "concrete_example" | "narrow_question" | "substantive_support";
  replyBrief?: string;
  risk?: "none" | "generic" | "promotional" | "context_mismatch" | "hostile";
  isReplyToOwnPost?: boolean;
}

export interface DailyFiveState {
  owner: string;
  day: string;
  picks: DailyPick[];
  done: string[];
  skipped: string[];
  blockedAuthors: string[];
  refreshedAt: number;
}

interface DailyFiveOptions {
  owner: string;
  now: number;
  /** Highest priority first, with the existing fit, recency and history signals applied. */
  ranked: readonly DailyPick[];
  isRegular?: (post: DailyPick) => boolean;
  confirmed?: ReadonlySet<string>;
  excludedAuthors?: ReadonlySet<string>;
  skip?: string;
  /** Marks this slot complete without claiming a confirmed reply. */
  done?: string;
  refresh?: boolean;
}

function handle(value: unknown): string {
  const name = typeof value === "string" ? value.trim().replace(/^@/, "").toLowerCase() : "";
  return /^[a-z0-9_]{1,15}$/.test(name) ? name : "";
}

export function dailyFiveKey(owner: string): string {
  return "xDailyFive:" + handle(owner);
}

function localDay(now: number): string {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const validId = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{0,24}$/.test(value);
const clip = (value: unknown, max: number) => typeof value === "string" ? value.slice(0, max) : undefined;
const count = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;

// Whitelist fields even for in-memory picks. Never copy products, draft state or
// arbitrary persisted data into the daily cache.
function snapshot(value: unknown, now: number): DailyPick | undefined {
  if (!value || typeof value !== "object") return;
  const p = value as DailyPick;
  if (!validId(p.id) || !handle(p.author) || !Number.isFinite(p.score) ||
      !p.postedAt || p.postedAt < 0 || !Number.isFinite(p.postedAt) || p.postedAt > now || now - p.postedAt >= MAX_AGE) return;
  const pick: DailyPick = {
    id: p.id, author: p.author.trim().replace(/^@/, ""), score: p.score, postedAt: p.postedAt,
    text: clip(p.text, limits.text) ?? "", context: clip(p.context, limits.context),
    reason: clip(p.reason, limits.reason) ?? "", category: clip(p.category, limits.category),
    name: clip(p.name, limits.author), verified: p.verified === true,
    avatar: typeof p.avatar === "string" && /^https:\/\/pbs\.twimg\.com\/profile_images\/[\w./-]{1,256}$/.test(p.avatar) ? p.avatar : undefined,
    replies: count(p.replies), likes: count(p.likes), views: count(p.views),
    reposts: count(p.reposts), quotes: count(p.quotes), followers: count(p.followers),
    source: p.source === "feed" || p.source === "search" || p.source === "target" || p.source === "fresh-reach" ? p.source : undefined,
    anchor: clip(p.anchor, limits.anchor), replyBrief: clip(p.replyBrief, limits.replyBrief),
    risk: p.risk, replyMove: p.replyMove, isReplyToOwnPost: p.isReplyToOwnPost === true,
  };
  if (!xSurfaceRisk(pick.text) && assessXContribution(pick).eligible) return pick;
}

function uniqueIds(value: unknown, max: number): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(validId))].slice(-max) : [];
}

export function readDailyFive(raw: unknown, owner: string, now: number): DailyFiveState {
  const state: DailyFiveState = {
    owner: handle(owner), day: localDay(now), picks: [], done: [], skipped: [], blockedAuthors: [], refreshedAt: 0,
  };
  const saved = raw as Partial<DailyFiveState> | undefined;
  if (!state.owner || !saved || saved.owner !== state.owner || saved.day !== state.day) return state;
  state.done = uniqueIds(saved.done, TARGET);
  state.skipped = uniqueIds(saved.skipped, MAX_SKIPS).filter(id => !state.done.includes(id));
  if (Array.isArray(saved.blockedAuthors)) {
    state.blockedAuthors = [...new Set(saved.blockedAuthors.map(handle).filter(Boolean))].slice(-(MAX_SKIPS + TARGET));
  }
  const refreshedAt = count(saved.refreshedAt);
  if (refreshedAt && refreshedAt <= now && localDay(refreshedAt) === state.day) {
    state.refreshedAt = refreshedAt;
  }
  const ids = new Set([...state.done, ...state.skipped]);
  const authors = new Set([state.owner, ...state.blockedAuthors]);
  if (Array.isArray(saved.picks)) {
    for (const value of saved.picks.slice(0, TARGET - state.done.length)) {
      const p = snapshot(value, now);
      if (!p || ids.has(p.id) || authors.has(handle(p.author))) continue;
      ids.add(p.id);
      authors.add(handle(p.author));
      state.picks.push(p);
    }
  }
  return state;
}

/** Fill holes without shuffling a list in use. Only a refresh reopens all
 * uncompleted slots. A skip replaces a person; done retires a slot. */
export function updateDailyFive(previous: DailyFiveState, options: DailyFiveOptions): DailyFiveState {
  const { owner, now, ranked, confirmed, skip, refresh, isRegular } = options;
  const state = readDailyFive(previous, owner, now);
  if (!state.owner) return state;
  if (refresh) state.refreshedAt = now;
  for (const pick of state.picks) {
    if (pick.id === options.done || confirmed?.has(pick.id)) state.done.push(pick.id);
    else if (pick.id === skip) state.skipped.push(pick.id);
    else continue;
    state.blockedAuthors.push(handle(pick.author));
  }
  state.skipped = state.skipped.slice(-MAX_SKIPS);
  state.blockedAuthors = state.blockedAuthors.slice(-(MAX_SKIPS + TARGET));

  const capacity = TARGET - state.done.length;
  const authors = new Set([state.owner, ...state.blockedAuthors]);
  options.excludedAuthors?.forEach(author => authors.add(handle(author)));
  const ids = new Set([...state.done, ...state.skipped]);
  const current = new Map(ranked.map(p => [p.id, p]));
  const remaining: DailyPick[] = [];
  const pinned: DailyPick[] = [];
  function collect(value: DailyPick, dest: DailyPick[]): void {
    if (ids.has(value.id) || confirmed?.has(value.id) || authors.has(handle(value.author))) return;
    const pick = snapshot(value, now);
    if (!pick) return;
    ids.add(pick.id);
    authors.add(handle(pick.author));
    dest.push(pick);
  }
  // A rescore (including a newly ineligible result) supersedes a cached copy.
  if (!refresh) for (const p of state.picks) collect(current.get(p.id) ?? p, pinned);
  if (pinned.length < capacity) {
    for (const p of ranked) collect(p, remaining);
    if (refresh) for (const p of state.picks) if (!current.has(p.id)) collect(p, remaining);
  }

  // Preserve the ranking within each group. No discovery quota when more
  // returning commenters qualify than there are slots.
  const regulars: DailyPick[] = [], others: DailyPick[] = [];
  for (const p of remaining) (isRegular?.(p) ? regulars : others).push(p);
  state.picks = [...pinned, ...regulars, ...others].slice(0, capacity);
  return state;
}
