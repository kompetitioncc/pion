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

  it('treats a heel spike in a single rep as tracking noise', () => {
    const clean = squatAt();
    const lifted = squatAt({ heel: 40 });
    const r = run('squat', sequence(4, 30, 1.4, 1, 0.6, (p, rep) => (rep === 2 ? lifted(p) : clean(p))));
    expect(r.reps).toHaveLength(4);
    expect(r.findings.find((f) => f.id === 'heels')?.worst).toBe('good');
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

describe('deadlift', () => {
  // q = 0: bar on the floor, q = 1: standing tall
  const dlAt = (hipsFirst = false) => (q: number) => {
    if (!hipsFirst) return sidePose({ ...base, th: [mix(14, 2, q), mix(-64, -2, q), mix(70, 2, q), 180, 180] });
    // legs straighten first while the back stays flat, then the back comes up
    const k = Math.min(1, q / 0.45);
    const back = q < 0.45 ? mix(70, 80, k) : mix(80, 2, (q - 0.45) / 0.55);
    return sidePose({ ...base, th: [mix(14, 2, k), mix(-64, -2, k), back, 180, 180] });
  };
  const withWalkUp = (frames: { t: number; pose: Pose }[], at: (q: number) => Pose) => {
    const pre: { t: number; pose: Pose }[] = [];
    for (let i = 0; i < 30; i++) pre.push({ t: i / 30, pose: at(1) });
    for (let i = 0; i < 30; i++) pre.push({ t: 1 + i / 30, pose: at(1 - i / 29) });
    return [...pre, ...frames.map((f) => ({ t: f.t + 2, pose: f.pose }))];
  };
  it('counts pulls from the floor, not the walk up to the bar', () => {
    const r = run('deadlift', withWalkUp(sequence(3, 30, 1.0, 1.4, 1.0, dlAt()), dlAt()));
    expect(r.reps).toHaveLength(3);
    expect(r.reps[0].con).toBeGreaterThan(0.6);
    expect(r.reps[0].con).toBeLessThan(1.4);
    expect(r.findings.find((f) => f.id === 'hips')?.worst).toBe('good');
    expect(r.reps.every((x) => x.mcv !== null && x.mcv > 0)).toBe(true);
  });
  it('flags hips rising before the chest', () => {
    const r = run('deadlift', withWalkUp(sequence(3, 30, 1.0, 1.4, 1.0, dlAt(true)), dlAt(true)));
    expect(r.reps).toHaveLength(3);
    expect(r.findings.find((f) => f.id === 'hips')?.worst).not.toBe('good');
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

describe('frame skipping', () => {
  it('fills skipped frames by interpolating between detections', async () => {
    const { fillSkipped } = await import('../src/pose/processVideo');
    const P = (x: number) => Array.from({ length: 33 }, () => ({ x, y: 2 * x, v: 0.9, z: 0 }));
    const raw = [
      { t: 0, pose: P(0) },
      { t: 1, pose: null, skipped: true },
      { t: 2, pose: null, skipped: true },
      { t: 3, pose: P(30) },
    ];
    fillSkipped(raw);
    expect(raw[1].pose![5].x).toBeCloseTo(10);
    expect(raw[2].pose![5].y).toBeCloseTo(40);
  });
});

describe('tracking quality', () => {
  it('refuses to score a clip where the legs jump around (hidden behind plates)', () => {
    const rng = seeded(3);
    const frames = sequence(3, 30, 1, 1, 0.5, (p) => {
      const pose = squatAt()(p);
      // occluded legs: knee and ankle wander and the model is unsure of them
      for (const i of [25, 26, 27, 28]) pose[i] = { x: pose[i].x + (rng() - 0.5) * 300, y: pose[i].y + (rng() - 0.5) * 300, v: 0.3, z: 0 };
      return pose;
    });
    const r = run('squat', frames);
    expect(r.unreliable).toMatch(/nie widzi/);
    expect(r.reps).toHaveLength(0);
    expect(r.score).toBeNull();
  });
  it('accepts a clean clip', () => {
    expect(run('squat', sequence(3, 30, 1.6, 1, 0.8, squatAt())).unreliable).toBeUndefined();
  });
});
