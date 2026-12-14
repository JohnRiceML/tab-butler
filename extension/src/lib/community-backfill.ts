import { parseTimelineTweets } from "./twttr";
import { inboundFromSearch, mergeInboundRecords, scopeInboundRecords, SUPPORTERS_MAX, type EngagedRecord } from "./supporters";
import { connectionMessage, type ConnectionResult } from "./twttr-connection";

export const MAX_PAGES = 20;
const DAY = 86400000;
export interface Page extends ConnectionResult { data?: unknown }
export interface BackfillOptions {
  owner: string;
  ownerId: string;
  now: number;
  originals: Set<string>;
  ownReplies: Set<string>;
  fetchPage: (query: Record<string,string>) => Promise<Page>;
  save: (events: EngagedRecord[], page: number) => Promise<void>;
  stopped: () => boolean;
}

// Walk backwards by the smallest exact, relevant status ID. A provider may ignore
// max_id or return a pinned/context tweet, so stop if there is no forward progress.
export async function backfillHistory(options: BackfillOptions) {
  const { owner, ownerId, now, originals, ownReplies } = options;
  if (!/^[a-z0-9_]{1,15}$/.test(owner) || !/^\d+$/.test(ownerId)) throw new Error("Invalid profile");
  const since = new Date(now - 60 * DAY).toISOString().slice(0,10);
  const collected = new Set<string>();
  let before: bigint | undefined;
  let pages = 0;
  let reason = "Search page limit reached.";
  while (pages < MAX_PAGES) {
    if (options.stopped()) { reason = "Stopped."; break; }
    const query = `to:${owner} -from:${owner} filter:replies since:${since}` + (before ? ` max_id:${before}` : "");
    const page = await options.fetchPage({type:"Latest",count:"50",query});
    if (options.stopped()) { reason = "Stopped."; break; }
    if (!page?.ok) { reason = connectionMessage(page); break; }
    const tweets = parseTimelineTweets(page.data);
    if (!tweets.length) { reason = "No further readable search results."; break; }
    for (const t of tweets) {
      if (t.authorId !== ownerId || t.author.toLowerCase() !== owner || t.isRepost) continue;
      if (t.isReply) ownReplies.add(t.id);
      else if (t.conversationId === t.id) originals.add(t.id);
    }
    const observations = inboundFromSearch(tweets,owner,new Set(),now,60,{ownerId,ownPostIds:originals,ownReplyIds:ownReplies})
      .filter(e => e.kind === "reply" && /^\d{1,25}$/.test(e.key) && (before === undefined || BigInt(e.key) <= before));
    if (!observations.length) { reason = "No additional direct replies identified."; break; }
    const ids = observations.map(e=>BigInt(e.key));
    before = ids.reduce((lo,id)=>lo<id?lo:id)-1n;
    await options.save(observations,++pages);
    for (const e of observations) collected.add(e.key);
    if (collected.size >= SUPPORTERS_MAX || before <= 0n) { reason = "History limit reached."; break; }
  }
  return {pages, count:collected.size, reason};
}

/** Refresh from storage before each write so earlier tabs' evidence survives. */
export function combineHistory(raw:unknown, batch:EngagedRecord[], owner:string, legacy:string, now:number, originals:Set<string>, ownReplies:Set<string>) {
  const merged = mergeInboundRecords(raw,batch.filter(e=>e.ownerHandle===owner),now,legacy);
  return scopeInboundRecords(merged,owner,originals,ownReplies);
}

// Check actual parent IDs. A visible conversation can include nested replies,
// quoted posts and recommendations from other accounts.
export interface TimelineOptions extends Omit<BackfillOptions,"fetchPage"> {
  fetchPage: (path:"user-tweets"|"comments", query: Record<string,string>) => Promise<Page>;
  progress?: (message:string) => void;
  recentOnly?: boolean;
}
export const HISTORY_REQUEST_LIMIT = 350;

