/** Compare what is currently in the native editor, without keystroke telemetry. */
export type ReplyTypingSource = "typed" | "pasted" | "existing";
export interface ReplyTypingState { text: string; source: ReplyTypingSource; }

export function normalizeTypingText(text: string): string {
  return text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"').replace(/\u00a0/g, " ");
}

export function typingGraphemes(text: string): string[] {
  return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (part) => part.segment);
}

export function replyTypingProgress(suggestion: string, actual: string) {
  const target = typingGraphemes(normalizeTypingText(suggestion));
  const input = typingGraphemes(normalizeTypingText(actual));
  const states = target.map((char, index) => index < input.length
    ? (input[index] === char ? "correct" : "error")
    : (index === input.length ? "next" : "pending"));
  const matched = states.filter((state) => state === "correct").length;
  return {
    states, matched, total: target.length, typed: input.length,
    accuracy: input.length ? Math.round(100 * matched / input.length) : null,
    percent: target.length ? Math.round(100 * matched / target.length) : 0,
    complete: target.length > 0 && matched === target.length && input.length === target.length,
  };
}

/** Pasting remains neutral for the attempt, even after subsequent editing. */
export function updateReplyTypingState(previous: ReplyTypingState, text: string, source: ReplyTypingSource): ReplyTypingState {
  if (!text) return { text, source: "typed" };
  return { text, source: source === "pasted" || previous.source === "pasted" ? "pasted"
    : previous.text && previous.source === "existing" ? "existing" : source };
}

export function typingCompletionEarned(suggestion: string, state: ReplyTypingState): boolean {
  return state.source === "typed" && replyTypingProgress(suggestion, state.text).complete;
}
