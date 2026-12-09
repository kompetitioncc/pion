// Health conditions make the plan more conservative: swaps, effort limits, notes.
import { describe, expect, it } from 'vitest';
import type { ExerciseId } from '../src/engine/types';
import { swapExercises } from '../src/plan/conditions';
import { generatePlan, mondayOf, type PlanInput } from '../src/plan/generate';

const base: PlanInput = {
  goal: 'sila',
  days: 3,
  level: 'sredni',
  exercises: ['squat', 'deadlift', 'bench', 'row', 'ohp', 'pullup', 'bulgarian'],
  cardio: true,
  e1rm: { squat: 120, bench: 90 },
  lastLoad: {},
  start: mondayOf(new Date(2026, 11, 9).getTime()),
};
const items = (p: ReturnType<typeof generatePlan>) => p.days.flatMap((d) => d.items);
const exs = (p: ReturnType<typeof generatePlan>) => new Set(items(p).map((i) => i.ex));

describe('conditions', () => {
  it('without conditions nothing changes', () => {
    const p = generatePlan(base);
    expect(p.swaps).toEqual([]);
    expect(p.health).toEqual([]);
    expect(exs(p).has('deadlift')).toBe(true);
  });

  it('low back pain: deadlift becomes a hip thrust, hinges and squats keep 2 RIR', () => {
    const p = generatePlan({ ...base, conditions: ['krzyz'] });
    expect(exs(p).has('deadlift')).toBe(false);
    expect(exs(p).has('hipthrust')).toBe(true);
    expect(p.swaps![0]).toMatchObject({ from: 'deadlift', to: 'hipthrust' });
    for (const i of items(p).filter((i) => i.ex === 'squat' || i.ex === 'hipthrust')) expect(i.rir).toBeGreaterThanOrEqual(2);
    expect(p.health!.join(' ')).toMatch(/3 na 10/);
  });

  it('takes the next replacement when the first is already chosen, or leaves the lift out', () => {
    expect(swapExercises(['deadlift', 'hipthrust'], ['krzyz']).list).toEqual(['rdl', 'hipthrust']);
    const r = swapExercises(['deadlift', 'hipthrust', 'rdl'], ['krzyz']);
    expect(r.list).toEqual(['hipthrust', 'rdl']);
    expect(r.swaps[0].to).toBeUndefined();
  });

  it('shoulder pain: no overhead press, pushes keep 2 RIR', () => {
    const p = generatePlan({ ...base, conditions: ['bark'] });
    expect(exs(p).has('ohp')).toBe(false);
    for (const i of items(p).filter((i) => i.ex === 'bench')) expect(i.rir).toBeGreaterThanOrEqual(2);
  });

  it('knee pain: bike for cardio, squat depth note, lunge for the Bulgarian split squat', () => {
    const p = generatePlan({ ...base, conditions: ['kolano'] });
    expect(exs(p).has('bulgarian')).toBe(false);
    expect(items(p).find((i) => i.ex === 'cardio')!.note).toMatch(/Rower/);
    expect(items(p).find((i) => i.ex === 'squat')!.note).toMatch(/Głębokość/);
  });

  it('hypertension: at most 80% of 1RM, 2 RIR, breathing note on main lifts', () => {
    const p = generatePlan({ ...base, conditions: ['nadcisnienie'] });
    const lifts = items(p).filter((i) => i.ex !== 'cardio');
    for (const i of lifts) {
      if (i.pct !== undefined) expect(i.pct).toBeLessThanOrEqual(80);
      if (i.rir !== undefined) expect(i.rir).toBeGreaterThanOrEqual(2);
    }
    expect(lifts.find((i) => i.ex === 'squat')!.note).toMatch(/oddech/);
    const sq = lifts.filter((i) => i.ex === 'squat').map((i) => i.kg!);
    expect(Math.max(...sq)).toBeLessThanOrEqual(96); // 80% of 120
  });

  it('pregnancy: no lying on the back, at most 70% and 3 RIR', () => {
    const ex: ExerciseId[] = ['squat', 'hipthrust', 'bench', 'row'];
    const p = generatePlan({ ...base, exercises: ex, conditions: ['ciaza'] });
    expect(exs(p).has('bench')).toBe(false);
    expect(exs(p).has('hipthrust')).toBe(false);
    expect(exs(p).has('pushup')).toBe(true);
    for (const i of items(p).filter((i) => i.ex !== 'cardio')) {
      if (i.pct !== undefined) expect(i.pct).toBeLessThanOrEqual(70);
      if (i.rir !== undefined) expect(i.rir).toBeGreaterThanOrEqual(3);
    }
  });
});