export async function backfillOriginals(options:TimelineOptions) {
  const {owner,ownerId,now,originals,ownReplies,stopped,fetchPage,progress} = options;
  if (!/^[a-z0-9_]{1,15}$/.test(owner) || !/^\d+$/.test(ownerId)) throw new Error("Invalid profile");
  const cutoff = now - 60*DAY;
  const limit = options.recentOnly ? 6 : HISTORY_REQUEST_LIMIT;
  const posts = new Map<string,number>();
  const replies = new Set<string>();
  let pages = 0, checked = 0, incomplete = 0, boundary = false;
  const summary = (reason:string) => ({pages,count:replies.size,checked,found:posts.size,incomplete,boundary,reason});
  async function read(path:"user-tweets"|"comments", query:Record<string,string>) {
    if (stopped() || pages >= limit) return;
    pages++;
    const result = await fetchPage(path,query);
    if (stopped()) return;
    if (!result?.ok) return {error:connectionMessage(result)};
    const bottom = (result.data as {cursor?:{bottom?:unknown}})?.cursor?.bottom;
    return {tweets:parseTimelineTweets(result.data),cursor:typeof bottom==="string" ? bottom : ""};
  }
  const halted = () => summary(stopped() ? "Stopped." : "Request limit reached.");
  const visited = new Set<string>();
  let cursor = "";
  do {
    progress?.(`Reading your posts. Found ${posts.size} originals…`);
    const page = await read("user-tweets",{user:ownerId,count:"40",...(cursor?{cursor}:{})});
    if (!page) return halted();
    if (!page.tweets) return summary(page.error);
    // Pinned posts can be old even on the first page. Only stop when the
    // chronological tail crosses the cutoff or the timeline is exhausted.
    const own = page.tweets.filter(t=>t.authorId===ownerId && t.author.toLowerCase()===owner && !t.isRepost &&
      /^\d+$/.test(t.id) && t.postedAt && t.postedAt<=now);
    for (const t of own) {
      if (t.isReply) { ownReplies.add(t.id); continue; }
      if (t.postedAt! < cutoff || (t.conversationId && t.conversationId!==t.id)) continue;
      originals.add(t.id);
      posts.set(t.id,t.postedAt!);
    }
    cursor = page.cursor;
    const tail = own.at(-1)?.postedAt;
    if ((tail && tail < cutoff && own.length>1) || !cursor) {
      boundary = !!tail && tail < cutoff;
      break;
    }
    if (visited.has(cursor)) { incomplete++; break; }
    visited.add(cursor);
  } while (!options.recentOnly && pages < 30);
  if (cursor && !boundary && !options.recentOnly && pages === 30) incomplete++;
  if (!posts.size) return summary("No readable original posts in this window.");
  const targets = [...posts].sort((a,b)=>b[1]-a[1]).slice(0,options.recentOnly?5:undefined);
  for (const [pid,at] of targets) {
    if (stopped()) return halted();
    const cursors = new Set<string>();
    cursor = "";
    progress?.(`Checking original ${checked+1} of ${targets.length} · ${replies.size} direct comments saved…`);
    do {
      const page = await read("comments",{pid,count:"40",...(cursor?{cursor}:{})});
      if (!page) return halted();
      if (!page.tweets) {
        if (page.error.includes("404")) { incomplete++; break; }
        return summary(page.error);
      }
      if (!page.tweets.length) { if (!cursor) incomplete++; break; }
      const direct = page.tweets.filter(t=>t.replyToId===pid && t.authorId!==ownerId && t.postedAt && t.postedAt>=at &&
        (!t.replyToUserId || t.replyToUserId===ownerId) && (!t.replyToHandle || t.replyToHandle.toLowerCase()===owner));
      const batch = inboundFromSearch(direct,owner,replies,now,60,{ownerId,ownPostIds:originals,ownReplyIds:ownReplies})
        .filter(r=>r.kind==="reply" && r.replyScope==="original");
      if (batch.length) {
        await options.save(batch,pages);
        for (const r of batch) replies.add(r.key);
      }
      cursor = page.cursor;
      if (cursor && (cursors.has(cursor)||cursors.size>=19)) { incomplete++; break; }
      cursors.add(cursor);
    } while(cursor && !options.recentOnly);
    checked++;
  }
  return summary(boundary ? "Reached the 60-day cutoff." : cursor ? "Partial timeline." : "Reached the end of the available timeline.");
}
