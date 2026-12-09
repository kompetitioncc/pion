// The six lifts added after the first release: each one counted and graded clean on a synthetic
// athlete, and each one catching its most typical fault.
import { describe, expect, it } from 'vitest';
import { Analyzer } from '../src/engine/analyzer';
import { GHOST_KEYS, key } from '../src/engine/exercises';
import type { ExerciseId, Pose, Pt } from '../src/engine/types';
import { mix, seeded, sequence, sidePose } from './synth';

const profile = { heightCm: 178, massKg: 80, loadKg: 60 };
const body = { ankle: { x: 400, y: 900 }, shin: 200, thigh: 210, trunk: 260, neck: 70, upper: 150, fore: 130 };

function run(id: ExerciseId, frames: { t: number; pose: Pose }[]) {
  const a = new Analyzer(id, { profile, smooth: true });
  for (const f of frames) a.push(f.t, f.pose, 1920, 1080);
  return a.finish();
}
/** Middle joint of a two-segment limb from a to b; `pick` chooses between the two solutions. */
function ik(a: Pt, b: Pt, l1: number, l2: number, pick: (p1: Pt, p2: Pt) => Pt): Pt {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.min(Math.hypot(dx, dy), l1 + l2 - 1e-6);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const ux = dx / d, uy = dy / d, base = { x: a.x + ux * x, y: a.y + uy * x };
  return pick({ x: base.x - uy * h, y: base.y + ux * h }, { x: base.x + uy * h, y: base.y - ux * h });
}
const lower = (p1: Pt, p2: Pt) => (p1.y > p2.y ? p1 : p2);
const worst = (r: ReturnType<typeof run>, id: string) => r.findings.find((f) => f.id === id)?.worst;
const allGood = (r: ReturnType<typeof run>) => {
  for (const f of r.findings) expect([f.id, f.worst]).toEqual([f.id, 'good']);
};

describe('front squat', () => {
  const at = (o: { elbows?: number } = {}, rng?: () => number) => (p: number) => {
    const [shin, thigh, trunk] = key(GHOST_KEYS.frontsquat, p);
    return sidePose({ ...body, th: [shin, thigh, trunk, mix(80, o.elbows ?? 80, p), -60] }, rng);
  };
  it('follows its pattern and passes every rule', () => {
    const r = run('frontsquat', sequence(5, 30, 1.6, 1.0, 0.8, at({}, seeded(3))));
    expect(r.reps).toHaveLength(5);
    allGood(r);
  });
  it('flags elbows dropping', () => {
    const r = run('frontsquat', sequence(4, 30, 1.6, 1.0, 0.8, at({ elbows: 25 })));
    expect(r.reps).toHaveLength(4);
    expect(worst(r, 'elbows')).toBe('bad');
  });
});

describe('bench press', () => {
  const at = (o: { bottom?: number; hips?: number } = {}) => (p: number) =>
    sidePose({ ...body, th: [-5, mix(95, 95 - (o.hips ?? 0), p), 90, mix(0, o.bottom ?? -140, p), mix(0, -8, p)] });
  it('counts reps lying down and grades them clean', () => {
    const r = run('bench', sequence(5, 30, 1.4, 0.9, 0.8, at()));
    expect(r.view).toBe('side');
    expect(r.facing).toBe(1);
    expect(r.reps).toHaveLength(5);
    allGood(r);
    expect(r.reps[1].mcv).not.toBeNull();
  });
  it('flags a bar that stops above the chest', () => {
    const r = run('bench', sequence(4, 30, 1.2, 0.9, 0.8, at({ bottom: -90 })));
    expect(r.reps).toHaveLength(4);
    expect(worst(r, 'depth')).toBe('bad');
  });
  it('flags hips leaving the bench', () => {
    const r = run('bench', sequence(4, 30, 1.2, 0.9, 0.8, at({ hips: 20 })));
    expect(worst(r, 'hips')).toBe('bad');
  });
  it('faces the head, whichever side the camera is on', () => {
    const r = run('bench', sequence(3, 30, 1.2, 0.9, 0.8, (p) => sidePose({ ...body, facing: -1, th: [-5, 95, 90, mix(0, -140, p), mix(0, -8, p)] })));
    expect(r.facing).toBe(-1);
    expect(r.reps).toHaveLength(3);
  });
});

describe('barbell row', () => {
  const at = (o: { rise?: number; top?: number } = {}) => (p: number) =>
    sidePose({ ...body, th: [10, -30, mix(70, 70 - (o.rise ?? 0), p), mix(180, o.top ?? 280, p), mix(180, 175, p)] });
  it('counts pulls and grades them clean', () => {
    const r = run('row', sequence(6, 30, 0.8, 1.2, 0.6, at()));
    expect(r.reps).toHaveLength(6);
    allGood(r);
  });
  it('flags the torso rising into the pull', () => {
    const r = run('row', sequence(5, 30, 0.8, 1.2, 0.6, at({ rise: 25 })));
    expect(worst(r, 'torso')).toBe('bad');
  });
  it('flags a short pull', () => {
    const r = run('row', sequence(5, 30, 0.8, 1.2, 0.6, at({ top: 235 })));
    expect(worst(r, 'pull')).not.toBe('good');
  });
});

