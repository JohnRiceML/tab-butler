/** Local, content-free style estimates from the signed-in user's public replies. */
import { draftFeatures } from "./edit-learning";
import type { TwttrTweet } from "./twttr";

const WINDOW_MS = 60 * 86_400_000;
const MAX_SAMPLES = 200;
export const MIN_REPLY_VOICE = 8;

export interface ReplyVoice {
  version: 1;
  owner: string;
  at: number;
  samples: number;
  questions: number;
  medianWords: number;
  short: number; // at most ten words
  lowerStarts: number;
  upperStarts: number;
  bareEnds: number; // statement endings only
  periods: number;
}

function handle(value: unknown): string {
  if (typeof value !== "string") return "";
  const normalized = value.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z0-9_]{1,15}$/.test(normalized) ? normalized : "";
}

function id(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,25}$/.test(value);
}

// A missing question mark is common on X. Limit guesses to strong openings,
// leaving statements like “how I got there” and “what a week” alone.
function question(text: string): boolean {
  return /[?？]/u.test(text) ||
    /^(?:what|when|where|which|who|why|how)(?:['’](?:s|d|re)|\s+(?:do|does|did|is|are|was|were|can|could|would|should|will|has|have|many|much|long|often))\b/i.test(text) ||
    /^(?:do|does|did|is|are|was|were|can|could|would|should|will|has|have)\s+(?:you|your|they|anyone|anybody|this|that|there|it|we|he|she|i)\b/i.test(text);
}

export function learnReplyVoice(
  tweets: readonly TwttrTweet[], owner: string, ownerId: string, now = Date.now(),
): ReplyVoice | undefined {
  const account = handle(owner);
  if (!account || !id(ownerId) || !Number.isSafeInteger(now) || !Array.isArray(tweets)) return;
  const byId = new Map<string, { at: number; words: number; casing: number; stop: number; ask: boolean }>();
  for (const t of tweets) {
    if (!t || t.authorId !== ownerId || handle(t.author) !== account || !id(t.id) ||
      t.isReply !== true || t.isRepost || t.replyToUserId === ownerId || handle(t.replyToHandle) === account ||
      t.replyToId === t.id || t.conversationId === t.id || typeof t.text !== "string" || t.text.length > 2000) continue;
    // The parser also flags posts merely starting with @ as possible replies.
    if (!id(t.replyToId) && !id(t.replyToUserId) && !handle(t.replyToHandle) && !id(t.conversationId)) continue;
    const at = t.postedAt;
    if (at == null || !Number.isSafeInteger(at) || at > now || now - at > WINDOW_MS || byId.has(t.id)) continue;
    const text = t.text.trim().replace(/^(?:@[a-z0-9_]{1,15}(?:\s+|$))+/i, "");
    if (!text || /^(?:RT|QT)\s+@|https?:\/\/|www\./i.test(text)) continue;
    const f = draftFeatures(text);
    if (!f) continue;
    byId.set(t.id, { at, words:f.words, casing:/^I\b/.test(text) ? 1 : f.casing, stop:f.stop, ask:question(text) });
  }
  const rows = [...byId.values()].sort((a,b) => b.at-a.at).slice(0, MAX_SAMPLES);
  const samples = rows.length;
  if (!samples) return;
  const lengths = rows.map(r => r.words).sort((a,b) => a-b);
  const mid = Math.floor(samples/2);
  return {
    version:1, owner:account, at:now, samples,
    questions: rows.filter(r => r.ask).length,
    medianWords: Math.round((lengths[mid]+lengths[Math.floor((samples-1)/2)])/2),
    short: rows.filter(r => r.words <= 10).length,
    lowerStarts: rows.filter(r => r.casing < 0).length,
    upperStarts: rows.filter(r => r.casing > 0).length,
    bareEnds: rows.filter(r => !r.ask && r.stop < 0).length,
    periods: rows.filter(r => !r.ask && r.stop > 0).length,
  };
}

/** Reject malformed counters, stale data and fields containing reply text. */
export function readReplyVoice(profile: unknown, owner: string, now = Date.now()): ReplyVoice | undefined {
  const account = handle(owner);
  if (!account || !Number.isSafeInteger(now) || !profile || typeof profile !== "object" || Array.isArray(profile)) return;
  const p = profile as ReplyVoice;
  if (Object.keys(p).length !== 11 || p.version !== 1 || p.owner !== account ||
    !Number.isSafeInteger(p.at) || p.at > now || now-p.at > WINDOW_MS ||
    !Number.isInteger(p.samples) || p.samples < 1 || p.samples > MAX_SAMPLES ||
    !Number.isInteger(p.medianWords) || p.medianWords < 1 || p.medianWords > 100) return;
  const counts = [p.questions,p.short,p.lowerStarts,p.upperStarts,p.bareEnds,p.periods];
  if (counts.some(n => !Number.isInteger(n) || n < 0 || n > p.samples) ||
    p.lowerStarts+p.upperStarts > p.samples || p.bareEnds+p.periods > p.samples-p.questions) return;
  return p;
}

/** Only fixed wording and bounded numbers can reach the drafter. */
export function replyVoiceHint(profile: unknown, owner: string, now = Date.now()): string {
  const p = readReplyVoice(profile,owner,now);
  if (!p || p.samples < MIN_REPLY_VOICE) return "";
  const hints = [p.medianWords <= 10
    ? `Recent authored replies have a median of ${p.medianWords} ${p.medianWords === 1 ? "word" : "words"}. A few words or a fragment can be enough. Avoid padding.`
    : "Keep one natural thought and stop when it lands."];
  if (p.medianWords <= 5) {
    const target = Math.max(2,p.medianWords);
    hints.push(`Aim for ${target} words. Keep the specific noun or action. An answer can be shorter.`);
  }
  const common = (n:number, total:number) => n >= 4 && n*3 >= total*2;
  if (common(p.lowerStarts,p.samples)) hints.push("Start lowercase when natural.");
  else if (common(p.upperStarts,p.samples)) hints.push("Use sentence case.");
  else if (Math.min(p.lowerStarts,p.upperStarts) >= Math.ceil(p.samples/5)) {
    hints.push("Casing is mixed. A lowercase fragment or a capitalized sentence can both sound natural.");
  }
  const statements = p.samples-p.questions;
  if (common(p.bareEnds,statements)) hints.push("Skip the final period on statements.");
  if (common(p.periods,statements)) hints.push("End statements with a period.");
  if (p.questions*4 <= p.samples) hints.push("Questions are uncommon in this voice. Prefer a direct answer or reaction.");
  return hints.join(" ");
}
