# Who shows up for you

Open **Supporters** to see who replied to or mentioned you. **Your circle** shows where you spent time. [Showed up](tend-threads.md) lists recent conversations you can answer now. A two-way activity label says nothing about who follows whom.

## What counts

- Goobi groups handles without regard to case or a leading @. A status counts once per owner. A confirmed direct reply takes precedence over a mention.
- The local sample covers up to 60 days and 5,000 events across accounts. Updates merge across tabs by account and status ID. Earlier records lack an owner. Migration uses the saved learning account, then the reply ledger owner, then the active account. Mixed history from older versions cannot be separated reliably.
- Each UTC date contributes at most one unit of support, using the most recent reply or mention on that date. Its weight halves every 30 days. The display still reports raw counts. Reach, likes and reposts add no weight.
- Supporters waits for 12 observed events. It ranks up to five people with at least three weighted days each. The two-way badge uses fixed reference values for support and reply investment, minimum samples on both sides, and direct replies on at least two dates.
- The Best sort favors people who returned on different days. A single mention cannot earn that label. It still requires a useful, grounded contribution. The same-author cooldown remains in force.
- If at least four of the last eight confirmed replies went to accounts seen engaging in the preceding 30 days, Goobi pauses the general visitor bonus. Best fit still gives a smaller advantage to people who commented on different originals on separate days and have at least one weighted day on originals. Additional recent dates matter more than extra comments on one day. This is a local reminder to meet new people. X has not supplied this threshold.

## Best bets

Open **X measured outcomes → Best bets**. The conversation view uses the same recent reply weights as the feed and thread queue. A day with only a recognized bare reaction counts half. Other reply days count once. Weight halves every 14 days. Mentions never refresh a reply date. The separate 30-day activity count above still controls eligibility and badges. The feed also considers the post, freshness and your recent replies to that person.

Choose **Latest posts from repeat commenters** to open a focused feed in X. Goobi picks up to 12 people by weighted days on your originals. Each must have commented on two different originals on separate days and visited an original within 14 days. Goobi leaves out anyone you confirmed replying to in the past 24 hours. Opening the link sends X a search for posts by those handles with replies and reposts filtered out. Goobi applies the normal feed checks to visible results. The link stays hidden when nobody qualifies.

The 30-day strip shows UTC dates. Use the latest reply link to check context. “You answered” requires an exact status match. “Back” counts distinct later UTC dates on which the person replied within seven days of one of those answers. Overlapping windows count a date once.

The original-post comparison ranks people who had already commented on an original. It checks how many of the top ten commented again on a different original during the later window. The two rankings use the same candidates and outcomes. One uses weighted days on originals and the other counts all replies.

The comparison holds out the last half of the observed date range, up to 14 dates. When more than ten people replied earlier, it compares how many of the top ten by weighted days and by total messages returned. Ties use the latest reply. Missing notification days and older, unverified records can skew both counts. This comparison describes one sample and does not establish a causal effect.

## Checking results

In **Your circle**, Goobi looks at a two-week period ending seven days ago. It takes the first confirmed reply to each person during that period, then counts distinct people observed replying to you in the next seven days. It also counts how many did so on multiple UTC dates. This appears once five people qualify. RapidAPI and manual confirmations count. Drafts and pending attempts do not.

A later reply could be on another thread. A person absent from the sample may still have answered. The count describes observed activity and cannot establish that a comment caused a return. The optional paid history check may miss older posts.

Separately, the approximate reply-back calculation uses the most recent preceding reply to that person within 72 hours. Reopening the dock cannot spread one event over several comments. The ranking recomputes these matches from recent confirmed records, so inflated legacy flags cannot drive new choices. Diagnostics using older saved flags may still contain earlier overcounts.

Implementation lives in `supporters.ts`, `learn-stats.ts`, `reply-recommendation.ts`, and `x-copilot.ts`. Tests cover repeated events, different-day returns, mixed-case handles, owner switches, small samples and the concentration guard.


## Comments on your original posts

**Best bets → On my originals** uses parent IDs from the X data provider or from a visible thread. With Goobi on, visiting your own English-language Posts tab saves up to 100 public status IDs. Opening a direct reply from Notifications can match its visible parent against that list if the two posts appear in adjacent cells and the author, text, status ID and times agree. This visible match depends on X’s page layout. An exact parent matching one of your own originals qualifies, as does a direct reply to you whose parent is the conversation root. Ambiguous replies stay in conversation history. Each visitor gets one date per distinct original. Two originals on separate dates qualify for added priority when the post is a good fit.

**After my outreach** counts the first observed comment on each original if it came on a later UTC date within seven days of your confirmed reply to that person. Answers to known inbound posts are excluded. This measures timing and cannot prove influence. Coverage depends on the history available. The daily check runs on dock open with the X data connection enabled. **Showed up → Check recent comments** requests up to 50 search results. On plans without search access, it can check the five most recent originals via the timeline and comments endpoints instead.

When outreach repeatedly goes to one person with no direct conversation observed, Goobi gradually reduces priority by up to 25%. A stronger existing repeat-author limit takes precedence. Fresh inbound replies remain eligible.

## Learning from public replies and edits

Choose **Best bets → Learn from my X replies** to measure up to 200 public replies from the last 60 days. A refresh uses up to 17 RapidAPI requests. Once enabled, Goobi checks for a weekly refresh when you open the X dock. Community Spark uses this summary for drafts without custom instructions. It defaults to a statement unless you choose Ask. You can still request a question in a rewrite.

Edit a draft in Goobi before copying it, then mark the posted reply in Goobi. Changes made after pasting into X are not seen. The latest 30 eligible style changes across distinct posts in 60 days inform suggestions. A pattern needs at least four examples and two thirds agreement. Canceled drafts, bare manual tallies, unconfirmed copies and edits from a different account cannot teach a preference. **Best bets → Use my X reply style and learn from edits** shows current suggestions and lets you pause both collection and use.

## Backfilling comment history

In **Best bets**, open **Find replies on X** or **Find older replies**. Leave Latest selected and scroll. Goobi checks visible replies addressed to the signed-in account, including older ones, without sending the archive for feed scoring. Search terms alone never establish a reply. The dedicated search uses the English “Replying to” label and only counts the first recipient. A gap in the search results or a missing date does not imply that nobody replied.

Open your own Posts tab, then open individual replies from **Review unmatched replies on X**. Goobi checks for an adjacent parent on that specific reply page. A previously unverified notification also needs an exact timestamp match and a known original. Reload Best bets to see the new matches.

**Backfill up to 60 days** uses the saved RapidAPI key under Goobi’s normal data budget. Goobi verifies the public profile or a recent authored post, then reads your posts and their conversations, up to 350 pages total. Only matching direct parent IDs qualify. When search is unavailable on your plan, the daily check can use your five latest originals. Each successful page merges into the local history. Stopping the check, a later provider error or a repeated page leaves earlier matches available. The provider can limit coverage. **Check or replace RapidAPI key** only saves a replacement after verifying it. A 401 means authentication failed. Check the application key in the account subscribed to Twttr.
