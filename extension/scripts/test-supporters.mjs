/**
 * Unit test for the reciprocity engine (supporters.ts). esbuild → data-URL import.
 * Run: node scripts/test-supporters.mjs
 */
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as esbuild from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const js = (await esbuild.build({ entryPoints: [join(here, "../src/lib/supporters.ts")], bundle: true, format: "esm", write: false })).outputFiles[0].text;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) pass++; else { fail++; console.error("  FAIL:", l); } };
const near = (a, b, l, eps = 1e-9) => ok(Math.abs(a - b) < eps, l + ` (got ${a} vs ${b})`);
const NOW = 1_700_000_000_000;
const DAY = 86_400_000;
const ev = (handle, kind, at, extra = {}) => ({ at, handle, kind, key: `${kind}:${handle}:${at}`, ...extra });

// ---- only reply+mention are scored; like/repost are chips, not scores ----
{
  const inbound = [];
  for (let i = 0; i < 5; i++) inbound.push(ev("alpha", "reply", NOW - i * DAY));
  inbound.push(ev("bravo", "reply", NOW));                 // one-off
  inbound.push(ev("charlie", "like", NOW));                // like ONLY
  inbound.push(ev("delta", "reply", NOW), ev("delta", "reply", NOW - DAY), ev("delta", "like", NOW));
  const sup = m.aggregateSupporters(inbound, NOW);
  ok(sup.supporters.alpha && !sup.supporters.charlie, "a like-only account is NOT a scored supporter");
  ok(sup.supporters.delta.likes === 1 && sup.supporters.delta.replies === 2, "likes are tallied as a chip on a scored supporter, not scored");
  const { ranked, learning } = m.rankSupporters(sup);
  ok(ranked.some((r) => r.handle === "alpha"), "well-sampled supporter is ranked");
  ok(learning.some((r) => r.handle === "bravo") && !ranked.some((r) => r.handle === "bravo"), "a one-off engager → still learning");
}

// ---- reply and mention weigh equally (count-anchored shrinkage) ----
{
  const reps = [], mens = [];
  for (let i = 0; i < 5; i++) { reps.push(ev("r", "reply", NOW - i * DAY)); mens.push(ev("mm", "mention", NOW - i * DAY)); }
  near(m.aggregateSupporters(reps, NOW).supporters.r.support, m.aggregateSupporters(mens, NOW).supporters.mm.support, "reply and mention weigh identically");
}

// ---- fuseMutual: relationship labels + cohort invariance ----
{
  const inbound = [];
  for (let i = 0; i < 5; i++) inbound.push(ev("alpha", "reply", NOW - i * DAY));
  const sup = m.aggregateSupporters(inbound, NOW);
  const invMutual = { accounts: { alpha: { invest: 0.9, nEff: 5 } }, muInvest: 0.5 };
  ok(m.fuseMutual(invMutual, sup).alpha.rel === "mutual", "engages me + I engage them → mutual");
  ok(m.fuseMutual({ accounts: {}, muInvest: 0.5 }, sup).alpha.rel === "fan", "they support me, I don't reciprocate → fan");
  // one-way-you: I invest in someone who never engages me
  const supEmpty = m.aggregateSupporters([], NOW);
  ok(m.fuseMutual({ accounts: { x: { invest: 0.9, nEff: 5 } }, muInvest: 0.5 }, supEmpty).x.rel === "one-way-you", "I show up for them, they don't → one-way-you");
  // cohort invariance: adding an unrelated whale doesn't change alpha's label
  const before = m.fuseMutual(invMutual, sup).alpha.rel;
  const inboundBig = [...inbound]; for (let i = 0; i < 20; i++) inboundBig.push(ev("whale", "reply", NOW, { followers: 500000 }));
  const supBig = m.aggregateSupporters(inboundBig, NOW);
  const invBig = { accounts: { alpha: { invest: 0.9, nEff: 5 }, whale: { invest: 5, nEff: 50 } }, muInvest: 0.5 };
  ok(m.fuseMutual(invBig, supBig).alpha.rel === before, "label is cohort-invariant when a whale joins the cohort");
}

