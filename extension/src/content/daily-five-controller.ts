import { dailyFiveKey, readDailyFive, updateDailyFive, type DailyFiveState, type DailyPick } from "../lib/daily-five";
import { collectDailyFive, dailyRegulars, type DailyFiveSourceOptions } from "../lib/daily-five-source";
import type { SupporterInput } from "../lib/reply-recommendation";
import type { TwttrTweet } from "../lib/twttr";
import type { DailyFiveView } from "./daily-five-view";

interface Inputs {
  owner: () => string;
  allowed: () => boolean;
  available: () => boolean;
  paceLimited: () => boolean;
  supporters: (now: number) => Record<string, SupporterInput>;
  lastReplies: () => Readonly<Record<string, number>>;
  confirmed: () => ReadonlySet<string>;
  feed: () => Iterable<DailyPick>;
  feedStatus?: () => "waiting" | "scanning" | "ready" | "limited" | "failed";
  rescan?: () => void;
  score: (posts: TwttrTweet[], current: () => boolean) => Promise<{ picks: DailyPick[]; error?: string }>;
  rank: (pick: DailyPick, now: number) => number;
  fetchPage: DailyFiveSourceOptions["fetchPage"];
  read: (key: string) => Promise<unknown>;
  save: (obj: Record<string, unknown>) => void;
  redraw: () => void;
  draft: (pick: DailyPick) => void;
}

const DAY = 86_400_000;
const RETRY = 30 * 60_000;
type Session = {
  state: DailyFiveState;
  pool: DailyPick[];
  loading: boolean;
  selected?: string;
  rescanning?: boolean;
  message?: string;
  undo?: { pick: DailyPick; index: number; action: "done" | "skip" };
};

/** One run per open account/day, even when background feed scans rebuild the dock.
 * The provider governor also coalesces simultaneous lookups across tabs. */
