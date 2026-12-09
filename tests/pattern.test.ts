// The reference pattern (the blue ghost on the video) has to agree with the rules that grade the athlete:
// a body that moves exactly along the pattern must pass every rule of its lift. If someone retunes a
// threshold or a keyframe and the two drift apart, the app would show a "correct" pattern that it then
// marks as a fault. These tests catch that.
import { describe, expect, it } from 'vitest';
import { Analyzer } from '../src/engine/analyzer';
import { armOver, GHOST_KEYS, key } from '../src/engine/exercises';
import { polar } from '../src/engine/geometry';
import type { ExerciseId, Pose } from '../src/engine/types';
import { seeded, sequence, sidePose } from './synth';

const profile = { heightCm: 178, massKg: 80, loadKg: 60 };
const body = { ankle: { x: 400, y: 900 }, shin: 200, thigh: 210, trunk: 260, neck: 70, upper: 150, fore: 130 };

function run(id: ExerciseId, frames: { t: number; pose: Pose }[]) {
  const a = new Analyzer(id, { profile, smooth: true });
  for (const f of frames) a.push(f.t, f.pose, 1080, 1920);
  return a.finish();
}

// the mannequin's midfoot: halfway between its heel (ankle - 22) and toes (ankle + 110)
const MIDFOOT_X = body.ankle.x + 44;

const along = (id: keyof typeof GHOST_KEYS, rng?: () => number) => (q: number) => {
  const [shin, thigh, trunk] = key(GHOST_KEYS[id], q);
  if (id === 'squat') return sidePose({ ...body, th: [shin, thigh, trunk, 160, 170] }, rng); // bar on the back
  // hinges: straight arms holding the bar over the midfoot, as the pattern draws them
  const sh = [shin, thigh, trunk].reduce((pt, th, i) => polar(pt, th, [body.shin, body.thigh, body.trunk][i], 1), body.ankle);
  const arm = armOver(sh.x, MIDFOOT_X, body.upper + body.fore, 1);
  return sidePose({ ...body, th: [shin, thigh, trunk, arm, arm] }, rng);
};

describe('reference pattern passes its own rules', () => {
  it('squat', () => {
    const r = run('squat', sequence(5, 30, 1.6, 1.0, 0.8, along('squat')));
    expect(r.reps).toHaveLength(5);
    for (const f of r.findings) expect([f.id, f.worst]).toEqual([f.id, 'good']);
    expect(r.score).toBeGreaterThanOrEqual(95);
  });

  it('romanian deadlift', () => {
    const r = run('rdl', sequence(5, 30, 1.6, 1.0, 0.8, along('rdl')));
    expect(r.reps).toHaveLength(5);
    for (const f of r.findings) expect([f.id, f.worst]).toEqual([f.id, 'good']);
    expect(r.score).toBeGreaterThanOrEqual(95);
  });

  it('deadlift', () => {
    // pattern progress 0 is the bar on the floor: stand, walk down to the bar, then pull from there
    const at = along('deadlift');
    const pre: { t: number; pose: Pose }[] = [];
    for (let i = 0; i < 30; i++) pre.push({ t: i / 30, pose: at(1) });
    for (let i = 0; i < 30; i++) pre.push({ t: 1 + i / 30, pose: at(1 - i / 29) });
    const pulls = sequence(4, 30, 1.0, 1.4, 1.0, at).map((f) => ({ t: f.t + 2, pose: f.pose }));
    const r = run('deadlift', [...pre, ...pulls]);
    expect(r.reps).toHaveLength(4);
    for (const f of r.findings) expect([f.id, f.worst]).toEqual([f.id, 'good']);
    expect(r.score).toBeGreaterThanOrEqual(95);
  });

  it('still passes with 2 px of landmark jitter', () => {
    const r = run('squat', sequence(5, 30, 1.6, 1.0, 0.8, along('squat', seeded(5))));
    expect(r.reps).toHaveLength(5);
    expect(r.findings.filter((f) => f.worst === 'bad')).toEqual([]);
  });
});
