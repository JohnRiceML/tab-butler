/** Unit and counterfactual tests for the reply recommendation policy. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as esbuild from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/reply-recommendation.ts"), "utf8");
const js = esbuild.transformSync(src, { loader: "ts", format: "esm" }).code;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

let pass = 0, fail = 0;
const ok = (condition, label) => { if (condition) pass++; else { fail++; console.error("  FAIL:", label); } };
const NOW = 1_700_000_000_000;
const base = { modelFit: 0.82, postedAt: NOW - 8 * 60_000, replies: 3, myFollowers: 500, reachCeiling: 10 };

const reachable = m.recommendReply({ ...base, authorFollowers: 4_000 }, NOW);
const mega = m.recommendReply({ ...base, authorFollowers: 500_000 }, NOW);
ok(reachable.priority > mega.priority, "reachable 8× author outranks a 1000× mega for a small account");
ok(reachable.lane === "discovery" && reachable.reasons.some((r) => r.includes("reachable")), "cold reachable post is explained as discovery");

const knownOpen = m.recommendReply({ ...base, replies: 2, authorFollowers: 4_000 }, NOW);
const unknownReplies = m.recommendReply({ ...base, replies: undefined, authorFollowers: 4_000 }, NOW);
ok(knownOpen.priority > unknownReplies.priority, "missing reply count does not receive the best competition value");
ok(unknownReplies.cautions.includes("Reply count unavailable"), "missing reply count is disclosed");

const crowded = m.recommendReply({ ...base, replies: 80, authorFollowers: 4_000 }, NOW);
ok(knownOpen.priority > crowded.priority, "an open thread outranks a crowded one, all else equal");
ok(crowded.cautions.some((c) => c.includes("Crowded")), "crowding is explained as a heuristic caution");

const warm = m.recommendReply({ ...base, authorFollowers: 450, connection: { completed: 3, activeWeeks: 3, lastAt: NOW - 2 * 86_400_000, established: true }, history: { replies: 5, backs: 3 } }, NOW);
const coldSameSize = m.recommendReply({ ...base, authorFollowers: 450 }, NOW);
ok(warm.priority > coldSameSize.priority && warm.lane === "continue", "proven two-way connection becomes a first-class lane");
ok(warm.reasons[0].includes("Proven two-way"), "exact connection evidence is visible in the explanation");

const irrelevantWarm = m.recommendReply({ ...base, modelFit: 0.2, authorFollowers: 450, connection: { completed: 5, activeWeeks: 4, lastAt: NOW, established: true }, history: { replies: 6, backs: 4 } }, NOW);
ok(irrelevantWarm.priority < warm.priority && irrelevantWarm.priority < 0.5, "relationship evidence cannot rescue a poor-fit post");

const peer = m.recommendReply({ ...base, authorFollowers: 1_500, peerTier: 2, authorFollowing: 900 }, NOW);
ok(peer.lane === "community" && peer.reasons.some((r) => r.includes("peer")), "relevant reciprocal peer is a community opportunity");

const oneLuckyBack = m.responseLikelihood({ ...base, history: { replies: 1, backs: 1 } });
const provenBacks = m.responseLikelihood({ ...base, history: { replies: 6, backs: 4 } });
ok(provenBacks > oneLuckyBack && oneLuckyBack < 0.65, "one reply-back cannot crown an author; repeated evidence can strengthen them");

const fresh = m.recommendReply({ ...base, authorFollowers: 4_000 }, NOW);
const stale = m.recommendReply({ ...base, postedAt: NOW - 26 * 60 * 60_000, authorFollowers: 4_000 }, NOW);
ok(fresh.priority > stale.priority, "freshness remains a decisive controllable lever");

const varied = m.recommendReply({ ...base, authorFollowers: 4_000, recentAuthorReplies: 0 }, NOW);
const repeated = m.recommendReply({ ...base, authorFollowers: 4_000, recentAuthorReplies: 5 }, NOW);
ok(varied.priority > repeated.priority && repeated.cautions.some((c) => c.includes("this week")), "repeated-author concentration is gently diversified and explained");

const repliedTwoHoursAgo = m.recommendReply({ ...base, authorHandle: "alice", authorFollowers: 4_000, recentAuthorReplies: 1, lastAuthorReplyAt: NOW - 2 * 60 * 60_000 }, NOW);
ok(varied.priority > repliedTwoHoursAgo.priority && repliedTwoHoursAgo.discovery < varied.discovery, "one recent same-author reply lowers the priority and every lane before drafting");
ok(repliedTwoHoursAgo.authorRepeat?.label === "2h ago" && repliedTwoHoursAgo.authorRepeat?.severity === "high", "same-author recency is structured for prominent UI callouts");
ok(repliedTwoHoursAgo.cautions[0].includes("@alice") && repliedTwoHoursAgo.cautions[0].includes("lowers every score"), "repeat-author caution is first and explains its score effect");

const repliedFourDaysAgo = m.recommendReply({ ...base, authorHandle: "alice", authorFollowers: 4_000, recentAuthorReplies: 1, lastAuthorReplyAt: NOW - 4 * 24 * 60 * 60_000 }, NOW);
ok(!repliedFourDaysAgo.authorRepeat && repliedFourDaysAgo.priority === varied.priority, "one older reply does not permanently suppress an author");

const ownPostComment = m.recommendReply({ ...base, modelFit: 0.62, authorHandle: "alice", authorFollowers: 450, isReplyToOwnPost: true }, NOW);
ok(ownPostComment.lane === "inbound" && ownPostComment.laneLabel === "Comment on your post", "a direct comment on the user's post gets a dedicated warm-inbound lane");
ok(ownPostComment.priority > coldSameSize.priority && ownPostComment.reasons[0] === "They commented on your post", "warm inbound outranks an otherwise cold same-size opportunity and explains why");

const repeatOwnPostComment = m.recommendReply({ ...base, modelFit: 0.62, authorHandle: "alice", authorFollowers: 450, isReplyToOwnPost: true, recentAuthorReplies: 1, lastAuthorReplyAt: NOW - 2 * 60 * 60_000 }, NOW);
ok(repeatOwnPostComment.authorRepeat && repeatOwnPostComment.priority > repliedTwoHoursAgo.priority, "a recent same-author reply stays visible but does not bury a direct inbound comment");
ok(repeatOwnPostComment.cautions[0].includes("direct comments stay important"), "repeat-author caution accurately explains the warm-conversation exception");

// Who shows up for you: supporters outrank an equivalent stranger, mutuals most, and the reason says why.
const stranger = m.recommendReply({ ...base, authorFollowers: 4_000 }, NOW);
const onceRecent = m.recommendReply({ ...base, authorFollowers: 4_000, supporter: { weight: 1, lastAt: NOW - 3_600_000 } }, NOW);
const regular = m.recommendReply({ ...base, authorFollowers: 4_000, supporter: { weight: 4, lastAt: NOW - 10 * 86_400_000 } }, NOW);
const mutual = m.recommendReply({ ...base, authorFollowers: 4_000, supporter: { weight: 4, lastAt: NOW - 3_600_000, mutual: true } }, NOW);
ok(onceRecent.relationship > stranger.relationship, "someone who replied to you recently lifts the relationship score");
ok(regular.relationship > stranger.relationship, "a regular supporter lifts the relationship score");
ok(mutual.relationship > regular.relationship, "a recent mutual outranks a regular supporter");
ok(mutual.priority >= stranger.priority, "a mutual never ranks below an equivalent stranger");
ok(mutual.lane !== "continue" || mutual.reasons[0].startsWith("Mutual"), "the mutual reason explains the lift");
ok(m.recommendReply({ ...base, authorFollowers: 4_000, supporter: { weight: 0, lastAt: NOW } }, NOW).relationship === stranger.relationship, "zero supporter weight changes nothing");

ok(m.threadRoom(undefined) < m.threadRoom(2), "unknown competition is neutral-ish rather than best");
ok(m.reachableAudience(undefined, 500, 10) > 0 && m.reachableAudience(undefined, 500, 10) < 1, "unknown audience stays usable but cannot look ideal");


{
  const evidence = { replyDays: 3, weight: 2.6, lastAt: NOW - 60_000 };
  const replier = m.recommendReply({ ...base, authorFollowers: 4000, supporter: evidence }, NOW);
  const mention = m.recommendReply({ ...base, authorFollowers: 4000, supporter: { ...evidence, replyDays: 0 } }, NOW);
  ok(replier.priority > stranger.priority && replier.priority > mention.priority, "repeat direct replies beat comparable discovery and mentions on actual Best score");
  ok(replier.reasons.includes("Replied on 3 different days"), "observed participation explains a recommendation");
  const paused = m.recommendReply({ ...base, authorFollowers: 4000, supporter: { ...evidence, paused: true } }, NOW);
  ok(paused.priority === stranger.priority && paused.cautions.some(c => c.includes("paused")), "concentration neutralizes lift with an explanation");
  const skip = m.recommendReply({ ...base, supporter: evidence, contributionEligible: false }, NOW);
  ok(skip.priority === 0 && skip.strength === "later", "relationship does not bypass contribution eligibility");
  ok(m.responseLikelihood({ ...base, history: { replies: 4, backs: 0 } }) === m.responseLikelihood(base), "missing replies cannot prove a person ignored you");
}

{
  const score = (weight, replyDays) => m.recommendReply({ ...base, authorFollowers: 4000,
    supporter: { weight, replyDays, lastAt: NOW - 60000 } }, NOW).priority;
  ok(score(4.4, 5) > score(1.9, 2), "several recent reply dates beat a pair of visits");
  ok(score(1.9, 2) > score(1, 2), "reaction-only dates get a smaller lift");
}

{
  const score = (supporter, overrides = {}) => m.recommendReply({ ...base, authorFollowers: 4000, supporter, ...overrides }, NOW);
  const participant = { replyDays: 4, weight: 3.5, lastAt: NOW - 60_000 };
  const visitor = { ...participant, originalPosts: 3, originalDays: 3, originalWeight: 2.5, lastOriginalAt: NOW - 60_000 };
  const later = { ...visitor, returns: { posts: 2, days: 2, weight: 1.9, lastAt: NOW - 60_000 } };
  for (const modelFit of [.72, .88, .94, 1]) {
    const rank = s => score(s, { modelFit }).priority;
    ok(rank(participant) < rank(visitor) && rank(visitor) < rank(later) && rank(later) <= 1,
      `real comments on different originals beat otherwise identical thread replies at fit ${modelFit}`);
  }
  ok(score(visitor).reasons[0].includes("3 of your posts across 3 days"), "explains original visits");
  ok(score(later).reasons[0].includes("2 of your posts within a week after you replied"), "explains timing without claiming attribution");
  for (const edit of [{originalPosts:1}, {originalDays:1}, {originalWeight:0}, {lastOriginalAt:NOW+1}]) {
    ok(score({...visitor, ...edit}).priority === score(participant).priority, "no original lift from one thread, one day or invalid evidence");
  }
  for (const edit of [{posts:1}, {days:1}, {weight:0}, {lastAt:NOW+1}]) {
    ok(score({...later, returns:{...later.returns,...edit}}).priority === score(visitor).priority, "no extra credit for thin follow-up evidence");
  }
  ok(score({...visitor, originalWeight:0.6}).priority < score(visitor).priority, "older original visits carry less weight");
  const reduced = score({...later, paused:true});
  ok(reduced.priority > stranger.priority && reduced.priority < score(later).priority, "repeat comments on originals retain a smaller lift during concentration");
  ok(reduced.reducedOriginalLift && reduced.cautions.some(c => c.includes("reduced weight")), "the queue explains the retained evidence");
  ok(reduced.discovery === stranger.discovery && reduced.community === stranger.community, "the residual boost belongs only to the relationship lane");
  const concentrated = { ...visitor, paused:true };
  for (const edit of [{originalPosts:1}, {originalDays:1}, {originalWeight:.7}, {lastOriginalAt:NOW+1}, {replyDays:0}]) {
    ok(score({...concentrated,...edit}).priority === stranger.priority, "thin or invalid visits never lift a concentrated feed");
  }
  const old = {...concentrated,lastOriginalAt:NOW-10*86_400_000};
  ok(score({...old,weight:30,replyDays:40,mutual:true,lastAt:NOW}).priority === score(old).priority, "ordinary thread traffic cannot refresh original evidence during concentration");
  const frequent = {...concentrated,replyDays:14,weight:9,originalPosts:20,originalDays:12,originalWeight:8};
  ok(score(frequent).priority > score(concentrated).priority, "recent regulars remain distinguishable beyond two dates");
  ok(score({...frequent,originalPosts:60}).priority === score(frequent).priority, "multiple originals per date cannot multiply the lift");
  ok(score(frequent,{lastAuthorReplyAt:NOW-60_000}).priority < stranger.priority, "spacing still applies to a proven visitor");
  ok(score(frequent,{postedAt:NOW-2*86_400_000}).priority < stranger.priority, "strong visitors cannot displace a fresh fit with old posts");
  ok(score(frequent,{contributionEligible:false}).priority === 0, "proven visitors still need a worthwhile contribution");
  ok(score(later, { contributionEligible:false }).priority === 0, "later visits never bypass the contribution gate");
  ok(score(later, { modelFit:.2 }).priority < .5, "low-fit posts stay low even with strong returns");
  ok(score(later, { lastAuthorReplyAt:NOW-60_000 }).priority < stranger.priority, "regulars still get breathing room");
}

{
  const score = (nEff, extra = {}) => m.recommendReply({ ...base, authorFollowers:4000,
    history: { replies: 20, backs: 0, nEff }, ...extra }, NOW);
  ok(score(undefined).priority === stranger.priority && score(2).priority === stranger.priority, "unknown effort and the first two attempts are neutral");
  ok(score(3).priority < stranger.priority && score(6).priority < score(3).priority, "confirmed effort without recorded incoming replies gently favors other people");
  ok(score(20).priority >= .75 * stranger.priority && score(20).cautions[0].includes("none recorded"), "the effort discount is bounded and describes observations");
  for (const context of [
    { isReplyToOwnPost:true },
    { supporter: { weight:1, replyDays:1, lastAt:NOW } },
    { connection: { completed:1, activeWeeks:1, lastAt:NOW, established:false } },
    { lastAuthorReplyAt: NOW - 60_000 },
  ]) {
    ok(score(20, context).priority === score(0, context).priority, "effort never punishes observed participation or doubles a stronger recency limit");
  }
}

console.log(fail === 0 ? `\n✓ reply recommendation: ${pass} assertions passed` : `\n✗ reply recommendation: ${fail} failed, ${pass} passed`);
process.exit(fail === 0 ? 0 : 1);
