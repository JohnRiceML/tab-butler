# Showed up

Choose **Showed up** next to **Daily Five** in the dock to review recent conversations. The launcher counts distinct people. The tab counts open posts. Start with up to three different people, read their posts, and choose the ones where you have something specific to say. The shortlist is a time-saving suggestion. You can stop after one.

- **Draft reply** appears when the full post is on the current page. It opens an editable draft in Goobi.
- **Read on X** or **Open post** opens the exact thread in a new tab so you can check its context and reply there. Your queue stays open. Select the avatar to visit that person’s profile.
- **Done** clears that post on this device without claiming you posted. The relationship record stays intact.

## How posts get here

Goobi reads visible direct replies in the feed and on X notifications. A notification article alone is insufficient. The English “Replying to” context must name you first, or the outer text must contain your handle for a mention. A mention in a quote, a promoted item, and your own posts do not count. Other interface languages, collapsed threads and missing timestamps can leave gaps.

With a saved handle and RapidAPI key, the daily learning pass can also request up to 20 recent search results using `(to:handle OR @handle) -from:handle`. This optional ambient request respects the budget governor. The daily gate closes even on failure. Direct reply evidence comes from recipient ID, recipient handle or a known parent ID. A literal mention alone counts as a mention. Results need a timestamp. Reposts and duplicate status IDs are skipped.

## How to read the order

The three-day window uses a six-hour freshness half-life. Direct replies have a higher base weight than mentions. For a direct reply, each additional observed reply day adds 10%, capped at 30%. Account size has no effect here. The [concentration check](reciprocity.md) pauses the return-visit lift. These are local choices. See [X ranking evidence](../INTEL.md) for the separate platform mechanics.

Goobi shows up to 20 rows, at most two per handle. The first group gives each person one place. Exact reciprocal solicitations and obvious keyword promotions are excluded. Simple reactions remain visible below open conversations without adding urgency. A later confirmed reply to the same handle within 48 hours puts an item under “Possibly answered”. It may have been on another post, so the item stays available.

An exact parent ID from your recent RapidAPI reply history or an explicit **Mark as posted** on that status clears only that post for the matching account. Drafting, typing or copying never clears it. If the post had no scored feed card, Goobi records the observed source, age, available audience data and direct-reply lane without inventing a fit score.

## Ongoing connections

When a fetched reply names a captured direct reply as its parent, Goobi stores the parent ID and completion time under the active account for up to 365 days, without post text. Two matches across two calendar weeks establish an ongoing connection. This evidence can lift an already qualified post. It cannot create a recommendation on its own.

The code lives in `threads.ts`, `supporters.ts`, `relationship-memory.ts` and `x-copilot.ts`. Regression coverage includes the feed scanner, backfill, late account detection, parent matching and the ordering of distinct people.
