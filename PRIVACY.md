# Goobi privacy notice

Last updated: December 14, 2026

Goobi is a local-first browser extension for finding and drafting contributions to public conversations on X and LinkedIn, with Goobi the pixel pet. Goobi drafts; the user always posts. This notice covers the unpacked GitHub beta.

## Free mode

Free mode works without an account, API key, or social integration. It stores the list of X handles, post IDs, optional notes, completion state and up to 200 starred handles in extension-origin local storage. Only the current local day’s list is shown. Saving a new list replaces the old one. Stars persist across days. Use **Manage local data → Clear list and stars** to reset this list. Sample changes are temporary. Opening a link visits X in the browser.

Free mode makes no provider requests. Switching to it does not turn off previously enabled site integrations. Disable those separately in Settings to stop their scans. The extension declares access to supported X and LinkedIn pages so that opted-in features can run. On a new install neither copilot reads posts before setup and consent.

## What stays in the browser

Goobi stores settings and working data in Chrome local storage, including API keys, X handle and focus, shared voice examples, optional LinkedIn-specific voice notes/examples, an explicit LinkedIn comment thesis, the user-authored SOUL.md, daily goals, products, X reply activity, LinkedIn in-review and Commented activity, post drafts, target lists, and local profile-check booleans. The LinkedIn thesis contains only user-entered professional arena, reputation goal, target audiences/post situations/contribution lanes, exclusions, and relationship-spacing preferences. LinkedIn activity receipts contain post identity, displayed author, optional visible profile-path key, optional permalink, and timestamps, but not draft text or per-draft Real detail. X and LinkedIn activity use separate ledgers.

**Learn from my X replies** uses the saved account and RapidAPI connection to measure up to 200 public replies you wrote in the last 60 days. Each refresh can use up to 17 requests under your existing budget. After you opt in, opening Goobi on X can refresh the profile once a week. This feature processes replies in memory and stores the account, update time, version and aggregate measurements locally. For Community Spark drafts without custom instructions, Claude receives a short summary of length, capitalization, punctuation and question habits. Your public reply text stays out of this summary and your shared voice notes stay unchanged. Pause use and refreshes in **Best bets**.

X edit learning compares a generated draft with the reply you confirm through Goobi. The local reply log already keeps a normalized reply and an excerpt. Edit learning adds only flags for changes to length, initial case, final punctuation and agreement openers. The typing guide can carry numeric and boolean draft features across navigation. Goobi uses the last 30 eligible edits within 60 days and sends only predefined style suggestions derived from consistent changes to Claude. The feature adds no raw draft or edit examples to model requests. Pause collection and use in **Best bets**. This leaves earlier records in the local reply log.

To recognize the parent of a visible reply, Goobi stores up to 100 public post IDs and publication times from your own X Posts tab and uses those from the past 60 days. On X, Showed up stores up to 5,000 recent interactions across accounts for up to 60 days. A record can include the active account, author handle, name, avatar URL, observed follower count, status ID, parent status ID when available, whether the parent is an original or reply, time, interaction type and up to 240 characters of visible public text. Goobi uses this sample locally to order conversations and count returning participants. Older records may lack an account label. Goobi associates these with the saved learning account, reply ledger owner or active account during migration. Exact completed exchanges retain parent IDs and timestamps by account for up to 365 days. Selecting a post for drafting still shares that post and context as described below.

Goobi has no production server, account system, advertising SDK, or product-analytics service. The developer does not receive this locally stored data.

On LinkedIn, clicking **Copy & review** immediately writes a local Commented activity mark and removes the opportunity from Goobi's queue. This is a workflow shortcut based on the user's click, not verification that LinkedIn received or published the comment; the mark can be undone from the LinkedIn dock.

## Data sent to Anthropic

Claude features use the Anthropic API directly with the API key supplied by the user. Opportunity analysis uses Claude by default; when Jev-only analysis is enabled, those requests go only to TypeSafe. Comment drafting remains on Claude. Depending on the action, Goobi sends:

- public X post text, author handles, the saved focus, and saved product names/descriptions for reply-opportunity scoring while the X copilot is enabled;
- post text visible in the user's LinkedIn feed, displayed author names, bounded visible headline/person-or-company/connection-label context, the saved focus, and the user-written LinkedIn comment thesis for person/post/contribution scoring while the LinkedIn copilot is enabled;
- selected public post/context, saved voice examples, the user-authored SOUL.md, optional product context, a bounded selection of cached original X posts matching the saved account (with dates, for continuity of experience and positions), and user steering when the user requests a reply draft;
- selected LinkedIn feed post/context, the same bounded author context and comment thesis, Goobi's person/post/contribution guidance, saved conversation focus, shared voice, optional LinkedIn-specific voice notes/examples, SOUL.md, a bounded selection of cached original X posts matching the saved account (with dates, for cross-platform continuity), and user steering when the user requests a LinkedIn comment draft; redrafting also sends the user's edited draft, and an optional Real detail is sent only for that draft and is not stored;
- public source posts, recent public posts from the user's account, niche, voice, SOUL.md, and follower tier when the user requests Post ideas or rewrites one;
- aggregate pattern and length evidence derived from an imported X analytics CSV (never raw rows) when the user requests Post ideas or a reply draft with Community Spark enabled.