export function createDailyFive(input: Inputs) {
  let session: Session | undefined;
  const live = (s: Session) => s === session && input.allowed() && input.owner() === s.state.owner
    && s.state.day === readDailyFive(undefined, s.state.owner, Date.now()).day;

  function reconcile(s: Session, action: { skip?: string; done?: string; refresh?: boolean } = {}) {
    const now = Date.now();
    const confirmed = input.confirmed();
    const excludedAuthors = new Set(Object.entries(input.lastReplies())
      .filter(([, at]) => at <= now && now - at < DAY).map(([handle]) => handle));
    // A settled list shouldn't rewrite fluctuating view counts from different tabs.
    const { picks, done } = s.state;
    if (!action.refresh && !action.skip && !action.done && picks.length + done.length === 5 &&
        picks.every(p => !confirmed.has(p.id) && !excludedAuthors.has(p.author.toLowerCase()) && now - p.postedAt! < DAY)) return;
    const signals = input.supporters(now);
    const byId = new Map<string, DailyPick>();
    for (const p of [...s.state.picks, ...s.pool, ...input.feed()]) byId.set(p.id, p);
    if (!action.refresh) for (const p of picks) byId.set(p.id, p);
    const ranked = [...byId.values()].filter(p => p.postedAt && now - p.postedAt < DAY)
      .map(p => ({ p, rank: input.rank(p, now) })).sort((a, b) => b.rank - a.rank).map(row => row.p);
    const next = updateDailyFive(s.state, {
      owner: s.state.owner, now, ranked, excludedAuthors, confirmed, ...action,
      isRegular: p => (signals[p.author.toLowerCase()]?.originalDays ?? 0) >= 2,
    });
    // A manual page rescan must not delay the first timeline lookup after setup.
    if (action.refresh && s.rescanning) next.refreshedAt = s.state.refreshedAt;
    if (JSON.stringify(next) === JSON.stringify(s.state)) return;
    s.state = next;
    input.save({ [dailyFiveKey(next.owner)]: next });
  }

  function timelineParams(s: Session, now: number) {
    return { owner: s.state.owner, now, supporters: input.supporters(now), lastReplies: input.lastReplies(),
      excludedAuthors: new Set(s.state.blockedAuthors) };
  }

  async function run(s: Session, mode: "open" | "refresh") {
    s.loading = true;
    s.message = undefined;
    s.undo = undefined;
    const progress = (message: string) => {
      if (!live(s)) return;
      s.message = message;
      input.redraw();
    };
    const owner = s.state.owner;
    const current = () => live(s) && !input.paceLimited();
    try {
      // Read through on refresh too so actions completed in another tab survive.
      const raw = await input.read(dailyFiveKey(owner));
      if (!live(s)) return;
      const now = Date.now();
      const saved = readDailyFive(raw, owner, now);
      if (mode === "open" || saved.refreshedAt > s.state.refreshedAt) s.state = saved;
      const { done, picks, refreshedAt } = s.state;
      if (done.length === 5 || (mode === "open" && refreshedAt && (done.length + picks.length === 5 || now - refreshedAt < RETRY))) return;
      if (!current()) return;
      // Save the timeline-check timestamp only when an actual check is possible.
      // This keeps a later connection or history import eligible on first use.
      s.rescanning = false;
      if (!input.available()) return;
      const result = await collectDailyFive({
        ...timelineParams(s, now), current, exclude: input.confirmed(), fetchPage: input.fetchPage,
        progress: (processed, total) => progress(`Checking posts from returning commenters · ${processed} of ${total}`),
      });
      if (!current() || !result.selected) return;
      const existing = new Set([...input.feed()].map(p => p.id));
      const fresh = result.posts.filter(t => !existing.has(t.id));
      if (fresh.length) progress(`Checking ${fresh.length} fresh ${fresh.length === 1 ? "post" : "posts"} against your focus…`);
      const scored = fresh.length ? await input.score(fresh, current) : { picks: [] };
      if (!current()) return;
      s.pool = scored.picks;
      s.message = scored.error;
      if (result.error) {
        if (result.error.startsWith("budget-")) s.message = "X data budget reached. Using available posts.";
        else if (result.status === 401 || result.status === 403 || result.error === "invalid-twttr-key") {
          s.message = "Using available posts. Check your RapidAPI key and plan in X data & history.";
        } else if (result.status === 429) s.message = "X data is rate limited. Try Refresh later.";
        else s.message = "Some timelines were unavailable. Try Refresh later.";
      } else if (result.selected && !result.checked) {
        s.message = "No timelines came back. Using available posts.";
      }
      reconcile(s, { refresh: true });
    } catch {
      if (live(s)) s.message = "Couldn’t finish checking posts. Try Refresh.";
    } finally {
      s.loading = false;
      if (s === session) input.redraw();
    }
  }

  function view(): DailyFiveView {
    const owner = input.owner();
    const blank = readDailyFive(undefined, owner, Date.now());
    if (!blank.owner || !input.allowed()) {
      session = undefined;
      return { picks: [], loading: false, done: 0, refreshDisabled: true,
        heading: "Waiting for your X account",
        message: "Sign in to X. If you saved a handle in Goobi, make sure it matches the account open here.",
        onRefresh: input.redraw, onDraft() {}, onSkip() {}, onDone() {} };
    }
    if (!session || session.state.owner !== owner || session.state.day !== blank.day) {
      session = { state: blank, pool: [], loading: false };
      void run(session, "open");
    }
    const s = session;
    const feedStatus = input.feedStatus?.();
    if (!s.loading) {
      if (s.rescanning && feedStatus === "ready") {
        reconcile(s, { refresh: true });
        s.rescanning = false;
      } else reconcile(s);
    }
    const signals = input.supporters(Date.now());
    const paceLimited = input.paceLimited();
    const feedOnly = !input.available() || !dailyRegulars(timelineParams(s, Date.now())).length;
    const empty = !s.state.picks.length;
    const partial = s.state.picks.length + s.state.done.length < 5;
    const scanning = feedStatus === "scanning" && !paceLimited && (partial || feedOnly);
    const refreshDisabled = s.loading || paceLimited || scanning;
    let message = s.message;
    let heading: string | undefined;
    if (paceLimited) {
      heading = "Time for a break";
      message = "Goobi will check for posts again when your reply pace slows.";
    } else if (!s.loading && !message && partial) {
      if (scanning) message = "Checking the posts on this page against your focus…";
      else if (feedStatus === "failed") {
        heading = "Couldn’t finish the feed scan";
        message = "Check the analysis provider and key in Goobi, then try again.";
      } else if (feedStatus === "limited") message = "Page scan limit reached. A new scan uses your analysis provider.";
      else if (empty && feedStatus === "waiting") {
        heading = "Waiting for posts";
        message = "Open your X Home feed. Goobi will check new posts as they appear.";
      } else if (feedOnly) {
        message = empty ? "No recent posts matched your focus. Try a different feed or edit your focus in Goobi."
          : "Goobi will fill spots as more posts match your focus.";
      } else message = "No more matches among the recent posts checked. Try Refresh later.";
    }
    const sourceHint = !s.loading && !paceLimited && partial && feedOnly && !scanning
      ? input.available() ? "Using your feed until Goobi sees more repeat commenters."
        : "Feed only · X data & history is optional. It adds posts from returning commenters."
      : undefined;
    const act = (id: string, action: "skip" | "done") => {
      if (!live(s)) return;
      const index = s.state.picks.findIndex(p => p.id === id);
      const pick = s.state.picks[index];
      if (!pick || !stillEligible(pick)) { input.redraw(); return; }
      // Only replace from reviewed posts. A skip must never start paid lookups.
      reconcile(s, { [action]: id });
      s.undo = { pick, index, action };
      s.selected = s.state.picks[Math.min(index, s.state.picks.length - 1)]?.id;
      input.redraw();
    };
    const undo = s.undo;
    function stillEligible(pick: DailyPick) {
      const now = Date.now();
      const last = input.lastReplies()[pick.author.toLowerCase()];
      return !!pick.postedAt && now - pick.postedAt < DAY && !input.confirmed().has(pick.id)
        && (!last || last > now || now - last >= DAY);
    }
    return {
      picks: s.state.picks.map(p => {
        const posts = signals[p.author.toLowerCase()]?.originalPosts ?? 0;
        const reason = posts === 1 ? "Commented on one of your posts" : posts ? `Commented on ${posts} of your posts` : p.isReplyToOwnPost ? "Replied to your post" : p.reason || p.anchor || "Fits your focus";
        return { ...p, reason };
      }),
      done: s.state.done.length, loading: s.loading || scanning, selectedId: s.selected,
      updatedAt: empty || s.message ? undefined : s.state.refreshedAt,
      heading, message, sourceHint, refreshDisabled,
      scanPage: feedOnly && !!input.rescan,
      undo: undo && stillEligible(undo.pick) ? {
        id: undo.pick.id, author: undo.pick.author, action: undo.action,
        restore() {
          if (!live(s) || s.undo !== undo) return;
          s.undo = undefined;
          const { pick, index } = undo;
          if (stillEligible(pick)) {
            const restored = readDailyFive(s.state, owner, Date.now());
            restored.done = restored.done.filter(id => id !== pick.id);
            restored.skipped = restored.skipped.filter(id => id !== pick.id);
            restored.blockedAuthors = restored.blockedAuthors.filter(h => h !== pick.author.toLowerCase());
            restored.picks.splice(Math.min(index, 4 - restored.done.length), 0, pick);
            restored.picks.length = Math.min(restored.picks.length, 5 - restored.done.length);
            s.selected = pick.id;
            // Preserve the replacement for a later skip, even if it came from another tab.
            const replaced = s.state.picks.filter(p => !restored.picks.some(row => row.id === p.id));
            for (const row of replaced) if (!s.pool.some(other => other.id === row.id)) s.pool.push(row);
            s.state = restored;
            input.save({ [dailyFiveKey(owner)]: restored });
          }
          input.redraw();
        },
      } : undefined,
      onSelect: id => { s.selected = id; },
      onDraft: id => {
        const pick = s.state.picks.find(p => p.id === id);
        if (pick && live(s) && stillEligible(pick)) input.draft(pick);
        else input.redraw();
      },
      onDone: id => act(id, "done"), onSkip: id => act(id, "skip"),
      onRefresh: () => {
        if (!live(s) || s.loading || refreshDisabled || input.paceLimited()) return;
        if (feedOnly && input.rescan) {
          s.message = undefined;
          s.rescanning = true;
          input.rescan();
        } else void run(s, "refresh");
        input.redraw();
      },
    };
  }

  return {
    view,
    reset() { session = undefined; },
    reopen() {
      if (session && input.available() && !session.loading && session.state.done.length + session.state.picks.length < 5 &&
          Date.now() - session.state.refreshedAt >= RETRY) session = undefined;
    },
    sync(changes: Record<string, chrome.storage.StorageChange>) {
      const s = session;
      if (!s || !live(s)) return;
      const change = changes[dailyFiveKey(s.state.owner)];
      if (!change) return;
      const next = readDailyFive(change.newValue, s.state.owner, Date.now());
      if (JSON.stringify(next) === JSON.stringify(s.state)) return;
      s.undo = undefined;
      s.state = next;
      input.redraw();
    },
  };
}
