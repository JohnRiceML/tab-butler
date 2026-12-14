import { sanitizeDraftFeatures, type DraftFeatures } from "./edit-learning";
import type { ReplyStyleId } from "./prompts";
import { isSupportedXUrl } from "./x-policy";

/** The exact X post a reply goes to; one URL contract for the SW and content script. */
export interface ReplyPostTarget {
  postId: string;
  author: string;
}

export function statusIdFromPath(pathname: string): string | null {
  const parts = pathname.split("/").filter(Boolean);
  const status = parts.indexOf("status");
  const id = status >= 0 ? parts[status + 1] : "";
  return /^\d+$/.test(id || "") ? id : null;
}

export function replyPostUrl(target: ReplyPostTarget): string {
  const id = /^\d+$/.test(target.postId) ? target.postId : "";
  const author = target.author.trim().replace(/^@+/, "");
  if (!id) return "https://x.com/home";
  return /^[A-Za-z0-9_]{1,15}$/.test(author)
    ? `https://x.com/${encodeURIComponent(author)}/status/${id}`
    : `https://x.com/i/status/${id}`;
}

/** A short-lived reference for a person typing into X, never composer input. */
export interface ReplyTypingHandoff {
  text: string;
  target: ReplyPostTarget;
  ownerHandle: string;
  before?: DraftFeatures;
  angle?: string;
  style?: ReplyStyleId;
  opportunity?: Record<string, unknown>;
}

export const REPLY_TYPING_TTL_MS = 30 * 60 * 1_000;
export const REPLY_TYPING_SESSION_PREFIX = "goobi.replyTyping.";
const TEXT_MAX = 25_000;
const OPPORTUNITY_MAX = 32_000;
const ANGLES = new Set(["connect", "value", "ask", "joke", "support", "promote"]);

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function replyTypingOwner(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 32) return null;
  const handle = value.trim().replace(/^@+/, "").toLowerCase();
  return handle === "" || /^[a-z0-9_]{1,15}$/.test(handle) ? handle : null;
}

function target(value: unknown): ReplyPostTarget | null {
  if (!record(value) || typeof value.postId !== "string" || !/^\d{1,30}$/.test(value.postId)) return null;
  const author = replyTypingOwner(value.author);
  return author === null ? null : { postId: value.postId, author };
}

/** Reject malformed/big payloads while preserving the exact draft to type. */
export function sanitizeReplyTypingHandoff(value: unknown, expectedTarget?: ReplyPostTarget): ReplyTypingHandoff | null {
  if (!record(value) || typeof value.text !== "string" || !value.text.trim()
    || value.text.length > TEXT_MAX || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value.text)) return null;
  const destination = target(value.target);
  const expected = expectedTarget === undefined ? undefined : target(expectedTarget);
  const ownerHandle = replyTypingOwner(value.ownerHandle);
  if (!destination || ownerHandle === null || (expectedTarget !== undefined && !expected)
    || (expected && (destination.postId !== expected.postId || destination.author !== expected.author))) return null;
  if (value.angle !== undefined && (typeof value.angle !== "string" || !ANGLES.has(value.angle))) return null;
  if (value.style !== undefined && value.style !== "community-spark") return null;
  let opportunity: Record<string, unknown> | undefined;
  if (value.opportunity !== undefined) {
    if (!record(value.opportunity)) return null;
    try {
      const json = JSON.stringify(value.opportunity);
      if (json.length > OPPORTUNITY_MAX) return null;
      opportunity = JSON.parse(json) as Record<string, unknown>;
    } catch { return null; }
    if ((opportunity.id !== undefined && opportunity.id !== destination.postId)
      || (opportunity.author !== undefined && replyTypingOwner(opportunity.author) !== destination.author)) return null;
  }
  return {
    text: value.text, target: destination, ownerHandle,
    ...(value.before === undefined ? {} : { before: sanitizeDraftFeatures(value.before) }),
    ...(value.angle === undefined ? {} : { angle: value.angle as string }),
    ...(value.style === undefined ? {} : { style: value.style as ReplyStyleId }),
    ...(opportunity === undefined ? {} : { opportunity }),
  };
}

export function replyTypingSessionKey(tabId: number): string {
  return `${REPLY_TYPING_SESSION_PREFIX}${tabId}`;
}

export interface StoredReplyTypingSession {
  tabId: number;
  savedAt: number;
  session: ReplyTypingHandoff;
}

/** A session can only be read back by its tab on its exact HTTPS X status route. */
export function readReplyTypingSession(value: unknown, tabId: number, url: unknown, now = Date.now()): ReplyTypingHandoff | undefined {
  if (!record(value) || value.tabId !== tabId || typeof value.savedAt !== "number"
    || !Number.isFinite(value.savedAt) || now < value.savedAt || now - value.savedAt >= REPLY_TYPING_TTL_MS
    || !isSupportedXUrl(url)) return undefined;
  const session = sanitizeReplyTypingHandoff(value.session);
  if (!session || statusIdFromPath(new URL(url as string).pathname) !== session.target.postId) return undefined;
  return session;
}