// ---- VOLUME drives support, not follower count (a loyal frequent supporter outranks a rare whale) ----
{
  const inbound = [];
  for (let i = 0; i < 15; i++) inbound.push(ev("loyal", "reply", NOW - i * DAY, { followers: 400 }));
  for (let i = 0; i < 5; i++) inbound.push(ev("bigfan", "reply", NOW - i * DAY, { followers: 9000 }));
  const sup = m.aggregateSupporters(inbound, NOW);
  ok(sup.supporters.loyal.support > sup.supporters.bigfan.support, "15-reply/400-follower loyal OUTSCORES a 5-reply/9k-follower whale (volume drives, not followers)");
  ok(m.rankSupporters(sup).ranked[0].handle === "loyal", "rankSupporters puts the frequent supporter first, not the bigger account");
}

// ---- fuseMutual labels are invariant to the invest cohort MEAN (fixed ref, not the live mean) ----
{
  const inbound = [];
  for (let i = 0; i < 8; i++) inbound.push(ev("pair", "reply", NOW - i * DAY, { followers: 3000 }));
  const sup = m.aggregateSupporters(inbound, NOW);
  const inv = (mu) => ({ accounts: { pair: { invest: 0.55, nEff: 5 } }, muInvest: mu });
  const relLo = m.fuseMutual(inv(0.5), sup).pair.rel;
  const relHi = m.fuseMutual(inv(0.6), sup).pair.rel;
  ok(relLo === relHi, `label invariant to the invest cohort mean (muInvest 0.5 vs 0.6 → same: ${relLo}/${relHi})`);
}

// ---- reciprocal-ring (pod) detector ----
{
  const inb = [ev("m0", "reply", NOW), ev("m1", "reply", NOW), ev("m2", "reply", NOW)];
  const ring = m.reciprocalConcentration(inb, ["m0", "m1", "m0", "m1", "x1", "x2", "x3", "x4"], NOW);
  ok(ring && ring.count === 4 && Math.abs(ring.pct - 0.5) < 1e-9, "a closed loop (≥40% of recent replies to supporters) → ring detected");
  ok(m.reciprocalConcentration(inb, ["a", "b", "c", "d", "e", "f", "g", "h"], NOW) === null, "well-spread replies → no ring");
}

// Daily backfill: search results become inbound records for the Showed up queue.
{
  const NOW = 1_700_000_000_000, D = 86_400_000;
  const tweets = [
    { id: "1", author: "Alice", replyToHandle: "Me", text: "great point", postedAt: NOW - D, isReply: true },
    { id: "2", author: "bob", text: "cc @me worth a read", postedAt: NOW - 2 * D, isReply: false },
    { id: "3", author: "Me", text: "my own reply", postedAt: NOW - D, isReply: true },
    { id: "4", author: "carol", replyToHandle: "Me", text: "old", postedAt: NOW - 61 * D, isReply: true },
    { id: "5", author: "dave", replyToHandle: "Me", text: "already harvested", postedAt: NOW - D, isReply: true },
    { id: "1", author: "Alice", text: "duplicate id", postedAt: NOW - D, isReply: true },
  ];
  const recs = m.inboundFromSearch(tweets, "@me", new Set(["5"]), NOW);
  const ids = recs.map((r) => r.postId).join(",");
  const check = (c, l) => { if (c) pass++; else { fail++; console.error("  FAIL:", l); } };
  check(ids === "2,1", `backfill keeps new inbound only, oldest first (got ${ids})`);
  check(recs.find((r) => r.postId === "1")?.kind === "reply" && recs.find((r) => r.postId === "2")?.kind === "mention", "replies and mentions are labelled");
  check(recs.every((r) => r.key === r.postId), "records are keyed by status id like the DOM harvest");
  check(m.inboundFromSearch([], "me", new Set(), NOW).length === 0, "an empty search adds nothing");
}

