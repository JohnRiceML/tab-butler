import type { SupporterInput } from "./reply-recommendation";
import { parseTimelineTweets, parseUser, type TwttrTweet } from "./twttr";
import { xSurfaceRisk } from "./x-contribution";

const DAY = 86_400_000;
const handleOf = (value: string) => typeof value === "string" && /^@?\w{1,15}$/.test(value.trim()) ? value.trim().replace(/^@/, "").toLowerCase() : "";
const validId = (value: string) => /^[1-9]\d{0,24}$/.test(value);

export interface DailyFivePage {
  ok?: boolean;
  data?: unknown;
  error?: string;
  status?: number;
  cachedAt?: number;
}

export interface DailyFiveSourceOptions {
  owner: string;
  now: number;
  /** The caller's owner-scoped evidence, never a global list of popular authors. */
  supporters: Readonly<Record<string, SupporterInput>>;
  lastReplies?: Readonly<Record<string, number>>;
  exclude?: ReadonlySet<string>;
  excludedAuthors?: ReadonlySet<string>;
  /** Still the same X user and active run, with ambient lookups permitted. */
  current: () => boolean;
  progress?: (processed: number, total: number) => void;
  fetchPage: (path: "user" | "user-tweets", query: Record<string, string>) => Promise<DailyFivePage | null | undefined>;
}

export interface DailyFiveSourceResult {
  posts: TwttrTweet[];
  selected: number;
  checked: number;
  /** Governed lookups including cache hits, not billable requests. */
  requests: number;
  error?: string;
  status?: number;
}

/** Match the community report's regulars. Concentration can pause broad boosts,
 * but verified comments on distinct originals still count. */
export function dailyRegulars({ owner, supporters, lastReplies, excludedAuthors, now }:
  Pick<DailyFiveSourceOptions, "owner" | "supporters" | "lastReplies" | "excludedAuthors" | "now">): string[] {
  const skip = new Set([handleOf(owner)]);
  for (const handle of excludedAuthors ?? []) skip.add(handleOf(handle));
  for (const [handle, at] of Object.entries(lastReplies ?? {})) {
    if (at <= now && now - at < DAY) skip.add(handleOf(handle));
  }
  const people = Object.entries(supporters)
    .map(([key, s]) => ({ handle: handleOf(key), posts: s.originalPosts ?? 0, days: s.originalDays ?? 0,
      last: s.lastOriginalAt ?? 0, weight: s.originalWeight ?? 0 }))
    .filter(p => p.handle && !skip.has(p.handle) && p.posts >= p.days && p.days >= 2 && p.weight > 0 &&
      p.last > 0 && p.last <= now && now - p.last <= 14 * DAY)
    .sort((a, b) => b.weight - a.weight || b.last - a.last || a.handle.localeCompare(b.handle));
  return [...new Set(people.map(p => p.handle))].slice(0, 12);
}

/** Use the same two endpoints as original-history sync. The caller routes both
 * through TWTTR_GET with intent:false, so the governor can serve its cache or veto
 * ambient work. Never retry a blocked endpoint under a different intent. */
export async function collectDailyFive(options: DailyFiveSourceOptions): Promise<DailyFiveSourceResult> {
  const { now, current, fetchPage, exclude } = options;
  const result: DailyFiveSourceResult = { posts: [], selected: 0, checked: 0, requests: 0 };
  if (!handleOf(options.owner) || !Number.isFinite(now) || !current()) return result;
  const handles = dailyRegulars(options);
  result.selected = handles.length;
  if (handles.length) options.progress?.(0, handles.length);

  async function read(path: "user" | "user-tweets", query: Record<string, string>) {
    if (result.error || !current()) return;
    result.requests++;
    let page: DailyFivePage | null | undefined;
    try { page = await fetchPage(path, query); }
    catch { page = undefined; }
    if (!current()) return;
    if (page?.ok) return page;
    if (page?.status === 404) return; // deleted/renamed account
    if (!result.error) {
      result.error = page?.error || "provider-unavailable";
      result.status = page?.status;
    }
  }

  async function check(handle: string): Promise<TwttrTweet[]> {
    const profile = await read("user", { username: handle });
    const user = profile && parseUser(profile.data);
    if (!user || !validId(user.id) || handleOf(user.handle) !== handle) return [];
    const timeline = await read("user-tweets", { user: user.id, count: "40" });
    if (!timeline) return [];
    result.checked++;
    return parseTimelineTweets(timeline.data, { skipPromoted: true })
      .filter(t => t.authorId === user.id && handleOf(t.author) === handle &&
        validId(t.id) && !exclude?.has(t.id) && !t.isReply && !t.isRepost &&
        t.postedAt && t.postedAt <= now && now - t.postedAt < DAY &&
        !xSurfaceRisk(t.text) && !/(?:^|\s)#(?:ad|sponsored)\b|\bpaid partnership\b/i.test(t.text))
      .sort((a, b) => b.postedAt! - a.postedAt!)
      .slice(0, 2)
      .map(t => ({ ...t, followers: t.followers ?? user.followers, observedAt: timeline.cachedAt ?? now }));
  }

  // Probe the plan once before fanning out. Bounded batches keep slow accounts
  // from serializing every lookup and preserve evidence order across network races.
  const groups: TwttrTweet[][] = [];
  for (let i = 0; i < handles.length && current() && !result.error;) {
    const batch = handles.slice(i, i + (i === 0 ? 1 : 3));
    groups.push(...await Promise.all(batch.map(check)));
    i += batch.length;
    if (current() && !result.error) options.progress?.(i, handles.length);
  }
  if (!current()) return { ...result, posts: [] };

  // Give each regular a slot before adding alternate posts for downstream scoring.
  const seen = new Set<string>();
  for (const index of [0, 1]) {
    for (const group of groups) {
      const post = group[index];
      if (!post || seen.has(post.id)) continue;
      seen.add(post.id);
      result.posts.push(post);
      if (result.posts.length === 18) return result;
    }
  }
  return result;
}
