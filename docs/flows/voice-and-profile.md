# Voice + profile (the popup)

> The X-copilot settings screen where you tell Goobi who you are — handle, niche, voice, SOUL.md, daily goals, products — and one-click "learn" your reply voice from your real X history.

**Surface:** the extension popup, the side panel's X settings. Rendered by `src/popup/popup-x.ts` into `#view-x`. None of this is on x.com itself; it is the config that the on-page dock and background scoring read.

## What it does for the user
This is the one place you describe yourself so every draft sounds like *you* and targets the right posts. You fill in what's worth replying to (niche), a reply-voice sample, and a user-owned **SOUL.md** for your beliefs/themes/boundaries; set daily Reply/Post/DM-person goals; then optionally add products and draft defaults. **Learn my voice** reads recent replies for style only. Everything is stored locally.

## How the user uses it
1. Open the popup and click the **"X copilot"** tab.
2. See **"Replies sent"** (today / week / all-time counters + a 7-day bar trend), the **"Account safety"** card (Healthy / Caution / Ease off, with a reply-pace meter), and the **"Signal health"** card — why the honest panels are quiet, in numbers: the outcome measure pass's last run, measured outcomes vs the fit-validity gate (n/12), engaged-back credits, harvest freshness (notifications / own-posts / profile-coach), and coverage-cache sizes. Every learner stays silent below its min-N gate rather than guessing; this card is the distance to each gate — so "quiet" and "broken" stop looking identical.
3. Toggle the copilot on/off with the switch in the section header.
4. Fill **"What's worth replying to"** (niche textarea) and add **products** (name + optional URL + one-liner each; "+ Add product" appends a row, favicons hydrate from Chrome's cache). The niche does double duty, and the format matters: **search keywords first, then `;`, then intent** (e.g. `AI SaaS, indie founders, MRR; posts I can add a specific build lesson to`). Every search path (Find spots, post ideas, heavy hitters) runs the keyword clause through `twttr.ts:nicheSearchQuery`, which **ORs your topics** so a post matching ANY of them qualifies (a raw multi-keyword niche is an implicit AND that returns almost nothing — the cause of the "try a broader niche" empty-pool error); the full text — intent included — goes to the Claude scorer. Phrase the keywords as words that appear in *substance* posts, not in bait ("MRR", "shipped", a stack), or the searches pull the niche's spam slice. Live-verified behavior note: on **Latest** searches the busiest topic can flood the recency window (the OR is honored, but a topic posted every second drowns a slower one in a 40-post pull) — if one of your topics never surfaces, run it as its own niche occasionally or lean on Top-based surfaces (heavy hitters) where slower topics compete on engagement instead of recency.
5. Optionally set **Draft defaults** — a default angle and (if products exist) a default product. Also set your **X Premium tier** — an honest context flag that NEVER changes any score: external data (Buffer, 18.8M posts) shows tier is the largest reach covariate, so Goobi uses it only in coaching copy (a labeled external-study callout for free-tier users; silence when unset — unknown ≠ free).
6. **The profile coach** (renders in the dock's insights panel): visit your OWN profile once with Goobi on and it harvests the conversion surface at $0 (pinned post id + bio length, DOM-only, guarded against half-loaded pages). `profile-check.ts` then reports measured findings — "your pinned post ranks #4 of your last 15 by views — your #1 isn't pinned", empty/thin bio — because replies earn the profile CLICK but the profile converts it into the FOLLOW, and that surface was previously untouched by the product. Silent without a harvest; never guesses.
7. Paste a **RapidAPI key** (twitter241 provider) to enable reach-aware ranking + voice-learning; a monthly usage meter shows if a key is stored.
8. Save your X handle, enable the copilot and click **Learn my voice**. Check the sample size and median length in the confirmation. Open **Best bets** to see question frequency and punctuation or pause learning. Your manual voice notes stay intact.
9. Edit the voice box if desired. Fill **SOUL.md** directly or use the starter template; voice controls style, while SOUL.md is your curated digital brain. Capture beliefs, what you want to be known for, real stories and lessons, approved phrasing, and boundaries. Keep tentative ideas labeled. Goobi revisits your core ideas through fresh applications; you remain the source of the thinking and review every draft.
10. Set daily goals for verified Replies and Posts (`0` disables one), then click **Save changes**.

## Settings survive reinstalls: the local seed file
A plain extension **reload keeps everything** (`chrome.storage.local` persists). What wipes settings is a **remove + re-add** (needed when permissions change). The fix: copy `extension/goobi.local.example.json` → `extension/goobi.local.json`, fill in your keys / handle / followers / niche / voice / products, and build. The build copies it into `dist/`, and on a fresh install the service worker (`seedFromLocalFile`) fills every **empty** setting from it — it never overwrites values you've since edited in the panel. The file holds real secrets in plaintext, so it is **gitignored** (and `dist/` is too): machine-local only, never commit or share it, rotate anything that leaks.

## How it works
**Load:** `getData()` reads all `X_*` keys from `chrome.storage.local` (including the reply log and separate local pace-reset baseline) plus, if a data key is stored, a `GET_TWTTR_METER` round-trip. Reply stats come from the per-day `X_REPLY_LOG_KEY` buckets. Account safety rebuilds lane-tagged events and calls shared `replyPaceStatus(events, now, resetAt)`—a pure local read with no API.

**Save** (`dispatch` → `case "save-x"`): reads the DOM fields and writes `X_NICHE_KEY`, `X_VOICE_KEY`, `X_SOUL_KEY`, normalized `X_DAILY_GOALS_KEY`, defaults, tier, and handle. SOUL.md is capped at 6,000 characters; goals are bounded by `daily-goals.ts`. The RapidAPI key is only overwritten when a new value is typed. Products persist separately through `saveProducts()`.

**Learn my voice** and **Best bets → Learn from my X replies** both send `LEARN_REPLY_VOICE` to the service worker.

1. Check the saved handle, consent, key and learning settings. Resolve the handle to an account ID with the provider.
2. Read up to 16 pages of public replies within the RapidAPI budget. Match both author ID and handle, deduplicate and keep up to 200 eligible replies from the last 60 days. Short replies count. Exclude reposts, self replies, links and standalone mentions.
3. With at least eight samples, save aggregate counts and median word length in `X_REPLY_VOICE_KEY`. Check the active account and settings again before saving. After the first successful import, opening the X dock can trigger a weekly refresh.
4. For Community Spark drafts without custom instructions, send a short summary to Claude. Default to a statement even when scoring suggested a question. An explicit Ask or rewrite can request a question. Keep this summary separate from LinkedIn and shared notes.

**How this feeds other flows:** `xNiche` decides what is relevant; `xVoice` controls style; `xSoulMd` supplies the user-authored point of view for explicit reply/post generation; products/defaults steer applicable drafts. SOUL.md is not used as evidence and is not sent for DM drafts. `xDailyGoals` powers the cross-workspace daily scorecard. `xMyHandle` + `xMyFollowers` size the reach sweet spot and power account-scoped data.

## What is honest about it / limits

### Continuity between posts and comments

X reply drafts and LinkedIn comment drafts now receive a separate **AUTHOR CONTINUITY** block from `xMyPosts`, scoped to the saved `xMyHandle`. This uses the original-post cache already collected by the X copilot; drafting does not trigger a new history fetch. The broker supplies the history itself and rejects webpage-supplied biography. A handle mismatch produces no history.

The context includes up to ten complete posts within 6,000 text characters, prioritizing the two newest posts and topic overlap, then displaying them newest first with publication dates where available. Cache capture time is labeled separately. Older cached history remains useful evidence of past experience, but is never presented as a complete or necessarily current record. Voice samples remain style-only. Original posts supply dated self-reports and stated positions; explicit current user corrections can supersede them. Merely mentioning a tool does not establish hands-on use, and testing does not imply production experience.

Both system prompts check experience and stance against this history, SOUL.md, and explicit user details. A deterministic guard additionally catches common unsupported claims of inexperience, such as “I haven't tried it.” Unrelated product details cannot disable that guard. It requires an explicit matching assertion in current user evidence; older posts do not establish present inexperience. X gets one targeted repair; LinkedIn uses its existing single repair pass. Repeated failure returns a readable error instead of the generated text. History/account updates cancel in-flight work using superseded context.

This is bounded continuity, not a complete long-term memory or a semantic proof checker. Nuanced stance contradictions still rely on the model's interpretation. Posts not yet captured are unavailable, and an empty cache means unknown experience. The zero-cost regression suite tests account isolation, chronology, context limits, original posts reaching both real drafting paths, and the GPT-6 testing/inexperience failure with mocked provider responses; it does not establish live model quality.

- **Followers/replies are a third-party PROXY:** all X data comes from twitter241 on RapidAPI, *not* X's official API — the UI states this plainly ("Programmatic X data access is outside X's API terms, so opt in knowingly. Stays off until you add a key."). `following` is left `undefined` (not 0) when absent so reciprocity logic stays neutral rather than treating the user as a broadcaster.
- **Copy-only keystone:** the X-tab footer states that Goobi never clicks Reply, fills X's composer, likes, submits, or posts. The user pastes drafts manually.
- **Pace honesty guard:** the safety panel surfaces the same adaptive 8/12 pressure lines, lane/recency weighting, and reset baseline the on-page controls use. Its Reset button writes only `X_PACE_RESET_KEY`; reply history, daily progress, duplicate checks, and X limits remain unchanged.
- **What it cannot know:** replies typed natively in X remain invisible until provider verification or explicit confirmation. Follower count is best-effort and can be stale/zero until a successful resolve.

## Key files
- `src/popup/popup-x.ts` — all render + dispatch logic for the X settings (save-x, learn-voice, product rows, safety/showcase cards).
- `src/popup/popup.html` — popup shell, theme tokens, vtab/switch/card CSS, mounts `popup.js`.
- `src/lib/config.ts` — `CONFIG` storage-key constants (`X_NICHE_KEY`, `X_VOICE_KEY`, `X_MY_HANDLE_KEY`, `X_MY_FOLLOWERS_KEY`, `TWTTR_KEY_KEY`, `TWTTR_HOST`, etc.).
- `src/background/reply-voice-sync.ts` handles provider requests and account checks.
- `src/lib/reply-voice.ts` filters replies, computes measurements and prepares style guidance.
- `src/lib/reply-hygiene.ts` — `reputationStatus` / `RepLevel` driving the Account-safety card (read, not edited here).
- `src/lib/prompts.ts` — `REPLY_ANGLES` populating the default-angle dropdown.

## Before you change it
- **`twttr.ts` is the unit-tested core** (header says "Zero imports on purpose, so it can be unit-tested in isolation — see `scripts/test-twttr.mjs`"). It must stay import-free and tolerant of BOTH provider shapes (new GraphQL `core.*`/`details.*`/`counts.*` and legacy `legacy.*`). `popup.ts` itself is DOM/Chrome-API glue and is not unit-tested.
- **RapidAPI-key field is intentionally never pre-filled** for safety; `save-x` only writes the key when a new value is typed. Don't "fix" the blank field — that's the design. `learn-voice` separately persists a just-typed key before its calls so it works without a prior Save.
- **Handle-change resets `X_MY_FOLLOWERS_KEY` to 0** on save (stale-base guard). Changing that interacts with the dock's reach sweet-spot.
- **Host is fixed** (`CONFIG.TWTTR_HOST = twitter241.p.rapidapi.com`) because the parsers are written for that response shape — swapping providers means rewriting `twttr.ts`.
