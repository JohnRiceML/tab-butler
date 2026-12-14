import { isConfirmedReply, type LearnReply } from "./learn-stats";
import { aggregateSupporters, originalReturns, mergeInboundRecords, reciprocalConcentration, type EngagedRecord } from "./supporters";
import { xSurfaceRisk } from "./x-contribution";
import { canonicalHandle, pruneRelationshipMemory, type RelationshipMemoryStore } from "./relationship-memory";

const DAY = 86_400_000;
type Sent = LearnReply & { postId?: string };
export interface CommunityData {
  handle?: string;
  ledger?: { ownerHandle?: string; sent?: Sent[] };
  profile?: {ownerHandle?:string; visiblePosts?:Record<string,number>};
  learningOwner?: string;
  events?: EngagedRecord[];
  memory?: RelationshipMemoryStore;
}
const clean = (h?: string) => typeof h === "string" && /^@?\w{1,15}$/.test(h.trim()) ? canonicalHandle(h) : "";
export function communityReport(data: CommunityData, now: number) {
  const logOwner = clean(data.ledger?.ownerHandle);
  const owner = clean(data.handle) || logOwner || clean(data.learningOwner);
  if (!owner) return null;
  const legacy = clean(data.learningOwner) || logOwner || owner;
  const raw = Array.isArray(data.events) ? data.events : [];
  const inbound = mergeInboundRecords(raw, [], now, legacy).filter(e => e.ownerHandle === owner &&
    (e.kind === "reply" || e.kind === "mention") && (!e.text || xSurfaceRisk(e.text) !== "promotional"));
  const confirmed = (logOwner === owner && Array.isArray(data.ledger?.sent) ? data.ledger.sent : [])
    .filter(s => s && clean(s.author) && s.at <= now && isConfirmedReply(s));
  const sent = confirmed.filter(s => now - s.at <= 60 * DAY);
  const exact = pruneRelationshipMemory(data.memory, now).owners[owner]?.accounts ?? {};
  const sup = aggregateSupporters(inbound, now, xSurfaceRisk);
  const returns = originalReturns(inbound, sent, owner, now, xSurfaceRisk);
  const people = Object.values(sup.supporters).map(s => {
    const replies = inbound.filter(e => e.handle === s.handle && e.kind === "reply");
    const outbound = sent.filter(r => clean(r.author) === s.handle);
    const dates = [...new Set(replies.map(e => Math.floor(e.at / DAY)))].sort((a,b) => b-a);
    const last = s.lastReplyAt;
    const answers = replies.flatMap(e => {
      if (!e.postId) return [];
      const time = exact[s.handle]?.exchanges?.[e.postId] ??
        outbound.find(r => r.postId === e.postId && r.at > e.at)?.at;
      return time && time > e.at ? [time] : [];
    });
    const answered = answers.length;
    const later = new Set(replies.filter(e => answers.some(t => Math.floor(t/DAY) < Math.floor(e.at/DAY) && e.at - t <= 7 * DAY))
      .map(e => Math.floor(e.at / DAY))).size;
    const recent = replies.at(-1);
    const latest = recent?.postId;
    const reaction = !!recent?.text && xSurfaceRisk(recent.text) === "generic";
    const original = replies.filter(e => e.replyScope === "original").at(-1);
    return { ...s, last, dates, latest, later, answered, reaction,
      originalId: original?.replyToId, originalReplyId: original?.postId, returns: returns[s.handle],
    };
  }).sort((a,b) => b.replyWeight - a.replyWeight || b.last - a.last || b.lastAt - a.lastAt);

  // One eligible observation per person. Outcomes never enter the predictors.
  // Split short histories at the midpoint of the recorded UTC dates. For longer
  // histories reserve the final 14 dates. Never use today as both input and outcome.
  const startDay = Math.floor((inbound[0]?.at ?? now) / DAY);
  const endDay = Math.floor((inbound.at(-1)?.at ?? now) / DAY);
  const windowDays = Math.min(14, Math.floor((endDay - startDay + 1) / 2));
  const cutoff = (endDay + 1 - windowDays) * DAY - 1;
  const earlier = aggregateSupporters(inbound.filter(e => e.at <= cutoff), cutoff, xSurfaceRisk);
  const followup = new Set(inbound.filter(e => e.at > cutoff && e.kind === "reply").map(e => e.handle));
  const groups = ["Mentions only", "One reply", "Several replies in one day", "Two reply days", "3+ reply days"].map((label, i) => {
    const accounts = Object.values(earlier.supporters).filter(a =>
      (a.replyDays <= 1 ? Math.min(a.replies, 2) : Math.min(a.replyDays + 1, 4)) === i);
    return { label, n: accounts.length, returned: accounts.filter(a => followup.has(a.handle)).length };
  });
  const pool = Object.values(earlier.supporters).filter(a => a.replyDays > 0);
  function replay(key: "replies" | "replyWeight") {
    const top = [...pool].sort((a,b) => b[key] - a[key] || b.lastReplyAt - a.lastReplyAt).slice(0, 10);
    return top.filter(a => followup.has(a.handle)).length;
  }
  const comparison = windowDays && pool.length > 10 ? { days: replay("replyWeight"), volume: replay("replies") } : null;
  // Freeze the candidates and scores before the holdout. A continuing discussion
  // on the same original cannot count as another visit.
  const priorParents = new Set<string>();
  const returnedOnNewPost = new Set<string>();
  for (const e of inbound) {
    if (e.legacy || e.kind !== "reply" || e.replyScope !== "original" || !e.replyToId) continue;
    const id = e.handle + ":" + e.replyToId;
    if (e.at <= cutoff) priorParents.add(id);
    else if (!priorParents.has(id)) returnedOnNewPost.add(e.handle);
  }
  const commenters = pool.filter(a => a.originalPosts > 0);
  const replayOriginals = (key:"originalWeight"|"replies") => [...commenters]
    .sort((a,b)=>b[key]-a[key] || b.lastOriginalAt-a.lastOriginalAt || a.handle.localeCompare(b.handle))
    .slice(0,10).filter(a=>returnedOnNewPost.has(a.handle)).length;
  const originalComparison = windowDays && commenters.length > 10 ? {
    candidates:commenters.length, weighted:replayOriginals("originalWeight"), volume:replayOriginals("replies")
  } : null;
  const concentration = reciprocalConcentration(inbound, confirmed.map(r => clean(r.author)), now);
  const originals = people.filter(p => p.originalPosts > 0).length;
  const regulars = people.filter(p => p.originalPosts >= 2 && p.originalDays >= 2).length;
  // An optional Latest feed for people the home timeline may have missed.
  // Use only verified direct comments across originals. Leave room for the
  // other person after a recent reply, even if they are a regular.
  const recentlyAnswered = new Set(sent.filter(r => now - r.at < DAY).map(r => clean(r.author)));
  const regularHandles = people.filter(p => p.originalPosts >= 2 && p.originalDays >= 2 &&
      now - p.lastOriginalAt <= 14 * DAY && !recentlyAnswered.has(p.handle) && clean(p.handle) && p.handle !== owner)
    .sort((a,b) => b.originalWeight - a.originalWeight || b.lastOriginalAt - a.lastOriginalAt || a.handle.localeCompare(b.handle))
    .slice(0,12).map(p => p.handle);
  const afterOutreach = people.filter(p => p.returns?.posts).length;
  const resolved = inbound.filter(e => e.kind === "reply" && (e.replyScope === "thread" || e.replyScope === "original")).length;
  const observedOriginals = new Set(inbound.filter(e=>e.replyScope==="original" && e.replyToId).map(e=>e.replyToId)).size;
  const profilePosts = clean(data.profile?.ownerHandle) === owner ? Object.values(data.profile?.visiblePosts ?? {}).filter(at=>at<=now && now-at<=60*DAY).length : 0;
  const unverifiedParents = inbound.filter(e => e.replyToId && e.replyScope === "unknown").length;
  const pending = inbound.filter(e=>e.kind==="reply" && e.postId && /^\d+$/.test(e.postId) && !e.replyToId && e.replyScope!=="original" && e.replyScope!=="thread");
  return { owner, people, pending, observedOriginals, profilePosts, unverifiedParents, originals, regulars, regularHandles, afterOutreach, resolved, groups, comparison, originalComparison, concentration, cutoff, windowDays, sent: sent.length, first: inbound[0]?.at, last: inbound.at(-1)?.at,
    replies: inbound.filter(e => e.kind === "reply").length, mentions: inbound.filter(e => e.kind === "mention").length,
    legacy: inbound.some(e => e.legacy), distinct: new Set(inbound.map(e => Math.floor(e.at/DAY))).size };
}

/** Public handles only. No private scores, activity counts or reply text. */
export function regularFeedUrl(handles: string[]): string | undefined {
  const names = [...new Set(handles.map(clean).filter(Boolean))].slice(0,12);
  if (!names.length) return;
  const query = "(" + names.map(h => "from:" + h).join(" OR ") + ") -filter:replies -filter:retweets";
  return "https://x.com/search?q=" + encodeURIComponent(query) + "&f=live";
}
