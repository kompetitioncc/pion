// A deadlift filmed from the side: with the bar low the plate hides the feet and the hands, and the model guesses
// both up behind the plate. They are put back where they must be: feet where they stand, hands at the arm's length.
import { describe, expect, it } from 'vitest';
import { Analyzer, analyzeSet } from '../src/engine/analyzer';
import { EXERCISES } from '../src/engine/exercises';
import { dist } from '../src/engine/geometry';
import { steadyFeet, straightArms } from '../src/engine/ghostbody';
import type { Pose, Pt } from '../src/engine/types';

type Body = Record<'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle' | 'heel' | 'foot', Pt>;
const IDX = { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, foot: 31 } as const;

function pose(b: Body): Pose {
  const p: Pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, v: 0.9 }));
  for (const [k, i] of Object.entries(IDX)) {
    // both sides alike; the nose ahead of the shoulder, so the lifter faces image right
    p[i] = { ...b[k as keyof Body], z: 0, v: 0.9 };
    p[i + 1] = { ...b[k as keyof Body], z: 0, v: 0.9 };
  }
  p[0] = { x: b.shoulder.x + 40, y: b.shoulder.y - 50, z: 0, v: 0.9 };
  p[7] = p[8] = { x: b.shoulder.x + 10, y: b.shoulder.y - 50, z: 0, v: 0.9 };
  return p;
}

const feet = { ankle: { x: 300, y: 900 }, heel: { x: 280, y: 910 }, foot: { x: 360, y: 915 } };
// standing tall, bar at the thighs: everything in view
const top = (): Body => ({ shoulder: { x: 300, y: 250 }, elbow: { x: 302, y: 380 }, wrist: { x: 305, y: 510 }, hip: { x: 300, y: 500 }, knee: { x: 305, y: 700 }, ...feet });
// bar on the floor (hands about 70 px above the ankle), as the model reads it: ankle up by the plate's hub, wrist up by the elbow
const bottomSeen = (): Body => ({
  shoulder: { x: 390, y: 570 }, elbow: { x: 395, y: 590 }, wrist: { x: 400, y: 600 }, hip: { x: 220, y: 620 }, knee: { x: 360, y: 700 },
  ankle: { x: 370, y: 790 }, heel: { x: 350, y: 800 }, foot: { x: 410, y: 810 },
});
const lerpBody = (a: Body, b: Body, t: number): Body =>
  Object.fromEntries(Object.keys(a).map((k) => {
    const p = a[k as keyof Body], q = b[k as keyof Body];
    return [k, { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }];
  })) as Body;

const side = { view: 'side' as const, side: 0 as const, facing: 1 as const };
const dl = EXERCISES.deadlift;

describe('feet and hands behind the plate', () => {
  it('puts the feet back where they stand and leaves the upright frames alone', () => {
    const raw = [...Array(8)].map((_, i) => ({ t: i, pose: pose(top()) })).concat([{ t: 8, pose: pose(bottomSeen()) }]);
    const out = steadyFeet(raw, dl, side);
    expect(out[0]).toBe(raw[0]);
    const p = out[8].pose!;
    expect(p[27]).toMatchObject(feet.ankle);
    expect(p[29]).toMatchObject(feet.heel);
    expect(p[31]).toMatchObject(feet.foot);
    // the knee and the hip are the model's own
    expect(p[25]).toMatchObject(bottomSeen().knee);
  });

  it('puts a hand lost by the elbow at the end of a straight arm', () => {
    const raw = [...Array(8)].map((_, i) => ({ t: i, pose: pose(top()) })).concat([{ t: 8, pose: pose(bottomSeen()) }]);
    const out = straightArms(raw, dl, side);
    const p = out[8].pose!;
    const arm = dist(top().shoulder, top().wrist);
    expect(dist(p[11], p[15])).toBeCloseTo(arm, 3);
    expect(p[15].x).toBeCloseTo(bottomSeen().shoulder.x, 3);
    expect(out[0]).toBe(raw[0]);
  });

  it('leaves a squat alone: the plates are up by the shoulders and the feet in view', () => {
    const raw = [...Array(8)].map((_, i) => ({ t: i, pose: pose(top()) })).concat([{ t: 8, pose: pose(bottomSeen()) }]);
    expect(steadyFeet(raw, EXERCISES.squat, side)).toBe(raw);
    expect(straightArms(raw, EXERCISES.squat, side)).toBe(raw);
  });

  it('with too few upright frames there is nothing to go by, and nothing changes', () => {
    const raw = [{ t: 0, pose: pose(top()) }, { t: 1, pose: pose(bottomSeen()) }];
    expect(steadyFeet(raw, dl, side)[1]).toBe(raw[1]);
  });

  it('reads a pull from the floor as one: the bar starts low, not half way up', () => {
    // three reps: stand, down to the floor (as the model sees it), back up
    const raw: { t: number; pose: Pose }[] = [];
    let t = 0;
    for (let i = 0; i < 20; i++) raw.push({ t: (t += 1 / 30), pose: pose(top()) });
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i <= 30; i++) raw.push({ t: (t += 1 / 30), pose: pose(lerpBody(top(), bottomSeen(), i / 30)) });
      for (let i = 0; i < 15; i++) raw.push({ t: (t += 1 / 30), pose: pose(bottomSeen()) });
      for (let i = 0; i <= 30; i++) raw.push({ t: (t += 1 / 30), pose: pose(lerpBody(bottomSeen(), top(), i / 30)) });
      for (let i = 0; i < 15; i++) raw.push({ t: (t += 1 / 30), pose: pose(top()) });
    }
    const profile = { heightCm: 180, massKg: 80, loadKg: 100 } as never;
    const a = analyzeSet('deadlift', raw, side, profile, 600, 1000);
    const lowest = Math.min(...a.frames.map((f) => f.p ?? 9));
    expect(lowest).toBeLessThan(0.1);
    expect(a.reps.length).toBe(3);
    // the model's own reading put the bottom a third of the way up
    const own = new Analyzer('deadlift', { ...side, profile, legLen: 400 });
    for (const r of raw) own.push(r.t, r.pose, 600, 1000);
    expect(Math.min(...own.finish().frames.map((f) => f.p ?? 9))).toBeGreaterThan(0.3);
  });
});
