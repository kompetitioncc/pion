// Four-week training block: three building weeks and a lighter one.
// Loads come from the estimated 1RM (bar speed) when there is one, else from the last load used,
// else the plan prescribes effort ("2 powtórzenia w zapasie") instead of kilograms.
import { EXERCISES } from '../engine/exercises';
import type { ExerciseId } from '../engine/types';
import { LIFTS, roundLoad, VL_STOP, type Goal } from '../engine/vbt';

export type Level = 'pocz' | 'sredni' | 'zaaw';

export interface PlanInput {
  goal: Goal;
  days: 2 | 3 | 4 | 5;
  level: Level;
  exercises: ExerciseId[];
  cardio: boolean;
  e1rm: Partial<Record<ExerciseId, number>>;
  lastLoad: Partial<Record<ExerciseId, number>>;
  /** Monday of the first week, local midnight, ms. */
  start: number;
}

export interface PlanItem {
  ex: ExerciseId | 'cardio';
  sets: number;
  reps: number;
  pct?: number;
  kg?: number;
  rir?: number;
  /** Mean concentric velocity to aim for on the first reps, m/s. */
  v?: [number, number];
  vlStop?: number;
  minutes?: number;
  note?: string;
}

export interface PlanDay {
  week: number;
  day: number;
  date: number;
  title: string;
  items: PlanItem[];
}

export interface TrainingPlan {
  createdAt: number;
  input: PlanInput;
  days: PlanDay[];
}

export const GOAL_NAME: Record<Goal, string> = { sila: 'Siła', masa: 'Masa mięśniowa', technika: 'Technika i sprawność' };
export const LEVEL_NAME: Record<Level, string> = { pocz: 'Początkujący', sredni: 'Średniozaawansowany', zaaw: 'Zaawansowany' };

/** Weekdays (0 = Monday) for each number of training days: rest days spread out. */
const WEEKDAYS: Record<PlanInput['days'], number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5] };

const MAIN_LOWER: ExerciseId[] = ['squat', 'deadlift'];
const ASSIST_LOWER: ExerciseId[] = ['rdl', 'lunge'];
const UPPER: ExerciseId[] = ['ohp', 'pushup'];

const BASE = {
  sila: { sets: 4, reps: 5, assistReps: 6, pct: 80, bodyReps: 8 },
  masa: { sets: 3, reps: 8, assistReps: 10, pct: 70, bodyReps: 12 },
  technika: { sets: 3, reps: 6, assistReps: 8, pct: 62, bodyReps: 10 },
} as const;

/** Load and volume changes through the block; week 4 is the lighter one. */
const WEEK = [
  { pct: 0, sets: 0 },
  { pct: 2.5, sets: 0 },
  { pct: 5, sets: 0 },
  { pct: -10, sets: -1 },
];

function rotate<T>(list: T[], i: number): T | undefined {
  return list.length ? list[i % list.length] : undefined;
}

function item(ex: ExerciseId, main: boolean, inp: PlanInput, w: number): PlanItem {
  const b = BASE[inp.goal];
  const lvl = inp.level === 'pocz' ? -1 : inp.level === 'zaaw' ? 1 : 0;
  const sets = Math.max(2, b.sets + lvl + WEEK[w].sets - (main ? 0 : 1));
  const L = LIFTS[ex];
  const loaded = EXERCISES[ex].usesLoad;
  const reps = !loaded || ex === 'pushup' ? b.bodyReps : main ? b.reps : b.assistReps;
  const out: PlanItem = { ex, sets, reps, vlStop: VL_STOP[inp.goal] };
  if (inp.goal === 'technika') out.note = 'Tempo 3 s w dół, krótka pauza, płynnie w górę. Nagraj jedną serię.';
  if (!loaded || ex === 'pushup' || ex === 'lunge') {
    out.rir = w === 3 ? 4 : 2;
    return out;
  }
  const pct = b.pct - (main ? 0 : 5) + WEEK[w].pct;
  out.pct = pct;
  const e = inp.e1rm[ex];
  const last = inp.lastLoad[ex];
  if (e) out.kg = roundLoad((e * pct) / 100);
  else if (last) out.kg = roundLoad(last * (1 + WEEK[w].pct / 100));
  else out.rir = w === 3 ? 4 : 2;
  if (L) {
    const v = L.mvt + (100 - pct) * L.slope;
    out.v = [Math.max(L.mvt, v - 0.05), v + 0.05];
  }
  return out;
}

export function generatePlan(inp: PlanInput): TrainingPlan {
  const chosen = (list: ExerciseId[]) => list.filter((e) => inp.exercises.includes(e));
  const mains = chosen(MAIN_LOWER), assists = chosen(ASSIST_LOWER), uppers = chosen(UPPER);
  const days: PlanDay[] = [];
  for (let w = 0; w < 4; w++) {
    WEEKDAYS[inp.days].forEach((wd, d) => {
      const items: PlanItem[] = [];
      const main = rotate(mains, d);
      if (main) items.push(item(main, true, inp, w));
      // no hinge twice in one day: after deadlifts, lunges rather than RDLs
      let assist = rotate(assists, d);
      if (main === 'deadlift' && assist === 'rdl') assist = assists.find((a) => a !== 'rdl');
      if (assist) items.push(item(assist, !main, inp, w));
      const up = rotate(uppers, d);
      if (up) items.push(item(up, !main && !assist, inp, w));
      if (uppers.length > 1 && inp.days <= 2) items.push(item(rotate(uppers, d + 1)!, false, inp, w));
      if (inp.cardio && (d % 2 === 1 || inp.days === 2)) {
        items.push({
          ex: 'cardio',
          sets: 1,
          reps: 0,
          minutes: w === 3 ? 20 : 25 + 5 * Math.min(w, 2),
          note: 'Spokojne tempo, w którym da się rozmawiać (strefa 2).',
        });
      }
      const lifts = items.filter((x) => x.ex !== 'cardio').map((x) => EXERCISES[x.ex as ExerciseId].name.toLowerCase());
      days.push({
        week: w + 1,
        day: d + 1,
        date: inp.start + (w * 7 + wd) * 864e5,
        title: lifts.length ? lifts.join(', ') : 'Cardio',
        items,
      });
    });
  }
  return { createdAt: Date.now(), input: inp, days };
}

/** Monday 00:00 of the week containing t (local time). */
export function mondayOf(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
