/** Local triage for inbound X conversations. These are product choices, not X weights.
 * Completion needs an exact status ID or an explicit mark. Handle/time matches stay visible. */

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
export const TEND_WINDOW_MS = 3 * DAY_MS;       // older than this is cold — don't surface it
export const TEND_HALF_LIFE_MS = 6 * HOUR_MS;   // freshness weight halves every ~6h (a thread's live window)
export const TEND_RESPOND_WINDOW_MS = 48 * HOUR_MS; // a sent reply within this of their engagement counts as "tended"
export const PER_HANDLE_CAP = 2;                // one person can't flood the queue
const clamp = (x: number, lo: number, hi: number): number => Math.min(Math.max(x, lo), hi);

export type TendKind = "reply" | "mention" | "repost" | "like";
const KIND_W: Record<TendKind, number> = { reply: 1, mention: 0.85, repost: 0, like: 0 };

export interface InboundLite { replyScope?: "original" | "thread" | "unknown"; at: number; handle: string; kind: TendKind; postId?: string; followers?: number; name?: string; avatar?: string; text?: string; }
export interface SentLite { author?: string; at: number; }
export type Freshness = "live" | "today" | "stale";
export interface ThreadHistory { weight?: number; replyDays?: number; paused?: boolean }
export interface TendRow extends InboundLite { reaction: boolean; replyDays: number; priority: number; fresh: Freshness; ageLabel: string; tended: boolean; }

/** "23m ago" / "5h ago" / "2d ago" — the same terse style as the rest of the dock. */
export function ageLabel(ageMs: number): string {
  const m = Math.max(0, Math.round(ageMs / 60_000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
function freshnessOf(ageMs: number): Freshness {
  if (ageMs < 2 * HOUR_MS) return "live";
  if (ageMs < DAY_MS) return "today";
  return "stale";
}

/** The best reason to answer is a recent, direct conversation. Return visits earn
 * a bounded lift. Availability of audience data must never change this ordering. */
export function tendPriority(r: InboundLite, now: number, replyDays = 0): number {
  const age = Math.max(0, now - r.at);
  const fresh = Math.pow(0.5, age / TEND_HALF_LIFE_MS);
  const returning = r.kind === "reply" ? clamp(replyDays - 1, 0, 3) * 0.10 : 0;
  return fresh * (1 + returning) * (KIND_W[r.kind] ?? 0);
}

const canonical = (s: string) => s.trim().replace(/^@+/, "").toLowerCase();

/** Did you already engage this person back? Lossy: any Goobi-sent reply to that handle in the
 *  window AFTER they engaged you. Soft signal — the row is de-emphasized, never hidden as "done". */
function isTended(handle: string, at: number, sentByHandle: Map<string, number[]>): boolean {
  const times = sentByHandle.get(canonical(handle));
  if (!times) return false;
  return times.some((t) => t > at && t - at <= TEND_RESPOND_WINDOW_MS);
}

/** Give the first three open places to distinct people whenever possible, keeping
 * repeat threads accessible. Counts describe the full window before display limits. */
export function rankThreads(inbound: InboundLite[], sent: SentLite[], now: number, max = 8, done?: Set<string>,
  history: Record<string, ThreadHistory> = {}, surfaceRisk?: (text: string) => string | undefined) {
  const sentByHandle = new Map<string, number[]>();
  for (const s of sent) {
    if (!s.author || s.at > now) continue;
    const h = canonical(s.author);
    (sentByHandle.get(h) ?? sentByHandle.set(h, []).get(h)!).push(s.at);
  }

  const waiting = new Set<string>();
  const rows: TendRow[] = [];
  let untended = 0;
  for (const e of inbound) {
    if ((e.kind !== "reply" && e.kind !== "mention") || !e.handle || (e.postId && done?.has(e.postId))) continue;
    const age = now - e.at;
    if (!Number.isFinite(age) || age < 0 || age > TEND_WINDOW_MS) continue;
    const handle = canonical(e.handle);
    const tended = isTended(handle, e.at, sentByHandle);
    const reaction = !!e.text && surfaceRisk?.(e.text) === "generic";
    if (!tended && !reaction) { waiting.add(handle); untended++; }
    const replyDays = history[handle]?.replyDays ?? 0;
    const credit = history[handle]?.paused ? 0 : Math.min(replyDays, history[handle]?.weight ?? replyDays);
    rows.push({ ...e, reaction, replyDays, priority: tendPriority(e, now, credit), fresh: freshnessOf(age), ageLabel: ageLabel(age), tended });
  }
  rows.sort((a, b) => Number(a.tended) - Number(b.tended) || Number(a.reaction) - Number(b.reaction) || b.priority - a.priority || b.at - a.at);
  const counts = new Map<string, number>();
  const first: TendRow[] = [], rest: TendRow[] = [];
  for (const r of rows) {
    const h = canonical(r.handle);
    const n = counts.get(h) ?? 0;
    if (n >= PER_HANDLE_CAP) continue;
    counts.set(h, n + 1);
    if (!r.tended && !r.reaction && n === 0 && first.length < 3) first.push(r);
    else rest.push(r);
  }
  return { rows: [...first, ...rest].slice(0, max), total: rows.length, untended, people: waiting.size, firstCount: Math.min(max, first.length) };
}