{
  const row = (id, text, extra = {}) => ({ id, text, author: "@Alice", isReply: true, postedAt: NOW, ...extra });
  const recs = m.inboundFromSearch([
    row("1", "unrelated conversation context"),
    row("2", "@me2 and me@example.com"),
    row("3", "RT @me this", { isRepost: true }),
    row("4", "@someone cc @Me", { replyToHandle: "someone" }),
    row("5", "stripped reply", { replyToUserId: "99" }),
    row("6", "known parent", { replyToId: "88" }),
    row("7", "@me no date", { postedAt: undefined }),
    row("8", "@me future date", { postedAt: NOW + DAY }),
    row("9", "@me self", { author: "ME" }),
    row("10", "https://example.com/@me"),
    row("bad/id", "@me invalid status"),
  ], "@Me", new Set(), NOW, 60, { ownerId: "99", ownPostIds: new Set(["88"]) });
  ok(recs.map((r) => r.key + r.kind).join() === "4mention,5reply,6reply", "search checks the recipient independently of the query and rejects noise");
  ok(recs.every((r) => r.handle === "alice" && r.ownerHandle === "me"), "owner and author identities are canonical");
  ok(m.inboundFromSearch([row("7", "@me")], "", new Set(), NOW).length === 0, "no owner means no attribution");
  const legacy = { at: NOW, handle: "ALIce", key: "4", postId: "4", kind: "mention" };
  const merged = m.mergeInboundRecords([legacy, legacy, { ...legacy, key: "999", postId: "999", at: NOW - 61 * DAY }], recs, NOW, "other");
  ok(merged.length === 4 && merged.filter((r) => r.key === "4").length === 2, "deduplicate within each owner, preserve separate evidence for both accounts");
  ok(m.mergeInboundRecords(merged, recs, NOW).length === merged.length, "cross-tab replays are idempotent");
  ok(m.mergeInboundRecords([legacy], [], NOW).length === 0, "legacy records without an owner are not surfaced");
  const many = Array.from({ length: m.SUPPORTERS_MAX + 2 }, (_, i) => ({ ...legacy, at: NOW - i, key: String(i), postId: String(i) }));
  const capped = m.mergeInboundRecords(many, [], NOW, "me");
  ok(capped.length === m.SUPPORTERS_MAX && capped[0].at === NOW - m.SUPPORTERS_MAX + 1 && capped.at(-1).at === NOW, "old backfills cannot evict a newer event");
}


{
  const burst = Array.from({ length: 12 }, (_, i) => ev(i % 2 ? "@BOB" : "bob", "reply", NOW - i * 1000, { followers: 900000 }));
  const sup = m.aggregateSupporters([...burst, ev("bob", "mention", NOW - DAY), ev("bob", "like", NOW), ev("bob", "reply", NOW - 62 * DAY)], NOW);
  const b = sup.supporters.bob;
  ok(b.activeDays === 2 && b.replyDays === 1 && b.replies === 12 && b.nSup < 2, "cap bursts by UTC day, ignore expired events, retain raw activity");
  ok(!m.rankSupporters(sup).ranked.length, "a single burst cannot crown a supporter");
  ok(m.reciprocalConcentration(burst, ["@Bob", "BOB", "bob", "Bob", "a", "b", "c", "d"], NOW)?.count === 4, "concentration canonicalizes outbound and inbound handles");
}

// Resolve the direct target separately from the conversation root. A reply to someone
// else's reply on my original isn't a comment on my post, even when it mentions me.
{
  const row = (id, replyToId, extra = {}) => ({ id, replyToId, author: "Bob", replyToHandle: "me",
    postedAt: NOW, isReply: true, text: "A useful reply", ...extra });
  const direct = row("10", "101", { conversationId: "101" });
  const input = [direct, row("11", "202", { conversationId: "101" }), row("12", "303"),
    row("13", "404", { conversationId: "404", replyToHandle: "other", text: "cc @me" }),
    row("14", undefined), row("15", "505", { replyToHandle: undefined }), row("16", "606", { replyToHandle: undefined }),
    row("17", "707", { replyToUserId: "other", conversationId: "707" }),
    row("18", "808", { conversationId: "808" })];
  const records = m.inboundFromSearch(input, "ME", new Set(), NOW, 60, {
    ownerId: "mine", ownPostIds: new Set(["505", "808"]), ownReplyIds: new Set(["606", "808"]),
  });
  const find = id => records.find(e => e.key === id);
  ok(find("10").replyScope === "original" && find("10").replyToId === "101", "direct reply to owner's root is a verified original comment");
  ok(find("11").replyScope === "thread" && find("12").replyScope === "unknown", "nested and unknown parent scopes stay separate");
  ok(find("13").kind === "mention" && !find("13").replyToId && !find("14").replyScope && !find("17"), "mentions, ambiguous replies and non-owner recipients cannot prove an original");
  ok(find("15").replyScope === "original" && find("16").replyScope === "thread" && find("18").replyScope === "thread", "known original and reply IDs resolve stripped metadata, contradictions fail closed");
  const other = { ...find("12"), ownerHandle: "other" };
  const original = [...records, other];
  const enriched = m.scopeInboundRecords(original, "@Me", new Set(["303"]));
  ok(enriched.find(e => e.key === "12").replyScope === "original" && enriched.at(-1) === other && find("12").replyScope === "unknown", "later evidence enriches only matching owner's rows, immutably");
  ok(m.scopeInboundRecords(enriched, "me", new Set(["303"])) === enriched, "scoping a second time is a no-op");
  const dom = { ...find("10"), replyToId: undefined, replyScope: undefined };
  const fresh = m.inboundFromSearch([direct], "me", new Map([["10", dom]]), NOW);
  ok(fresh.length === 1 && !m.inboundFromSearch([direct], "me", new Map([["10", fresh[0]]]), NOW).length, "known DOM status gains search proof only once");
  const legacy = { ...dom, ownerHandle: undefined };
  for (const stale of [dom, legacy]) {
    for (const [a,b] of [[[stale], fresh], [fresh, [stale]]]) {
      const [merged] = m.mergeInboundRecords(a, b, NOW, "me");
      ok(merged.replyScope === "original" && merged.replyToId === "101" && !merged.legacy, "proof survives stale writes and legacy migration in either order");
    }
  }
}

