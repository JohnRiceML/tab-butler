/** Shapes shared between the extension's service worker, content scripts and popup. */
import type { ReplyTypingHandoff } from "./reply-typing-handoff";

export type SocialPlatform = "x" | "linkedin";

/** Messages between the popup and the service worker. */
export type Message =
  | { type: "OPEN_SIDE_PANEL" }
  | { type: "SCORE_POSTS"; platform?: "x"; posts: { i: number; author: string; text: string; meta?: string; context?: string }[] }
  | { type: "DRAFT_REPLY"; platform?: "x"; ownerHandle?: string; author: string; text: string; context?: string; angle?: string; product?: string; steer?: string; style?: string; reason?: string; category?: string; anchor?: string; replyBrief?: string; authorLine?: string; threadLine?: string; opportunityLine?: string }
  | { type: "LI_BROKER_STATUS" }
  | { type: "LI_SCORE_POSTS"; posts: { i: number; author: string; text: string; meta?: string; context?: string; authorHeadline?: string; authorKind?: string; connectionDegree?: string }[] }
  | { type: "LI_DRAFT_COMMENT"; author: string; text: string; context?: string; steer?: string; currentDraft?: string; personalDetail?: string; reason?: string; category?: string; anchor?: string; replyMove?: string; replyBrief?: string; opportunityLine?: string; authorHeadline?: string; authorKind?: string; connectionDegree?: string; personReason?: string; commentLane?: string }
  | { type: "LI_DISMISS_COMMENT_REVIEW"; postId: string }
  | { type: "LI_MARK_POSTED"; postId: string; author: string; authorKey?: string; permalink?: string }
  | { type: "LI_UNDO_POSTED"; postId: string; postedAt: number; author?: string; permalink?: string }
  | { type: "START_REPLY_TYPING"; postId: string; author: string; session: ReplyTypingHandoff }
  | { type: "GET_REPLY_TYPING_SESSION" }
  | { type: "CLEAR_REPLY_TYPING_SESSION" }
  | { type: "GET_FAVICONS"; hosts: string[] }
  | { type: "TWTTR_GET"; path: string; query?: Record<string, string>; intent?: boolean }
  | { type: "LEARN_REPLY_VOICE"; username: string }
  | { type: "CHECK_TWTTR"; username: string; candidate?: string }
  | { type: "GET_TWTTR_METER" }
  | { type: "POST_IDEAS"; posts: { author: string; text: string; likes?: number; reposts?: number; followers?: number; shape?: string }[]; ownPosts?: { text: string; likes?: number; reposts?: number }[]; followers?: number; shapeLine?: string }
  | { type: "POST_IDEA_REWRITE"; text: string; steer: string; source?: string; pattern?: string };

/** One of the user's products, for relevance-tagged promotion on X. */
export interface ProductItem { name: string; url?: string; blurb?: string; }
