import type { Ctx, Lm, Pose, Pt, Side } from './types';

export const LM = {
  nose: 0,
  ear: [7, 8],
  shoulder: [11, 12],
  elbow: [13, 14],
  wrist: [15, 16],
  hip: [23, 24],
  knee: [25, 26],
  ankle: [27, 28],
  heel: [29, 30],
  foot: [31, 32],
} as const;

export type Joint = Exclude<keyof typeof LM, 'nose'>;

export const DEG = 180 / Math.PI;

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Interior angle at b, degrees 0..180. */
export function angle(a: Pt, b: Pt, c: Pt): number {
  const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (d === 0) return 180;
  return Math.acos(clamp((v1x * v2x + v1y * v2y) / d, -1, 1)) * DEG;
}

/**
 * Direction of the segment from→to measured from straight up, in degrees,
 * positive when it leans toward the side the athlete faces. Range -180..180.
 */
export function incline(from: Pt, to: Pt, facing: 1 | -1): number {
  const dx = (to.x - from.x) * facing;
  const dy = to.y - from.y;
  return Math.atan2(dx, -dy) * DEG;
}

/** Point at distance len from origin in direction theta (same convention as incline). */
export function polar(origin: Pt, theta: number, len: number, facing: 1 | -1): Pt {
  const r = theta / DEG;
  return { x: origin.x + Math.sin(r) * len * facing, y: origin.y - Math.cos(r) * len };
}

export const j = (pose: Pose, joint: Joint, side: Side): Lm => pose[LM[joint][side]];
/** Joint on the side the camera sees best. */
export const js = (pose: Pose, joint: Joint, ctx: Ctx): Lm => pose[LM[joint][ctx.side]];
/** Midpoint of left and right joint. */
export const jm = (pose: Pose, joint: Joint): Pt => mid(pose[LM[joint][0]], pose[LM[joint][1]]);

/** Signed distance of p from the line a→b, positive below the line in image space. */
export function sideOfLine(a: Pt, b: Pt, p: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const cross = (dx * (p.y - a.y) - dy * (p.x - a.x)) / len;
  return dx >= 0 ? cross : -cross;
}

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
