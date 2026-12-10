// A steady lower body for the reference pattern (the blue "ghost"). The ghost is built from the ankle up with
// the athlete's own segment lengths. Taken from each frame, those wobble, and when a plate hides the shins
// (a deadlift filmed from the side) the model guesses an ankle up by the knee and the whole ghost lands
// above and behind the lifter. So: segment lengths are the set's medians, the ankle is this frame's only when
// it is believable and otherwise the set's usual one, and with too few believable frames there is no ghost.
import { dist, median } from './geometry';
import type { ExerciseDef } from './exercises';
import type { Ctx, FrameRec, Pose, Pt, Side } from './types';

export interface SteadyBody {
  /** Median ankle and foot over the believable frames, image px. */
  ankle: Pt;
  foot: Pt;
  shin: number;
  thigh: number;
}

const SHOULDER = [11, 12], ELBOW = [13, 14], WRIST = [15, 16], ANKLE = [27, 28], KNEE = [25, 26], HIP = [23, 24], HEEL = [29, 30], FOOT = [31, 32];
const MIN_V = 0.5;

/** Trunk within 30° of vertical, ankle seen below the knee: in a hinge the bar is at the thighs, clear of the feet. */
function upright(p: Pose, side: Side): boolean {
  const sh = p[SHOULDER[side]], h = p[HIP[side]], k = p[KNEE[side]], a = p[ANKLE[side]];
  if (!(sh.v >= MIN_V && h.v >= MIN_V && k.v >= MIN_V && a.v >= MIN_V)) return false;
  const up = h.y - sh.y;
  return up > 0 && Math.abs(sh.x - h.x) < 0.58 * up && a.y > k.y && k.y > h.y;
}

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

/**
 * Feet that stay where they are standing. In a deadlift or an RDL filmed from the side, the plate hides the shins
 * and feet while the bar is low, and the model guesses an ankle somewhere behind the plate, often by its hub (it
 * loses the hands there too, so the bar's own landmark cannot say where the bar is). The feet do not move during
 * these lifts, and while the lifter stands tall the bar is at the thighs and the feet can be seen. So: where the
 * feet are is taken from the frames with the trunk near upright, and in the other frames an ankle, heel or foot
 * that has wandered off from there is put back. Done once over the whole set, before the analysis, so the
 * skeleton on screen, the rules and the measurements all use the same feet. Other lifts (in a squat the plates
 * are up by the shoulders and the feet are in plain view), and clips with too few upright frames, come back unchanged.
 */
export function steadyFeet<T extends { pose: Pose | null }>(raw: T[], ex: ExerciseDef, ctx: Pick<Ctx, 'side' | 'view'>): T[] {
  if (!ex.hangingBar || ctx.view !== 'side') return raw;
  let out = raw;
  for (const side of [0, 1] as Side[]) {
    const clear = (p: Pose) => upright(p, side);
    const seen = raw.filter((r) => r.pose && clear(r.pose)).map((r) => r.pose!);
    if (seen.length < 5) continue;
    const at = (k: number): Pt => ({ x: median(seen.map((p) => p[k].x)), y: median(seen.map((p) => p[k].y)) });
    const ankle = at(ANKLE[side]), heel = at(HEEL[side]), foot = at(FOOT[side]);
    const leg = median(seen.map((p) => dist(p[HIP[side]], p[ANKLE[side]])));
    if (!(leg > 0)) continue;
    const tol = 0.1 * leg;
    out = out.map((r) => {
      const p = r.pose;
      if (!p || clear(p)) return r;
      // close to where the feet stand: the model's own reading, jitter and all, is kept
      if (dist(p[ANKLE[side]], ankle) <= tol) return r;
      const q = p.slice();
      q[ANKLE[side]] = { ...p[ANKLE[side]], ...ankle };
      q[HEEL[side]] = { ...p[HEEL[side]], ...heel };
      q[FOOT[side]] = { ...p[FOOT[side]], ...foot };
      return { ...r, pose: q };
    });
  }
  return out;
}

/**
 * Hands at the end of straight arms. In a deadlift or an RDL the bar hangs from straight arms, and with the bar
 * low the plate hides the hands too: the model then puts the wrist up by the elbow. The bar's height (the
 * deadlift's progress signal and its speed) is read from the wrist, so a lost hand makes a lift from the floor
 * look like one already half done. The arm's length is taken from the upright frames, and a wrist that sits
 * clearly closer to the shoulder than that is put at the arm's length straight below it, the elbow on the way.
 */
export function straightArms<T extends { pose: Pose | null }>(raw: T[], ex: ExerciseDef, ctx: Pick<Ctx, 'side' | 'view'>): T[] {
  if (!ex.hangingBar || ctx.view !== 'side') return raw;
  let out = raw;
  for (const side of [0, 1] as Side[]) {
    const S = SHOULDER[side], E = ELBOW[side], W = WRIST[side];
    const seen = raw
      .map((r) => r.pose)
      .filter((p): p is Pose => !!p && upright(p, side) && p[W].v >= MIN_V && p[E].v >= MIN_V && p[W].y > p[S].y);
    if (seen.length < 5) continue;
    const arm = median(seen.map((p) => dist(p[S], p[W])));
    const upper = median(seen.map((p) => dist(p[S], p[E])));
    if (!(arm > 0) || !(upper > 0) || upper >= arm) continue;
    out = out.map((r) => {
      const p = r.pose;
      if (!p || p[S].v < MIN_V || dist(p[S], p[W]) >= 0.8 * arm) return r;
      const q = p.slice();
      q[W] = { ...p[W], x: p[S].x, y: p[S].y + arm };
      q[E] = { ...p[E], x: p[S].x, y: p[S].y + upper };
      return { ...r, pose: q };
    });
  }
  return out;
}
