// The plan generator against the rules in docs/PLANY.md.
import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../src/engine/exercises';
import type { ExerciseId } from '../src/engine/types';
import { generatePlan, mondayOf, type PlanInput } from '../src/plan/generate';

const ALL: ExerciseId[] = ['squat', 'deadlift', 'rdl', 'bench', 'row', 'ohp', 'pullup', 'bulgarian'];
const base: PlanInput = {
  goal: 'sila',
  days: 3,
  level: 'sredni',
  exercises: ALL,
  cardio: true,
  e1rm: { squat: 120, bench: 90 },
  lastLoad: { deadlift: 100 },
  start: mondayOf(new Date(2026, 11, 9).getTime()),
};
const week = (p: ReturnType<typeof generatePlan>, w: number) => p.days.filter((d) => d.week === w);
const lifts = (d: { items: { ex: string }[] }) => d.items.filter((i) => i.ex !== 'cardio') as { ex: ExerciseId; sets: number }[];

describe('plan', () => {
  it('builds four weeks with real loads and a lighter last week', () => {
    const p = generatePlan(base);
    expect(p.days).toHaveLength(12);
    const sq = p.days.flatMap((d) => d.items.filter((i) => i.ex === 'squat'));
    expect(sq[0].kg).toBe(102.5); // heavy day, 85% of 120, rounded to 2.5 kg
    expect(sq[0].v![0]).toBeGreaterThan(0.3);
    expect(sq[0].warmup).toMatch(/kg/);
    const setsW = (w: number) => week(p, w).flatMap(lifts).reduce((a, i) => a + i.sets, 0);
    expect(setsW(4)).toBeLessThanOrEqual(Math.ceil(setsW(3) * 0.85));
    const w3 = week(p, 3)[0].items.find((i) => i.ex === 'squat')!;
    const w4 = week(p, 4)[0].items.find((i) => i.ex === 'squat')!;
    expect(w4.kg!).toBeLessThan(w3.kg!);
    expect(w4.rir ?? 4).toBe(4);
  });

  it('trains every chosen pattern at least twice a week from three days up', () => {
    for (const days of [3, 4, 5] as const) {
      const p = generatePlan({ ...base, days });
      const count = new Map<string, number>();
      for (const d of week(p, 1)) for (const i of lifts(d)) count.set(EXERCISES[i.ex].pattern, (count.get(EXERCISES[i.ex].pattern) ?? 0) + 1);
      for (const pat of ['squat', 'hinge', 'hpush', 'hpull', 'vpush', 'vpull']) expect([days, pat, (count.get(pat) ?? 0) >= 2]).toEqual([days, pat, true]);
    }
  });

  it('keeps sessions and weeks within the volume caps', () => {
    for (const goal of ['sila', 'masa', 'technika'] as const)
      for (const days of [2, 3, 4, 5] as const) {
        const p = generatePlan({ ...base, goal, days, level: 'zaaw' });
        for (const d of p.days) for (const i of lifts(d)) expect(i.sets).toBeLessThanOrEqual(5);
        const cap = { sila: 14, masa: 18, technika: 12 }[goal];
        for (const v of Object.values(p.weekly!)) expect(v).toBeLessThanOrEqual(cap);
      }
  });

  it('never puts deadlifts and RDLs on the same day', () => {
    for (const days of [2, 3, 4, 5] as const)
      for (const d of generatePlan({ ...base, days }).days) {
        const ids = d.items.map((i) => i.ex);
        expect(ids.includes('deadlift') && ids.includes('rdl')).toBe(false);
      }
  });

  it('rotates heavy, light and medium days for intermediates, keeps one setting for beginners', () => {
    const dup = generatePlan(base).days.filter((d) => d.week === 1).flatMap((d) => d.items.filter((i) => i.ex === 'squat'));
    expect(new Set(dup.map((i) => i.intensity)).size).toBeGreaterThan(1);
    const lin = generatePlan({ ...base, level: 'pocz' }).days.filter((d) => d.week === 1).flatMap((d) => d.items.filter((i) => i.ex === 'squat'));
    expect(new Set(lin.map((i) => i.reps)).size).toBe(1);
    expect(lin.every((i) => i.intensity === undefined)).toBe(true);
  });

  it('puts cardio away from heavy leg days and suggests cycling for muscle', () => {
    const p = generatePlan({ ...base, goal: 'masa', days: 4 });
    const withCardio = week(p, 1).filter((d) => d.items.some((i) => i.ex === 'cardio'));
    expect(withCardio.length).toBe(2);
    for (const d of withCardio) expect(d.kind).toBe('Góra');
    expect(withCardio[0].items.find((i) => i.ex === 'cardio')!.note).toMatch(/rower/);
  });

  it('prescribes effort when there is no load to go on, and names missing patterns', () => {
    const p = generatePlan({ ...base, e1rm: {}, lastLoad: {}, exercises: ['squat', 'pushup'] });
    const s = p.days[0].items.find((i) => i.ex === 'squat')!;
    expect(s.kg).toBeUndefined();
    expect(s.rir).toBe(3); // strength, main lift, first week: 2 RIR + 1
    expect(p.missing).toContain('hpull');
    expect(p.missing).toContain('vpull');
  });

  it('gives rest times by goal', () => {
    const p = generatePlan(base);
    const main = p.days[0].items[0];
    expect(main.rest).toBe(180);
  });
});
