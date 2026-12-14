/**
 * X reply style from actual changes between a generated draft and a confirmed
 * reply. No text, hashes, post topics or personal facts in these features.
 * Never infer edits from old snippets, normalized duplicates or engagement.
 */
export const MIN_STYLE_EDITS = 4;
const MAX_EDITS = 30;
const WINDOW_MS = 60 * 86_400_000;

type Direction = -1 | 0 | 1;
export interface DraftFeatures {
  words: number;
  casing: Direction; // -1 lower, 1 upper, 0 ambiguous or uncased
  stop: Direction; // -1 bare, 1 period, 0 question or other punctuation
  lead: boolean;
}

export interface ReplyEdit {
  length: Direction;
  casing: Direction;
  stop: Direction;
  droppedLead: boolean;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function direction(value: unknown): value is Direction {
  return value === -1 || value === 0 || value === 1;
}

/** Reconstruct a strict numeric/boolean shape at the tab handoff boundary. */
export function sanitizeDraftFeatures(value: unknown): DraftFeatures | undefined {
  if (!record(value) || Object.keys(value).length !== 4 || typeof value.words !== "number"
    || !Number.isInteger(value.words) || value.words < 1 || value.words > 100
    || !direction(value.casing) || !direction(value.stop) || typeof value.lead !== "boolean") return;
  return { words: value.words, casing: value.casing, stop: value.stop, lead: value.lead };
}

export function draftFeatures(text: string): DraftFeatures | undefined {
  if (typeof text !== "string" || text.length > 2_000) return;
  const t = text.trim().replace(/^(?:@[a-z0-9_]{1,15}\s+)+/i, "");
  const words = t.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length;
  if (!words || words > 100 || /https?:\/\//i.test(t)) return;
  return {
    words,
    casing: /^\p{Ll}/u.test(t) ? -1 : /^\p{Lu}\p{Ll}/u.test(t) ? 1 : 0,
    stop: /[\p{L}\p{N}]\.$/u.test(t) ? 1 : /[\p{L}\p{N}]$/u.test(t) ? -1 : 0,
    lead: /^(?:fair|yeah|totally|agreed|good point|exactly|great point),\s+/i.test(t),
  };
}

function changed(edit: ReplyEdit): boolean {
  return !!(edit.length || edit.casing || edit.stop || edit.droppedLead);
}

export function replyEdit(before: DraftFeatures | undefined, finalText: string): ReplyEdit | undefined {
  const draft = sanitizeDraftFeatures(before);
  const final = draftFeatures(finalText);
  if (!draft || !final) return;
  // One word of drift is common when typing. A directional length vote needs a real rewrite.
  const difference = final.words - draft.words;
  const edit: ReplyEdit = {
    length: Math.abs(difference) < Math.max(2, draft.words / 4) ? 0 : difference < 0 ? -1 : 1,
    casing: draft.casing && draft.casing !== final.casing ? final.casing : 0,
    stop: draft.stop && draft.stop !== final.stop ? final.stop : 0,
    droppedLead: draft.lead && !final.lead,
  };
  return changed(edit) ? edit : undefined;
}

function validEdit(value: unknown): value is ReplyEdit {
  return record(value) && Object.keys(value).length === 4 && direction(value.length)
    && direction(value.casing) && direction(value.stop) && typeof value.droppedLead === "boolean";
}

function handle(value: unknown): string {
  if (typeof value !== "string") return "";
  const normalized = value.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z0-9_]{1,15}$/.test(normalized) ? normalized : "";
}

/** Never interpolate a ledger string into the prompt. The only output text is fixed copy. */
export function editLearning(log: unknown, owner: unknown, now = Date.now()) {
  const empty = { samples: 0, hints: [] as string[], guidance: "" };
  const account = handle(owner);
  if (!account || !Number.isFinite(now) || !record(log) || account !== handle(log.ownerHandle)
    || !Array.isArray(log.sent)) return empty;
  const byPost = new Map<string, { at: number; edit: ReplyEdit }>();
  for (const row of log.sent.slice(-500)) {
    if (!record(row) || typeof row.postId !== "string" || !/^\d{1,30}$/.test(row.postId)
      || typeof row.at !== "number" || !Number.isSafeInteger(row.at) || row.at > now || row.at < now - WINDOW_MS
      || typeof row.confirmedAt !== "number" || !Number.isSafeInteger(row.confirmedAt)
      || row.confirmedAt < row.at || row.confirmedAt > now
      || (row.confirmation !== "manual" && row.confirmation !== "rapidapi")
      || !validEdit(row.edit) || !changed(row.edit)) continue;
    if ((byPost.get(row.postId)?.at ?? -1) < row.at) byPost.set(row.postId, { at: row.at, edit: row.edit });
  }
  const edits = [...byPost.values()].sort((a, b) => b.at - a.at).slice(0, MAX_EDITS).map(row => row.edit);
  const hints: string[] = [];
  const threshold = Math.max(MIN_STYLE_EDITS, Math.ceil(edits.length * 2 / 3));
  const common = (test: (edit: ReplyEdit) => boolean) => edits.filter(test).length >= threshold;
  if (common(edit => edit.length < 0)) hints.push("Choose the shortest phrasing that keeps the point");
  if (common(edit => edit.length > 0)) hints.push("Allow a little more detail when it helps the answer");
  if (common(edit => edit.casing < 0)) hints.push("Start lowercase when natural");
  if (common(edit => edit.casing > 0)) hints.push("Use sentence case");
  if (common(edit => edit.stop < 0)) hints.push("Skip the final period on statements");
  if (common(edit => edit.stop > 0)) hints.push("End statements with a period");
  if (common(edit => edit.droppedLead)) hints.push("Go straight to the point without an agreement opener");
  const guidance = hints.length
    ? "Style preferences from confirmed reply edits. Follow explicit user voice and rewrite instructions first. " + hints.join(". ") + "."
    : "";
  return { samples: edits.length, hints, guidance };
}
