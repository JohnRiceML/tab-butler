export const CONFIG = {
  /** Archive unpinned tabs after this many minutes idle. 12h is Arc's default. */
  IDLE_THRESHOLD_MIN: 12 * 60,
  /** Don't auto-archive at all until there are at least this many open tabs. */
  MIN_TABS_BEFORE_ARCHIVE: 8,

  SCAN_ALARM: "tab-butler-scan",
  /** chrome.alarms minimum is 0.5 min; we scan every few minutes. */
  SCAN_PERIOD_MIN: 5,

  /** Draft-and-remind: the badge-refresh alarm for due post-idea reminders. Badge-only
   *  surface — no chrome.notifications (a NEW permission would force every user through
   *  remove+re-add), no auto-open, no auto-post. */
  IDEA_REMIND_ALARM: "goobi-idea-remind",
  IDEA_REMIND_PERIOD_MIN: 1,

  // storage.local keys
  SMART_ENABLED_KEY: "smartEnabled", // privacy opt-in — Claude calls are gated on this
  ARCHIVE_KEY: "archive", // ArchivedTab[]
  UNDO_KEY: "lastArchiveBatch", // ArchivedTab[] from the most recent archive pass
  AUTO_DEDUPE_KEY: "autoDedupe", // background duplicate-tab merge (default on)
  ANTHROPIC_KEY_KEY: "anthropicKey", // BYO key — shipping Claude features call Anthropic directly
  TYPESAFE_KEY_KEY: "typesafeKey", // optional Jev reviewer; never exposed to content scripts
  ANALYSIS_PROVIDER_KEY: "analysisProvider", // "claude" (default) or "jev"; comment writing stays Claude
  JEV_ANALYSIS_CONSENT_KEY: "jevAnalysisConsent", // separate v1 opt-in for ambient feed analysis
  JEV_REVIEW_MODE_KEY: "jevReviewMode", // "off" (default) or "shadow"; never gates drafts
  JEV_REVIEW_CONSENT_KEY: "jevReviewConsent", // separate v1 disclosure for TypeSafe
  JEV_REVIEW_LOG_KEY: "jevReviewLog", // bounded metadata only; no post/draft/profile text
  X_COPILOT_KEY: "xCopilotEnabled", // X reply copilot on/off (on only after versioned consent)
  X_ONBOARDING_KEY: "xOnboarding", // versioned setup progress only; credentials use their existing keys
  X_DOCK_SIZE_KEY: "xDockSize", // independent local overlay size preferences
  X_DRAFT_SIZE_KEY: "xDraftSize",
  X_DOCK_POSITION_KEY: "xDockPosition",
  X_DRAFT_POSITION_KEY: "xDraftPosition",
  X_DATA_CONSENT_KEY: "xDataConsentV1", // explicit disclosure acceptance before X content can be sent to Claude
  X_PAUSED_KEY: "xPaused", // temporary pause — halts scanning/surfacing/API + the on-page actions until resumed
  X_NICHE_KEY: "xNiche", // what posts are worth replying to
  X_VOICE_KEY: "xVoice", // reply voice / examples
  X_SOUL_KEY: "xSoulMd", // user-authored beliefs, themes, earned experience, and creative boundaries
  X_DAILY_GOALS_KEY: "xDailyGoals", // {replies,posts,dms}; zero disables a goal
  X_PRODUCT_KEY: "xProduct", // legacy single-product string (fallback)
  X_PRODUCTS_KEY: "xProducts", // ProductItem[] — the user's products, for relevance-tagged promotion
  X_DEFAULT_ANGLE_KEY: "xDefaultAngle", // preferred default reply angle ("" = auto, else a REPLY_ANGLES id)
  X_DEFAULT_PRODUCT_KEY: "xDefaultProduct", // preferred product to promote ("" = auto best-fit, else product name)
  X_COMMUNITY_SPARK_KEY: "xCommunitySparkEnabled", // persisted Community Spark delivery preference (default ON when absent)
  TWTTR_KEY_KEY: "twttrKey", // BYO RapidAPI key for the Twttr X-data API (read-only enrichment)
  TWTTR_HOST: "twitter241.p.rapidapi.com", // fixed provider host — the parsers are written for this shape. Not a secret, not user-set.
  X_MY_HANDLE_KEY: "xMyHandle", // the user's own X handle — powers voice-learning + the reach sweet-spot
  X_MY_FOLLOWERS_KEY: "xMyFollowers", // the user's own follower count, for the reach sweet-spot ratio
  X_REPLY_LOG_KEY: "xReplyLog", // cross-session reply-reputation log (rate + repeat-author + duplicate-reply guards)
  X_PACE_RESET_KEY: "xPaceResetAt", // user-set baseline for Goobi's local adaptive pace pressure; never deletes reply history or resets X
  X_IDEAS_KEY: "xIdeas", // persisted post-ideas drafts queue (working + shipped), survives reloads
  X_MY_POSTS_KEY: "xMyPosts", // cached: the user's own recent original posts (for idea de-dupe, voice, and dated comment continuity), ~24h refresh
  X_GOOBI_SEEN_KEY: "goobiLastSeen", // last time you actively used Goobi (powers the neglect / welcome-back beat)
  X_GOOBI_FED_KEY: "goobiFed", // playground: which replies Goobi has eaten (ids) + lifetime total, so fed treats don't reappear
  X_LEARN_STATS_KEY: "xLearnStats", // engagement learning loop: own-post trend snaps + cached rest_id + daily-scan gates (per-account aggregates are derived live from the reply log)
  X_SUPPORTERS_KEY: "xSupporters", // reciprocity engine: who engages with ME (reply/mention events harvested from the notifications page DOM), device-local
  X_THREADS_DONE_KEY: "xThreadsDone", // reply postIds the user has explicitly marked DONE in "tend your threads" (device-local; pruned to the live harvest)
  X_TARGETS_KEY: "xTargets", // "Target accounts" mode: large in-reach niche accounts to comment on early, device-local
  X_DM_WORKSPACE_KEY: "goobi_x_dm_workspace_v1", // prefix for per-account, device-local DM planning + user-marked conversation history
  X_AUTHOR_REACH_KEY: "xAuthorReach", // persisted author-reach cache (PUBLIC data: followers/following/bio per handle) — compounds target-selection coverage across sessions
  X_HEAVY_HITTERS_KEY: "xHeavyHitters", // persisted 30-day Fresh Reach radar: niche distribution + max-10 measured massive-account keep-list and check history
  X_FRESH_REACH_WATCHLIST_KEY: "xFreshReachWatchlist", // owner-scoped private pins for massive accounts the user wants checked directly
  X_OPPORTUNITY_METRICS_KEY: "xOpportunityMetrics", // compact public-post metric snapshots — two observations power a short-lived momentum lift
  X_RELATIONSHIP_MEMORY_KEY: "xRelationshipMemory", // exact completed reply exchanges, account-scoped and text-free; powers the ongoing-connection context chip
  X_PROFILE_KEY: "xProfile", // own-profile harvest (pinned post id + bio length) — the profile coach's $0 input
  X_PREMIUM_KEY: "xPremium", // the user's X Premium tier ("", "premium", "premium+") — an honest covariate, NEVER a score input
  X_LEARN_LOOP_KEY: "xLearnLoop", // close-the-loop flag: when on, MEASURED per-account/per-angle outcomes influence ranking + the drafter's default angle (default OFF until a real-data backtest validates the signal out of sample). Reversible kill switch.
  X_GROWTH_LOOP_KEY: "xGrowthLoop", // account-scoped 14-day strategy experiments + daily follower/post snapshots
  X_POSTING_MODEL_KEY: "xPostingModelV1", // aggregate-only, owner-scoped model built locally from an imported X account-content CSV
  X_DEBUG_KEY: "xDebug", // dev-only: exposes window.__goobiExport() to dump the learning data (reply log + trend snaps) for backtesting. No effect on the product.

  // LinkedIn feed copilot. It reuses focus/SOUL and cross-platform voice as fallback,
  // adds an optional LinkedIn-specific style layer, and keeps consent/runtime/activity
  // separate so LinkedIn comments can never contaminate X learning.
  LI_COPILOT_KEY: "liCopilotEnabled",
  LI_DATA_CONSENT_KEY: "liDataConsentV5",
  LI_VOICE_KEY: "liVoiceV1", // user-authored LinkedIn tone notes or approved examples, style evidence only
  LI_STRATEGY_KEY: "liStrategyV1", // explicit people/post/contribution thesis; never inferred from private profiles
  LI_PAUSED_KEY: "liPaused",
  LI_COMMENT_LOG_KEY: "liCommentLogV1",
} as const;

/**
 * Apps that lose unsaved state on reload — never auto-archive/discard these.
 * This list is the single most important trust guardrail; grow it deliberately.
 */
export const WEBAPP_ALLOWLIST = [
  "figma.com",
  "notion.so",
  "notion.site",
  "slack.com",
  "docs.google.com",
  "sheets.google.com",
  "slides.google.com",
  "mail.google.com",
  "calendar.google.com",
  "linear.app",
  "overleaf.com",
  "canva.com",
];

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** True for anything we must never auto-archive on hostname grounds. */
export function isAllowlistedHost(url: string): boolean {
  const host = hostnameOf(url);
  return WEBAPP_ALLOWLIST.some((d) => host === d || host.endsWith("." + d));
}

/** localhost / loopback / private dev hosts. */
export function isLocalhost(url: string): boolean {
  const host = hostnameOf(url);
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local")
  );
}
