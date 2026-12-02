/**
 * Human-pacing — randomized, bounded delays so the copilot's on-page actions
 * (opening a menu before following) don't fire in robotic lockstep.
 *
 * IMPORTANT: this is the MECHANICAL layer only. What actually keeps you off X's
 * spam radar is the PATTERN layer in reply-hygiene.ts — reply volume, duplicate
 * detection, author-spread, and civil tone (X flags behavioral patterns + content,
 * not whether one click had a realistic delay). This just removes the cheap
 * "everything fired in the same 50ms / text appeared as one instant block" tells
 * on top of that. Pure (no DOM/chrome), unit-tested in scripts/test-pacing.mjs.
 */

export type PaceKind = "menu";

/** [min, max] ms per kind. menu = reading a menu before clicking. */
const RANGES: Record<PaceKind, readonly [number, number]> = {
  menu: [320, 780],
};

/** A human-ish delay in ms for `kind`. `rnd` is injectable for tests. */
export function humanDelayMs(kind: PaceKind, rnd: () => number = Math.random): number {
  const [lo, hi] = RANGES[kind];
  return Math.round(lo + (hi - lo) * rnd());
}

/** Jitter a base gap by ±frac (e.g. a 20s follow floor becomes ~17–23s) so paced
 *  actions aren't a clockwork interval. Never returns below `base * (1 - frac)`. */
export function jitterGap(base: number, frac = 0.15, rnd: () => number = Math.random): number {
  return Math.round(base * (1 + (rnd() * 2 - 1) * frac));
}