describe('pull-up', () => {
  // the hands stay on the bar; the shoulders rise straight below them and the elbow follows by IK
  const W = { x: 420, y: 200 };
  const at = (o: { swing?: number; top?: number } = {}) => (p: number) => {
    const sw = (o.swing ?? 0) * Math.sin(Math.PI * p);
    const sh = { x: W.x - 15, y: W.y + mix(279, o.top ?? 25, p) };
    const pose = sidePose({ ...body, ankle: { x: sh.x, y: sh.y + body.shin + body.thigh + body.trunk }, th: [sw, sw, sw, 0, 0] });
    // a swing tilts the body about the shoulders: shift it back so the shoulders stay under the hands
    const dx = sh.x - pose[11].x, dy = sh.y - pose[11].y;
    for (const q of pose) { q.x += dx; q.y += dy; }
    const el = ik(sh, W, body.upper, body.fore, (p1, p2) => (p1.x > p2.x ? p1 : p2));
    pose[13] = { ...pose[13], x: el.x, y: el.y };
    pose[14] = { ...pose[14], x: el.x + 3, y: el.y + 1 };
    pose[15] = { ...pose[15], x: W.x, y: W.y };
    pose[16] = { ...pose[16], x: W.x + 3, y: W.y + 1 };
    return pose;
  };
  it('counts strict reps from a dead hang', () => {
    const r = run('pullup', sequence(5, 30, 1.0, 1.4, 0.8, at()));
    expect(r.reps).toHaveLength(5);
    allGood(r);
  });
  it('flags kipping', () => {
    const r = run('pullup', sequence(4, 30, 1.0, 1.4, 0.8, at({ swing: 25 })));
    expect(worst(r, 'kip')).toBe('bad');
  });
  it('flags the chin staying under the bar', () => {
    const r = run('pullup', sequence(4, 30, 1.0, 1.4, 0.8, at({ top: 120 })));
    expect(r.reps).toHaveLength(4);
    expect(worst(r, 'chin')).toBe('bad');
  });
});

describe('hip thrust', () => {
  const at = (o: { top?: [number, number]; shin?: number } = {}) => (p: number) => {
    const [th, tr] = o.top ?? [-90, -90];
    return sidePose({ ...body, th: [mix(-10, o.shin ?? 0, p), mix(-130, th, p), mix(-55, tr, p), 120, 60] });
  };
  it('counts thrusts from the bottom and grades them clean', () => {
    const r = run('hipthrust', sequence(5, 30, 0.9, 1.2, 0.8, at()));
    expect(r.facing).toBe(1);
    expect(r.reps).toHaveLength(5);
    allGood(r);
  });
  it('flags an unfinished lockout', () => {
    const r = run('hipthrust', sequence(4, 30, 0.9, 1.2, 0.8, at({ top: [-105, -75] })));
    expect(r.reps).toHaveLength(4);
    expect(worst(r, 'lockout')).toBe('bad');
  });
  it('flags feet too close to the bench', () => {
    const r = run('hipthrust', sequence(4, 30, 0.9, 1.2, 0.8, at({ shin: 28 })));
    expect(worst(r, 'shin')).toBe('bad');
  });
});

describe('bulgarian split squat', () => {
  // the front leg is the mannequin's left set; the right set becomes the rear leg with its foot on a bench
  const F: Pt = { x: 40, y: 720 };
  const at = (bottomKnee: [number, number] = [14, -86]) => (p: number) => {
    const pose = sidePose({ ...body, th: [mix(0, bottomKnee[0], p), mix(-12, bottomKnee[1], p), mix(8, 18, p), 180, 180] });
    const hip = pose[23];
    const knee = ik(hip, F, body.thigh, body.shin, lower);
    pose[24] = { ...hip, v: 0.6 };
    pose[26] = { x: knee.x, y: knee.y, v: 0.6, z: 0.2 };
    pose[28] = { x: F.x, y: F.y, v: 0.6, z: 0.2 };
    pose[30] = { x: F.x - 20, y: F.y, v: 0.6, z: 0.2 };
    pose[32] = { x: F.x - 60, y: F.y - 30, v: 0.6, z: 0.2 };
    return pose;
  };
  it('follows the front knee, not the bent rear one', () => {
    const r = run('bulgarian', sequence(5, 30, 1.4, 1.0, 0.8, at()));
    expect(r.reps).toHaveLength(5);
    allGood(r);
  });
  it('flags a shallow rep', () => {
    const r = run('bulgarian', sequence(4, 30, 1.4, 1.0, 0.8, at([8, -55])));
    expect(r.reps).toHaveLength(4);
    expect(worst(r, 'depth')).toBe('bad');
  });
});
