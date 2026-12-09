// When to start counting a live set, and whom to follow.
//
// The camera sees everything from the moment it opens: the athlete walking up, loading the bar, people passing
// behind. Counting starts only once one person is fully in frame and holds still for a moment (the start
// position), and from then on the counter follows that person, ignoring anyone else the detector finds.
import type { Pose } from './types';

const SH = [11, 12], HIP = [23, 24], KNEE = [25, 26], ANK = [27, 28];

export interface Body {
  /** Middle of the shoulders and hips, px. */
  x: number;
  y: number;
  /** Shoulder-to-hip distance, px: the scale the tolerances are measured in. */
  torso: number;
}

function mid(p: Pose, ids: number[]) {
  const ok = ids.map((i) => p[i]).filter((q) => q && q.v > 0.3);
  if (!ok.length) return null;
  return { x: ok.reduce((s, q) => s + q.x, 0) / ok.length, y: ok.reduce((s, q) => s + q.y, 0) / ok.length };
}

export function bodyOf(p: Pose | null): Body | null {
  if (!p) return null;
  const s = mid(p, SH), h = mid(p, HIP);
  if (!s || !h) return null;
  const torso = Math.hypot(s.x - h.x, s.y - h.y);
  if (torso < 1) return null;
  return { x: (s.x + h.x) / 2, y: (s.y + h.y) / 2, torso };
}

/** Shoulder, hip, knee and ankle of at least one side are seen and inside the picture. */
export function wholeBody(p: Pose | null, w: number, h: number): boolean {
  if (!p) return false;
  const m = 0.01;
  const inside = (i: number) => {
    const q = p[i];
    return !!q && q.v > 0.5 && q.x > -m * w && q.x < w * (1 + m) && q.y > -m * h && q.y < h * (1 + m);
  };
  return [0, 1].some((s) => [SH[s], HIP[s], KNEE[s], ANK[s]].every(inside));
}

/**
 * The athlete among the people found: before the start, the biggest (nearest the camera), a little in favour
 * of the middle of the picture; after it, the one nearest where the athlete was. Null when nobody is close
 * enough: better no pose for a moment than someone else's reps.
 */
export function pick(poses: Pose[], w: number, h: number, follow: Body | null): Pose | null {
  let best: Pose | null = null;
  let score = -Infinity;
  for (const p of poses) {
    const b = bodyOf(p);
    if (!b) continue;
    let sc: number;
    if (follow) {
      const d = Math.hypot(b.x - follow.x, b.y - follow.y);
      if (d > follow.torso) continue;
      sc = -d;
    } else {
      const off = Math.hypot(b.x / w - 0.5, b.y / h - 0.5);
      sc = b.torso * (1 - 0.5 * off);
    }
    if (sc > score) {
      score = sc;
      best = p;
    }
  }
  return best;
}

export interface GateState {
  /** The whole body is in the picture. */
  inFrame: boolean;
  /** How long the person has held still, as a share of the time needed (0..1). */
  progress: number;
  ready: boolean;
}

export class StartGate {
  private anchor: Body | null = null;
  private since = 0;

  /** hold: seconds of stillness; tol: how far the body may move meanwhile, in torso lengths. */
  constructor(private hold = 1.5, private tol = 0.15) {}

  reset() {
    this.anchor = null;
  }

  push(t: number, pose: Pose | null, w: number, h: number): GateState {
    const b = wholeBody(pose, w, h) ? bodyOf(pose) : null;
    if (!b) {
      this.anchor = null;
      return { inFrame: false, progress: 0, ready: false };
    }
    const a = this.anchor;
    const moved = a && (Math.hypot(b.x - a.x, b.y - a.y) > this.tol * a.torso || Math.abs(b.torso / a.torso - 1) > 0.15);
    if (!a || moved) {
      this.anchor = b;
      this.since = t;
    }
    const progress = Math.min(1, (t - this.since) / this.hold);
    return { inFrame: true, progress, ready: progress >= 1 };
  }
}
