// A steady lower body for the reference pattern (the blue "ghost"). The ghost is built from the ankle up with
// the athlete's own segment lengths. Taken from each frame, those wobble, and when a plate hides the shins
// (a deadlift filmed from the side) the model guesses an ankle up by the knee and the whole ghost lands
// above and behind the lifter. So: segment lengths are the set's medians, the ankle is this frame's only when
// it is believable and otherwise the set's usual one, and with too few believable frames there is no ghost.
import { dist, median } from './geometry';
import type { FrameRec, Pose, Pt, Side } from './types';

export interface SteadyBody {
  /** Median ankle and foot over the believable frames, image px. */
  ankle: Pt;
  foot: Pt;
  shin: number;
  thigh: number;
}

const ANKLE = [27, 28], KNEE = [25, 26], HIP = [23, 24], FOOT = [31, 32];
const MIN_V = 0.5;

/** Ankle below the knee with the shin within 45° of vertical, and a shin of sensible length for the thigh. */
export function believable(p: Pose, side: Side): boolean {
  const a = p[ANKLE[side]], k = p[KNEE[side]], h = p[HIP[side]];
  if (!(a.v >= MIN_V && k.v >= MIN_V && h.v >= MIN_V)) return false;
  const down = a.y - k.y;
  if (down <= 0) return false;
  if (Math.abs(a.x - k.x) > down) return false;
  const shin = dist(a, k), thigh = dist(k, h);
  return thigh > 0 && shin / thigh > 0.6 && shin / thigh < 1.6;
}

/** null when under a third of the frames show a believable lower leg: better no ghost than a wrong one. */
export function steadyBody(frames: FrameRec[], side: Side): SteadyBody | null {
  const posed = frames.filter((f) => f.pose);
  const ok = posed.filter((f) => believable(f.pose!, side)).map((f) => f.pose!);
  if (!posed.length || ok.length < Math.max(3, posed.length / 3)) return null;
  const m = (k: number, c: 'x' | 'y') => median(ok.map((p) => p[k][c]));
  return {
    ankle: { x: m(ANKLE[side], 'x'), y: m(ANKLE[side], 'y') },
    foot: { x: m(FOOT[side], 'x'), y: m(FOOT[side], 'y') },
    shin: median(ok.map((p) => dist(p[ANKLE[side]], p[KNEE[side]]))),
    thigh: median(ok.map((p) => dist(p[KNEE[side]], p[HIP[side]]))),
  };
}

/** The pose the ghost is built from: this frame's ankle if believable, else the set's; knee placed at the steady lengths. */
export function ghostPose(p: Pose, side: Side, b: SteadyBody): Pose {
  const out = p.slice();
  const ankle = believable(p, side) ? p[ANKLE[side]] : { ...p[ANKLE[side]], ...b.ankle, v: 1 };
  const foot = believable(p, side) ? p[FOOT[side]] : { ...p[FOOT[side]], ...b.foot, v: 1 };
  const hip = p[HIP[side]];
  // the knee where a shin and thigh of the steady lengths meet, on the same side of the ankle–hip line as this frame's knee
  const d = dist(ankle, hip);
  const r0 = b.shin, r1 = b.thigh;
  let knee: Pt;
  if (d >= r0 + r1 || d <= Math.abs(r0 - r1) || d === 0) {
    const t = r0 / (r0 + r1);
    knee = { x: ankle.x + (hip.x - ankle.x) * t, y: ankle.y + (hip.y - ankle.y) * t };
  } else {
    const a = (r0 * r0 - r1 * r1 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, r0 * r0 - a * a));
    const ux = (hip.x - ankle.x) / d, uy = (hip.y - ankle.y) / d;
    const bx = ankle.x + ux * a, by = ankle.y + uy * a;
    const k0 = p[KNEE[side]];
    const sideOf = (q: Pt) => Math.sign((hip.x - ankle.x) * (q.y - ankle.y) - (hip.y - ankle.y) * (q.x - ankle.x));
    const c1 = { x: bx - uy * h, y: by + ux * h }, c2 = { x: bx + uy * h, y: by - ux * h };
    knee = sideOf(c1) === sideOf(k0) ? c1 : c2;
  }
  out[ANKLE[side]] = ankle;
  out[FOOT[side]] = foot;
  out[KNEE[side]] = { ...p[KNEE[side]], ...knee };
  return out;
}
