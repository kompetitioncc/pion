import { describe, expect, it } from 'vitest';
import { Analyzer } from '../src/engine/analyzer';
import type { ExerciseId, Pose } from '../src/engine/types';
import { mix, seeded, sequence, sidePose } from './synth';

const profile = { heightCm: 175, massKg: 75, loadKg: 40 };
const base = { ankle: { x: 400, y: 900 }, shin: 200, thigh: 210, trunk: 260, neck: 70, upper: 150, fore: 130 };

function run(id: ExerciseId, frames: { t: number; pose: Pose }[], smooth = true) {
  const a = new Analyzer(id, { profile, smooth });
  for (const f of frames) a.push(f.t, f.pose, 1080, 1920);
  return a.finish();
}

const squatAt = (o: { bottom?: [number, number, number]; heel?: number } = {}, rng?: () => number) => (p: number) => {
  const [s, t, k] = o.bottom ?? [36, -100, 40];
  return sidePose(
    { ...base, th: [mix(0, s, p), mix(0, t, p), mix(4, k, p), 160, 170], heelLift: (o.heel ?? 0) * p },
    rng,
  );
};

describe('squat', () => {
  it('counts five clean reps and grades them well', () => {
    const r = run('squat', sequence(5, 30, 1.6, 1.0, 0.8, squatAt()));
    expect(r.view).toBe('side');
    expect(r.reps).toHaveLength(5);
    expect(r.reps.every((x) => x.rules.find((y) => y.id === 'depth')?.status === 'good')).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(90);
    expect(r.reps[0].ecc).toBeGreaterThan(1.2);
    expect(r.reps[0].ecc).toBeLessThan(2.0);
  });

  it('flags a shallow squat', () => {
    const r = run('squat', sequence(4, 30, 1.4, 1, 0.6, squatAt({ bottom: [22, -62, 24] })));
    expect(r.reps.length).toBe(4);
    const depth = r.findings.find((f) => f.id === 'depth');
    expect(depth?.worst).toBe('bad');
  });

  it('flags heels lifting and chest dropping', () => {
    const r = run('squat', sequence(3, 30, 1.4, 1, 0.6, squatAt({ bottom: [30, -100, 68], heel: 40 })));
    expect(r.findings.find((f) => f.id === 'heels')?.worst).not.toBe('good');
    expect(r.findings.find((f) => f.id === 'torso')?.worst).toBe('bad');
    expect(r.findings[0].worst).toBe('bad');
  });

  it('survives landmark noise without double counting', () => {
    const rng = seeded(11);
    const r = run('squat', sequence(6, 30, 1.2, 0.9, 0.5, squatAt({}, rng)));
    expect(r.reps).toHaveLength(6);
  });

  it('ignores half-hearted partial reps', () => {
    const frames = sequence(3, 30, 1, 1, 0.5, (p, rep) => squatAt()(rep === 1 ? p * 0.3 : p));
    const r = run('squat', frames);
    expect(r.reps).toHaveLength(2);
  });

  it('estimates hip velocity in m/s from body height', () => {
    const r = run('squat', sequence(3, 60, 1.5, 1.0, 0.6, squatAt()), false);
    const cmPerPx = (0.47 * 175) / 410;
    // hip drop in px between standing and bottom of the synthetic squat
    const top = sidePose({ ...base, th: [0, 0, 4, 160, 170] });
    const bot = sidePose({ ...base, th: [36, -100, 40, 160, 170] });
    const dropM = ((bot[23].y - top[23].y) * cmPerPx) / 100;
    const rep = r.reps[1];
    expect(rep.romCm! / 100).toBeCloseTo(dropM, 1);
    expect(rep.mcv!).toBeGreaterThan((dropM / 1.0) * 0.85);
    // the concentric phase is measured from zero velocity to zero velocity, so the
    // slow tails of the cosine are trimmed and the mean is a little above drop/time
    expect(rep.mcv!).toBeLessThan((dropM / 1.0) * 1.35);
    expect(rep.powerW!).toBeGreaterThan(0);
  });

  it('reports velocity loss across a fatiguing set', () => {
    const frames: { t: number; pose: Pose }[] = [];
    let t = 0;
    const ups = [0.8, 0.85, 0.95, 1.1, 1.3];
    for (let i = 0; i < 20; i++) frames.push({ t: (t += 1 / 30), pose: squatAt()(0) });
    ups.forEach((up) => {
      for (let i = 0; i < 40; i++) frames.push({ t: (t += 1 / 30), pose: squatAt()(0.5 - 0.5 * Math.cos((Math.PI * i) / 40)) });
      const n = Math.round(up * 30);
      for (let i = 0; i < n; i++) frames.push({ t: (t += 1 / 30), pose: squatAt()(0.5 + 0.5 * Math.cos((Math.PI * i) / n)) });
      for (let i = 0; i < 15; i++) frames.push({ t: (t += 1 / 30), pose: squatAt()(0) });
    });
    const r = run('squat', frames, false);
    expect(r.reps).toHaveLength(5);
    expect(r.velocityLoss!).toBeGreaterThan(0.25);
    expect(r.velocityLoss!).toBeLessThan(0.5);
  });
});

describe('push-up', () => {
  const pushAt = (sag: number) => (p: number) => {
    const body = mix(74, 84, p);
    const e = mix(168, 82, p);
    // knee→hip bends to make the hips drop below the line
    return sidePose({ ...base, ankle: { x: 200, y: 900 }, th: [body, body + sag * p, body - sag * p, -e, 180] });
  };
  it('counts reps and flags sagging hips', () => {
    const good = run('pushup', sequence(4, 30, 1.2, 0.8, 0.5, pushAt(0)));
    expect(good.reps).toHaveLength(4);
    expect(good.findings.find((f) => f.id === 'line')?.worst).toBe('good');
    const sag = run('pushup', sequence(4, 30, 1.2, 0.8, 0.5, pushAt(22)));
    const line = sag.findings.find((f) => f.id === 'line');
    expect(line?.worst).toBe('bad');
    expect(line?.note).toMatch(/opadają/);
  });
});

describe('romanian deadlift', () => {
  const rdlAt = (kneeBend: number) => (p: number) =>
    sidePose({ ...base, th: [mix(2, kneeBend, p), mix(-2, -kneeBend - 4, p), mix(2, 80, p), 180, 180] });
  it('counts hinges and tells a hinge from a squat', () => {
    const ok = run('rdl', sequence(5, 30, 1.6, 1, 0.6, rdlAt(12)));
    expect(ok.reps).toHaveLength(5);
    expect(ok.findings.find((f) => f.id === 'knees')?.worst).toBe('good');
    const squatty = run('rdl', sequence(5, 30, 1.6, 1, 0.6, rdlAt(40)));
    expect(squatty.findings.find((f) => f.id === 'knees')?.worst).toBe('bad');
  });
});

describe('live state', () => {
  it('exposes a ghost and phase while moving', () => {
    const a = new Analyzer('squat', { profile });
    const frames = sequence(1, 30, 1.5, 1, 0.5, squatAt());
    let sawGhost = false, sawDown = false, sawUp = false;
    for (const f of frames) {
      const s = a.push(f.t, f.pose);
      if (s.ghost) sawGhost = true;
      if (s.phase === 'down') sawDown = true;
      if (s.phase === 'up') sawUp = true;
    }
    expect(sawGhost && sawDown && sawUp).toBe(true);
    expect(a.finish().reps).toHaveLength(1);
  });
});