Goobi does not send browser tab titles, URLs, browsing history, bookmarks, or idle timing. Earlier builds included a tab manager that could send tab titles, URLs, and idle timing to Claude on request; that feature has been removed, and the extension no longer requests the `tabGroups`, `bookmarks`, `history`, `idle`, `sessions`, or `system.memory` permissions. Any tab-archive data or "Goobi" bookmark folder an earlier build created is left in place and is not read. The same holds for DM notes and growth history saved by the removed DM workspace and growth loop: they stay in Chrome local storage, are no longer read, sent, or pruned, and are deleted when the extension's data is cleared or the extension is uninstalled.

LinkedIn author profile-image URLs and canonical visible `/in/` or `/company/` paths may be read from the visible post. Images render only in the local Goobi card and are neither sent nor stored. The normalized profile path is retained only as an author-spacing key in local Commented activity and is not sent to Anthropic. Goobi does not open or fetch author profiles.

The extension does not send browser cookies, X or LinkedIn passwords, native X direct-message inbox contents, LinkedIn messages, or an automatically read private-message history. Anthropic processes API data under the terms and settings of the user's Anthropic API account. See the [Anthropic Privacy Center](https://privacy.anthropic.com/).

## Optional data sent to TypeSafe (Jev)

**Jev-only analysis** is off by default and has its own disclosure opt-in. When enabled, visible X/LinkedIn posts, public X posts retrieved for Daily Five, quoted context, displayed author metadata, shared conversation focus, and LinkedIn thesis go to `api.typesafe.ai` during opportunity scans. Jev chooses fit, risk, an observed excerpt, and a predefined contribution direction; it does not write comments. This analysis does not send SOUL.md, personal facts, drafts, voice samples, own-post history, product descriptions, DMs, or browser history. Analysis errors do not fall back to Anthropic. Turn the toggle off to return analysis to Claude.

Jev comment review requires its own TypeSafe API key and a separate disclosure opt-in. It is off by default. In observation mode, each explicitly requested X reply or LinkedIn comment draft/redraft sends the selected post and context, final draft, SOUL.md, explicitly supplied personal facts (including a transient LinkedIn Real detail when supplied), and bounded own-post history to `api.typesafe.ai`. It does not receive voice samples, ambient feed scans, DMs, or browser history. TypeSafe processes this data under the user's API account terms; see [TypeSafe's policies](https://docs.typesafe.ai/legal).

The feature records up to 50 local metadata-only observations: platform, time, model, latency, input-token count, potential-issue labels, or a sanitized error code. It does not store post text, draft text, profile material, or Real detail in this log. Observation mode never changes or blocks a comment; model judgments are not verified mistakes. Turn it off, clear its summaries, or disconnect it from the Jev analysis settings. Turning it off or disconnecting cancels active comment work and stops future Jev requests.

## Searching for repeat commenters on X

When you open **Latest posts from repeat commenters**, X receives a search query with up to 12 public handles. Goobi keeps the comment counts, scores and reply history local to this selection. Normal feed analysis applies to the posts you view.

## Data sent to RapidAPI and the X-data provider

The optional Best bets history check can send a handle, public account ID, date range, page cursors and public post IDs to Twttr to look up older replies. Checking a replacement key verifies it with the provider before saving it locally. The alternative X search opens a public query on X and records visibly addressed replies in local history.

**Connected Daily Five** can check up to 12 returning commenters’ public profiles and timelines on opening Goobi on X, using up to 24 governed lookups per run. It sends up to 18 recent public posts to the configured analysis provider for scoring. The list is reused for the local day. Refresh or reopening a partial list after 30 minutes may run another check. Skip uses reviewed posts and does not start new data lookups. Chrome local storage retains the current list per account, including public post excerpts, author details, scoring evidence and progress. The next day’s list replaces it. Marking a slot done does not post or record a verified reply.

With a RapidAPI key and saved handle, opening the dock can trigger a daily search for public replies and mentions of that handle and checks of recent public reply history. When these checks or other X-data features run, Goobi sends public X handles, search queries, and endpoint parameters to the configured `twitter241` RapidAPI provider. Returned public profile and post data is used for follower counts, recommendation context, Targets, own-post measurements, and outcome learning. The feature is optional and governed by the user's RapidAPI subscription and the provider's terms.

## How the data is used

Goobi uses data for the local list and the features you enable, including X recommendations, learning, LinkedIn comment drafting and account feedback. It does not sell data, use it for advertising, build unrelated profiles, or allow the developer to read private user content.

Goobi's use of information obtained through Chrome APIs is limited to providing and improving its disclosed user-facing features and follows the Chrome Web Store User Data Policy's Limited Use requirements.

## Retention and deletion

Local data remains until the user clears it, removes individual saved items where controls are available, clears the extension's site data in Chrome, or uninstalls the extension. API providers may retain transmitted data under their own policies and the user's account arrangements.

Goobi keeps recent RapidAPI responses in this browser's local extension storage so it can reuse them instead of paying for the same lookup again. Entries are reused for between five minutes and a day depending on the data, and the store is limited in size.

Removing the Anthropic or RapidAPI key stops future calls to that provider. Turning off a social copilot stops that platform's processing after the open X or LinkedIn page is reloaded.

## Security

External requests use HTTPS. API keys are stored in Chrome local extension storage and are sent only to the provider they authenticate. Keys are not bundled in the extension or placed in an X or LinkedIn page.

## Contact

[JohnRiceML](https://github.com/JohnRiceML) maintains Goobi. Use [GitHub Issues](https://github.com/JohnRiceML/tab-butler/issues/new) for general questions about data use or to request a private contact. Issues are public. Never include credentials, private messages or account exports. Follow [the security reporting guide](SECURITY.md) for sensitive concerns.
