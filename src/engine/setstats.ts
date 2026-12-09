// Extra numbers about one set: time under tension, typical tempo and how alike the reps were.
import { median } from './geometry';
import type { Rep } from './types';

const full = (reps: Rep[]) => reps.filter((r) => !r.partial);

/** Seconds spent in the reps themselves: lowering, pause and lifting, summed. */
export const tutOf = (reps: Rep[]) => reps.reduce((s, r) => s + r.ecc + r.pause + r.con, 0);

/** Median lowering, pause and lifting time, s. */
export function tempoOf(reps: Rep[]): { ecc: number; pause: number; con: number } | null {
  const R = full(reps).length ? full(reps) : reps;
  if (!R.length) return null;
  return { ecc: median(R.map((r) => r.ecc)), pause: median(R.map((r) => r.pause)), con: median(R.map((r) => r.con)) };
}

function cv(xs: number[]): number | null {
  if (xs.length < 3) return null;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (m <= 0) return null;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
  return sd / m;
}

/**
 * How alike the reps were, 0–100: the spread of range of motion and of lowering time (relative), and of the
 * technique score. Lifting speed is left out on purpose: it is meant to drop as the set gets hard.
 * 5% spread gives about 90; 25% or more gives 0. Needs three complete reps.
 */
export function consistencyOf(reps: Rep[]): number | null {
  const R = full(reps);
  if (R.length < 3) return null;
  const parts: number[] = [];
  const rom = cv(R.map((r) => r.romCm).filter((x): x is number => x !== null && x > 0));
  if (rom !== null) parts.push(rom);
  const ecc = cv(R.map((r) => r.ecc).filter((x) => x > 0));
  if (ecc !== null) parts.push(ecc);
  const sc = R.map((r) => r.score);
  const m = sc.reduce((a, b) => a + b, 0) / sc.length;
  parts.push(Math.sqrt(sc.reduce((a, b) => a + (b - m) ** 2, 0) / (sc.length - 1)) / 100);
  const spread = parts.reduce((a, b) => a + b, 0) / parts.length;
  return Math.round(Math.max(0, Math.min(100, 100 * (1 - 2 * spread))));
}