{
  const own = (postId, replyToId, age, extra = {}) => ({ ownerHandle: "me", handle: "@Alice", key: postId, postId, replyToId,
    kind: "reply", replyScope: "original", at: NOW - age * DAY, text: "a useful comment", ...extra });
  const events = [
    own("10","101",8), own("11","101",5), // same parent revisited after outreach
    own("12","102",5), own("13","103",5), // two posts but only one date
    own("14","104",0,{ text: "wow" }), own("15","105",1,{ replyScope: "thread" }),
    own("16","106",1,{ replyScope: "unknown" }), own("17","107",1,{ legacy: true }),
    own("18","108",1,{ kind: "mention" }), own("19","109",1,{ text: "f4f" }),
    own("20","110",1,{ ownerHandle: "else" }), own("21","111",61), own("22","112",-1),
  ].reverse();
  const risk = text => text === "wow" ? "generic" : text === "f4f" ? "promotional" : undefined;
  const a = m.aggregateSupporters(events.filter(e => e.ownerHandle === "me"), NOW, risk).supporters.alice;
  ok(a.originalPosts === 4 && a.originalDays === 3 && a.lastOriginalAt === NOW && a.threadReplies === 1, "count distinct originals and first-visit dates even when records arrive out of order");
  near(a.originalWeight, 0.5 ** (8 / 14) + 0.5 ** (5 / 14) + 0.5, "decay one original credit per date, half weight for bare reactions");
  const contact = { author: "ALICE", postId: "999", at: NOW - 7 * DAY, confirmation: "manual" };
  const report = (...sent) => m.originalReturns(events, sent, "ME", NOW, risk).alice;
  const outcome = report(contact, { ...contact, at: NOW - 6 * DAY });
  ok(outcome.posts === 3 && outcome.days === 2 && outcome.lastAt === NOW, "later original visits attributed once across overlapping windows, including day seven");
  near(outcome.weight, 0.5 ** (5 / 14) + 0.5, "return weight excludes the earlier conversation reopened later");
  for (const extra of [{ ownerHandle: "else" }, { confirmation: undefined }, { lane: "inbound" },
      { postId: "10" }, { source: "showed-up" }, { author: "someone" }, { at: NOW - 20 * DAY },
      { at: NOW + 1000 }, { at: NOW - 1000 }]) {
    ok(!report({ ...contact, ...extra }), "exclude non-outreach, unrelated, future, stale or same-day contact " + JSON.stringify(extra));
  }
  ok(!m.originalReturns(events, [contact], "", NOW).alice, "without a verified owner there is no attribution");
}

console.log(fail === 0 ? `\n✓ supporters: ${pass} assertions passed` : `\n✗ supporters: ${fail} failed, ${pass} passed`);
process.exit(fail === 0 ? 0 : 1);
