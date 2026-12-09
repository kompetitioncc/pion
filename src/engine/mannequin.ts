// Mannequin: poses built from a joint chain. Used for the exercise figures in the UI
// and for synthetic athletes in tests.
import { polar } from './geometry';
import type { Lm, Pose, Pt } from './types';

export interface SideBody {
  ankle: Pt;
  shin: number; thigh: number; trunk: number; neck: number; upper: number; fore: number;
  /** Angles from vertical toward facing: shin, thigh, trunk, upper arm, forearm. */
  th: [number, number, number, number, number];
  heelLift?: number;
  facing?: 1 | -1;
}

const lm = (p: Pt, v = 0.95, z = 0): Lm => ({ x: p.x, y: p.y, v, z });

export function sidePose(b: SideBody, rng?: () => number): Pose {
  const f = b.facing ?? 1;
  // a heel lift pivots the foot on the toes: the ankle (and everything above it) rises ~3/4 as much
  const lift = b.heelLift ?? 0;
  const ankle = { x: b.ankle.x, y: b.ankle.y - lift * 0.75 };
  const knee = polar(ankle, b.th[0], b.shin, f);
  const hip = polar(knee, b.th[1], b.thigh, f);
  const sh = polar(hip, b.th[2], b.trunk, f);
  const ear = polar(sh, b.th[2] + 6, b.neck, f);
  const nose = { x: ear.x + 18 * f, y: ear.y + 6 };
  const el = polar(sh, b.th[3], b.upper, f);
  const wr = polar(el, b.th[4], b.fore, f);
  const heel = { x: b.ankle.x - 22 * f, y: b.ankle.y + 22 - lift };
  const foot = { x: b.ankle.x + 110 * f, y: b.ankle.y + 26 };
  const n = () => (rng ? (rng() - 0.5) * 4 : 0);
  const pose: Lm[] = Array.from({ length: 33 }, () => lm(sh));
  const set = (iL: number, p: Pt) => {
    pose[iL] = { x: p.x + n(), y: p.y + n(), v: 0.97, z: -0.2 };
    pose[iL + 1] = { x: p.x + 3 + n(), y: p.y + 1 + n(), v: 0.6, z: 0.2 };
  };
  pose[0] = lm(nose);
  set(7, ear);
  set(11, sh);
  set(13, el);
  set(15, wr);
  set(23, hip);
  set(25, knee);
  set(27, ankle);
  set(29, heel);
  set(31, foot);
  return pose;
}

export const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

/** Repeated movement: progress follows a cosine bell with rests between reps. */
export function sequence(
  reps: number, fps: number, downS: number, upS: number, restS: number,
  at: (p: number, rep: number) => Pose,
): { t: number; pose: Pose }[] {
  const out: { t: number; pose: Pose }[] = [];
  let t = 0;
  const push = (p: number, r: number) => {
    out.push({ t, pose: at(p, r) });
    t += 1 / fps;
  };
  for (let i = 0; i < restS * fps; i++) push(0, 0);
  for (let r = 0; r < reps; r++) {
    for (let i = 0; i < downS * fps; i++) push(0.5 - 0.5 * Math.cos((Math.PI * i) / (downS * fps)), r);
    for (let i = 0; i < upS * fps; i++) push(0.5 + 0.5 * Math.cos((Math.PI * i) / (upS * fps)), r);
    for (let i = 0; i < restS * fps; i++) push(0, r);
  }
  return out;
}

export const mix = (a: number, b: number, p: number) => a + (b - a) * p;
