// Four-week training block: three building weeks and a lighter one. Every choice follows docs/PLANY.md:
// - all seven movement patterns the athlete picked, each at least twice a week from 3 days up;
// - weekly hard sets per region capped by goal, at most 5 sets of one exercise in a session;
// - beginners keep the same reps and add load week to week; intermediates and up rotate heavy, medium
//   and light days (daily undulating periodization);
// - effort by RIR and by velocity loss, a velocity rule to adjust the day's load, rest times, a warm-up ramp;
// - cardio in zone 2 on the days without heavy legs, cycling suggested when the goal is muscle.
// Loads come from the estimated 1RM (bar speed) when there is one, else from the last load used,
// else the plan prescribes effort ("2 powtórzenia w zapasie") instead of kilograms.
import { EXERCISES, type Pattern } from '../engine/exercises';
import type { ExerciseId } from '../engine/types';
import { LIFTS, roundLoad, VL_STOP, type Goal } from '../engine/vbt';
import { rulesFor, swapExercises, type Condition, type Rules, type Swap } from './conditions';
import { tt, ttf } from '../i18n';

export type Level = 'pocz' | 'sredni' | 'zaaw';
export type Intensity = 'ciezki' | 'sredni' | 'lekki';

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
  /** Health conditions: swaps, effort limits and notes (src/plan/conditions.ts). */
  conditions?: Condition[];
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
  /** Rest between sets, s. */
  rest?: number;
  /** Warm-up sets before the working sets, as text. */
  warmup?: string;
  /** Heavy, medium or light day for this lift (undulating plans only). */
  intensity?: Intensity;
}

export interface PlanDay {
  week: number;
  day: number;
  date: number;
  title: string;
  /** Session type, e.g. "Dół", "Góra", "Całe ciało". */
  kind?: string;
  items: PlanItem[];
}

export interface TrainingPlan {
  createdAt: number;
  input: PlanInput;
  days: PlanDay[];
  /** Movement patterns with no exercise chosen, worth adding for balance. */
  missing?: Pattern[];
  /** Chosen exercises that did not fit: no free slot or over the weekly set cap. */
  dropped?: ExerciseId[];
  /** Hard sets per region in a regular (not lighter) week. */
  weekly?: Record<Region, number>;
  /** Lifts replaced or left out because of a health condition. */
  swaps?: Swap[];
  /** Condition notes shown once above the plan. */
  health?: string[];
}

export type Region = 'nogi' | 'pchanie' | 'ciagniecie';
export const REGION_NAME: Record<Region, string> = { nogi: tt('nogi i biodra'), pchanie: tt('wypychanie'), ciagniecie: tt('przyciąganie') };
const REGION: Record<Pattern, Region> = {
  squat: 'nogi', hinge: 'nogi', single: 'nogi', hpush: 'pchanie', vpush: 'pchanie', hpull: 'ciagniecie', vpull: 'ciagniecie',
};

export const GOAL_NAME: Record<Goal, string> = { sila: tt('Siła'), masa: tt('Masa mięśniowa'), technika: tt('Technika i sprawność') };
export const LEVEL_NAME: Record<Level, string> = { pocz: tt('Początkujący'), sredni: tt('Średniozaawansowany'), zaaw: tt('Zaawansowany') };
export const INTENSITY_NAME: Record<Intensity, string> = { ciezki: tt('dzień ciężki'), sredni: tt('dzień średni'), lekki: tt('dzień lekki') };

/** Weekdays (0 = Monday) for each number of training days: rest days spread out. */
const WEEKDAYS: Record<PlanInput['days'], number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5] };

type Slot = Pattern[];
interface Session { kind: string; slots: Slot[] }
/** Each slot lists patterns in order of preference: the first one the athlete has wins. */
const LOWER_A: Slot[] = [['squat', 'hinge'], ['hinge', 'single'], ['single']];
const LOWER_B: Slot[] = [['hinge', 'squat'], ['squat', 'single'], ['single']];
const UPPER_A: Slot[] = [['hpush', 'vpush'], ['hpull', 'vpull'], ['vpush', 'hpush'], ['vpull', 'hpull']];
const UPPER_B: Slot[] = [['vpush', 'hpush'], ['vpull', 'hpull'], ['hpush', 'vpush'], ['hpull', 'vpull']];
const FULL_A: Slot[] = [['squat', 'single', 'hinge'], ['hpush', 'vpush'], ['hpull', 'vpull'], ['hinge', 'single'], ['vpush', 'hpush']];
const FULL_B: Slot[] = [['hinge', 'squat', 'single'], ['vpush', 'hpush'], ['vpull', 'hpull'], ['single', 'squat'], ['hpull', 'vpull']];
const FULL_C: Slot[] = [['squat', 'single', 'hinge'], ['hpush', 'vpush'], ['vpull', 'hpull'], ['single', 'hinge'], ['vpush', 'hpush']];

const SPLITS: Record<PlanInput['days'], Session[]> = {
  2: [{ kind: tt('Całe ciało A'), slots: FULL_A }, { kind: tt('Całe ciało B'), slots: FULL_B }],
  3: [{ kind: tt('Całe ciało A'), slots: FULL_A }, { kind: tt('Całe ciało B'), slots: FULL_B }, { kind: tt('Całe ciało C'), slots: FULL_C }],
  4: [{ kind: tt('Dół'), slots: LOWER_A }, { kind: tt('Góra'), slots: UPPER_A }, { kind: tt('Dół'), slots: LOWER_B }, { kind: tt('Góra'), slots: UPPER_B }],
  5: [
    { kind: tt('Dół'), slots: LOWER_A }, { kind: tt('Góra'), slots: UPPER_A }, { kind: tt('Całe ciało'), slots: FULL_C },
    { kind: tt('Dół'), slots: LOWER_B }, { kind: tt('Góra'), slots: UPPER_B },
  ],
};

/** Reps, share of 1RM and RIR by goal and day type. Heavy is the beginner's single setting. */
const DOSE: Record<Goal, Record<Intensity, { reps: number; pct: number; sets: number }>> = {
  sila: { ciezki: { reps: 4, pct: 85, sets: 4 }, sredni: { reps: 6, pct: 77.5, sets: 3 }, lekki: { reps: 3, pct: 70, sets: 4 } },
  masa: { ciezki: { reps: 6, pct: 77.5, sets: 4 }, sredni: { reps: 8, pct: 72.5, sets: 3 }, lekki: { reps: 12, pct: 62.5, sets: 3 } },
  technika: { ciezki: { reps: 5, pct: 70, sets: 3 }, sredni: { reps: 6, pct: 65, sets: 3 }, lekki: { reps: 8, pct: 60, sets: 3 } },
};
/** What a beginner does every session: one setting, load added week to week. */
const LINEAR: Record<Goal, { reps: number; pct: number; sets: number }> = {
  sila: { reps: 5, pct: 77.5, sets: 3 },
  masa: { reps: 8, pct: 70, sets: 3 },
  technika: { reps: 6, pct: 62.5, sets: 3 },
};
const ACCESSORY: Record<Goal, { reps: number; sets: number }> = {
  sila: { reps: 8, sets: 3 },
  masa: { reps: 10, sets: 3 },
  technika: { reps: 8, sets: 2 },
};
/** Weekly hard sets per region in a regular week: the upper end of the evidence-based range by goal and level. */
const WEEKLY_CAP: Record<Goal, Record<Level, number>> = {
  sila: { pocz: 10, sredni: 12, zaaw: 14 },
  masa: { pocz: 12, sredni: 16, zaaw: 18 },
  technika: { pocz: 8, sredni: 10, zaaw: 12 },
};
const SESSION_CAP = 5;

/** Load and RIR through the block: weeks 1–3 build, week 4 is lighter (about a third fewer sets, −10% load, 4 RIR). */
const WEEK = [
  { pct: 0, rir: 1 },
  { pct: 2.5, rir: 0 },
  { pct: 5, rir: -1 },
  { pct: -10, rir: 0 },
];

/** Bodyweight lifts: dosed by reps and RIR, never by % of a maximum. */
const BODYWEIGHT = new Set<ExerciseId>(['pushup', 'pullup']);
const BODY_REPS: Record<Goal, number> = { sila: 6, masa: 10, technika: 8 };
const PULLUP_REPS: Record<Goal, number> = { sila: 5, masa: 8, technika: 6 };

const DUP_ORDER: Intensity[] = ['ciezki', 'lekki', 'sredni'];
/** When volume has to go, the last pattern in this list goes first: the big lifts are kept longest. */
const KEEP: Pattern[] = ['squat', 'hinge', 'hpush', 'hpull', 'vpush', 'vpull', 'single'];

function baseRir(goal: Goal, main: boolean): number {
  if (goal === 'technika') return 3;
  if (goal === 'sila') return 2;
  return main ? 2 : 1;
}

function warmupOf(kg: number | undefined, pct: number | undefined): string {
  if (!kg || !pct) return tt('Rozgrzewka: 2–3 serie z rosnącym ciężarem, 5 → 3 → 1 powtórzeń, bez zmęczenia.');
  const steps = [0.5, 0.7, 0.85].filter((f) => f * pct < pct - 4);
  const sets = steps.map((f, i) => `${roundLoad(kg * f)} kg × ${[5, 3, 1][i]}`);
  return ttf('Rozgrzewka: pusty gryf × 8, {0}.', sets.join(', '));
}

function restOf(goal: Goal, main: boolean): number {
  if (goal === 'sila') return main ? 180 : 120;
  if (goal === 'masa') return main ? 150 : 105;
  return 120;
}

interface Pick { ex: ExerciseId; main: boolean; intensity: Intensity }

function item(p: Pick, inp: PlanInput, w: number, sets: number, rules: Rules): PlanItem {
  const deload = w === 3;
  const beginner = inp.level === 'pocz';
  const goal = inp.goal;
  const out: PlanItem = { ex: p.ex, sets, reps: 0, vlStop: VL_STOP[goal], rest: restOf(goal, p.main) };
  if (!beginner && p.main && inp.goal !== 'technika') out.intensity = p.intensity;
  const pat = patternOf(p.ex);
  const floor = Math.max(rules.minRir, rules.minRirBy[pat] ?? 0);
  const rir = deload ? 4 : Math.max(floor, baseRir(goal, p.main) + WEEK[w].rir);
  if (goal === 'technika') out.note = tt('Tempo 3 s w dół, krótka pauza, płynnie w górę. Nagraj jedną serię.');
  // the general reminder (breathing, talk test) goes on main lifts only, so it is not on every line
  const health = [...(rules.notes[pat] ?? []), ...(p.main ? rules.every : [])];
  const withHealth = (o: PlanItem) => {
    if (health.length) o.note = [o.note, ...health].filter(Boolean).join(' ');
    return o;
  };

  if (BODYWEIGHT.has(p.ex)) {
    const base = p.ex === 'pullup' ? PULLUP_REPS[goal] : BODY_REPS[goal];
    out.reps = base + (!beginner && p.intensity === 'lekki' ? 2 : 0);
    out.rir = rir;
    if (p.ex === 'pullup') out.note = tt('Jeśli nie zrobisz tylu powtórzeń: guma oporowa albo powolne opuszczanie (3–5 s) z podskoku.');
    if (p.ex === 'pushup') out.note = tt('Za łatwe przy zapasie powtórzeń: nogi na podwyższeniu albo plecak z obciążeniem.');
    return withHealth(out);
  }
  const dose = p.main ? (beginner ? LINEAR[goal] : DOSE[goal][p.intensity]) : null;
  out.reps = dose ? dose.reps : ACCESSORY[goal].reps;
  // long sets of deadlifts wear the technique down first: keep them short even as accessory work
  if (p.ex === 'deadlift') out.reps = Math.min(out.reps, 5);
  const loadedByPct = !!dose && (p.ex in LIFTS || inp.e1rm[p.ex] !== undefined);
  // a condition caps the share of 1RM; the heavier the cap bites, the more reps in reserve it already leaves
  const pct = dose ? Math.min(rules.maxPct, dose.pct + WEEK[w].pct) : undefined;
  const e = inp.e1rm[p.ex];
  const last = inp.lastLoad[p.ex];
  if (dose && e) {
    out.pct = pct;
    out.kg = roundLoad((e * pct!) / 100);
    if (floor > 0) out.rir = rir;
  } else if (last) {
    out.kg = roundLoad(last * (1 + WEEK[w].pct / 100));
    out.rir = rir;
  } else {
    if (loadedByPct) out.pct = pct;
    out.rir = rir;
  }
  const L = LIFTS[p.ex];
  if (L && pct !== undefined) {
    const v = L.mvt + (100 - pct) * L.slope;
    out.v = [Math.max(L.mvt, +(v - 0.05).toFixed(2)), +(v + 0.05).toFixed(2)];
  }
  if (p.main) out.warmup = warmupOf(out.kg, pct);
  return withHealth(out);
}

const patternOf = (ex: ExerciseId) => EXERCISES[ex].pattern;

export function generatePlan(inp: PlanInput): TrainingPlan {
  const conds = inp.conditions ?? [];
  const rules = rulesFor(conds);
  const { list: chosen, swaps } = swapExercises(inp.exercises, conds);
  const byPattern = new Map<Pattern, ExerciseId[]>();
  for (const ex of chosen) {
    const p = patternOf(ex);
    byPattern.set(p, [...(byPattern.get(p) ?? []), ex]);
  }
  const used = new Map<Pattern, number>(); // rotation within a pattern across the week
  const seen = new Map<ExerciseId, number>(); // how many times a lift came up this week, for heavy/light/medium

  // 1. the week's sessions: which lifts, in which order, which is the day's main lift
  const sessions = SPLITS[inp.days].map((s) => {
    const picks: Pick[] = [];
    const patterns = new Set<Pattern>();
    for (const slot of s.slots) {
      const pat = slot.find((q) => byPattern.has(q) && !patterns.has(q) && !(q === 'hinge' && patterns.has('hinge')));
      if (!pat) continue;
      const list = byPattern.get(pat)!;
      const k = used.get(pat) ?? 0;
      let ex = list[k % list.length];
      // never two heavy hinges in one day (deadlift and RDL): take the other hinge or skip
      if (pat === 'hinge' && picks.some((x) => patternOf(x.ex) === 'hinge')) continue;
      if (picks.some((x) => x.ex === ex)) {
        const alt = list.find((y) => !picks.some((x) => x.ex === y));
        if (!alt) continue;
        ex = alt;
      }
      used.set(pat, k + 1);
      patterns.add(pat);
      const n = seen.get(ex) ?? 0;
      seen.set(ex, n + 1);
      // the first lift of each region in a session is a main one (squat or hinge, a press, a pull);
      // lower days have one main lift, the rest of the session is accessory work
      const main = !picks.some((x) => REGION[patternOf(x.ex)] === REGION[pat]);
      picks.push({ ex, main, intensity: DUP_ORDER[n % DUP_ORDER.length] });
    }
    return { kind: s.kind, picks };
  });

  // 2. sets: dose per lift, then trim accessories until each region fits the weekly cap
  const setsOf = (p: Pick) => {
    if (BODYWEIGHT.has(p.ex)) return p.main ? 4 : 3;
    if (!p.main) return ACCESSORY[inp.goal].sets;
    return inp.level === 'pocz' ? LINEAR[inp.goal].sets : DOSE[inp.goal][p.intensity].sets;
  };
  const sets = sessions.map((s) => s.picks.map((p) => Math.min(SESSION_CAP, setsOf(p) + (inp.level === 'zaaw' && p.main ? 1 : 0))));
  const cap = WEEKLY_CAP[inp.goal][inp.level];
  const total = (r: Region) => sessions.reduce((a, s, i) => a + s.picks.reduce((b, p, k) => b + (REGION[patternOf(p.ex)] === r ? sets[i][k] : 0), 0), 0);
  // over the cap: accessories go down to 2 sets, then whole accessories go (from the pattern trained most
  // often, so each keeps its two sessions), and only then main lifts lose sets, never below 3
  type Cell = { i: number; k: number; p: Pick };
  const freq = (pat: Pattern) => sessions.reduce((a, s, i) => a + s.picks.filter((p, k) => patternOf(p.ex) === pat && sets[i][k] > 0).length, 0);
  const cells = (r: Region): Cell[] => sessions.flatMap((s, i) => s.picks.map((p, k) => ({ i, k, p }))).filter((c) => REGION[patternOf(c.p.ex)] === r && sets[c.i][c.k] > 0);
  for (const r of ['nogi', 'pchanie', 'ciagniecie'] as Region[]) {
    let guard = 80;
    while (total(r) > cap && guard--) {
      const acc = cells(r).filter((c) => !c.p.main && sets[c.i][c.k] > 2).sort((x, y) => sets[y.i][y.k] - sets[x.i][x.k])[0];
      if (acc) { sets[acc.i][acc.k]--; continue; }
      const order = (x: Cell, y: Cell) =>
        KEEP.indexOf(patternOf(y.p.ex)) - KEEP.indexOf(patternOf(x.p.ex)) ||
        freq(patternOf(y.p.ex)) - freq(patternOf(x.p.ex)) ||
        sessions[y.i].picks.length - sessions[x.i].picks.length;
      // first only from patterns trained more than twice a week
      const spare = cells(r).filter((c) => !c.p.main && freq(patternOf(c.p.ex)) > 2).sort(order)[0];
      if (spare) { sets[spare.i][spare.k] = 0; continue; }
      const main = cells(r).filter((c) => c.p.main && sets[c.i][c.k] > 3).sort((x, y) => sets[y.i][y.k] - sets[x.i][x.k])[0];
      if (main) { sets[main.i][main.k]--; continue; }
      const any = cells(r).filter((c) => !c.p.main).sort(order)[0];
      if (any) { sets[any.i][any.k] = 0; continue; }
      break;
    }
  }
  const weekly = { nogi: total('nogi'), pchanie: total('pchanie'), ciagniecie: total('ciagniecie') };
  const kept = new Set(sessions.flatMap((s, i) => s.picks.filter((_, k) => sets[i][k] > 0).map((p) => p.ex)));
  const dropped = chosen.filter((e) => !kept.has(e));
  sessions.forEach((s, i) => {
    s.picks = s.picks.filter((_, k) => sets[i][k] > 0);
    sets[i] = sets[i].filter((n) => n > 0);
  });

  // 3. cardio: on the days without heavy legs (upper days first), zone 2
  const heavyLegs = (i: number) => sessions[i].picks.some((p) => p.main && REGION[patternOf(p.ex)] === 'nogi' && p.intensity === 'ciezki');
  const cardioDays = new Set<number>();
  if (inp.cardio) {
    const order = sessions.map((_, i) => i).sort((a, b) => Number(heavyLegs(a)) - Number(heavyLegs(b)));
    for (const i of order.slice(0, inp.days <= 3 ? 1 : 2)) cardioDays.add(i);
    if (inp.days === 3) cardioDays.add(order[1]);
  }

  const days: PlanDay[] = [];
  for (let w = 0; w < 4; w++) {
    WEEKDAYS[inp.days].forEach((wd, d) => {
      const s = sessions[d];
      const items: PlanItem[] = s.picks.map((p, k) => {
        const n = w === 3 ? Math.max(2, Math.round(sets[d][k] * 0.6)) : sets[d][k];
        return item(p, inp, w, n, rules);
      });
      if (cardioDays.has(d)) {
        items.push({
          ex: 'cardio',
          sets: 1,
          reps: 0,
          minutes: w === 3 ? 20 : 25 + 5 * Math.min(w, 2),
          note: rules.bike
            ? tt('Po treningu siłowym, spokojne tempo, w którym da się rozmawiać (strefa 2). Rower: mniej obciąża kolana niż bieganie.')
            : inp.goal === 'masa'
              ? tt('Po treningu siłowym, spokojne tempo, w którym da się rozmawiać (strefa 2). Najlepiej rower: mniej koliduje z przyrostem mięśni niż bieganie.')
              : tt('Po treningu siłowym, spokojne tempo, w którym da się rozmawiać (strefa 2).'),
        });
      }
      const lifts = s.picks.map((p) => EXERCISES[p.ex].name.toLowerCase());
      days.push({
        week: w + 1,
        day: d + 1,
        date: inp.start + (w * 7 + wd) * 864e5,
        title: lifts.length ? lifts.join(', ') : tt('Cardio'),
        kind: s.kind,
        items,
      });
    });
  }
  const all: Pattern[] = ['squat', 'hinge', 'single', 'hpush', 'vpush', 'hpull', 'vpull'];
  const missing = all.filter((p) => !byPattern.has(p));
  return { createdAt: Date.now(), input: inp, days, missing, weekly, dropped, swaps, health: rules.general };
}

/** How to adjust the day's load from the first rep's speed (shown once above the plan). */
export const AUTOREG =
  tt('Ciężar dnia: jeśli pierwsze powtórzenie jest szybsze niż górna granica docelowej prędkości, dodaj 2,5–5%. ') +
  tt('Jeśli wolniejsze niż dolna, odejmij 5%. Forma zmienia się z dnia na dzień i plan ma to uwzględniać.');

/** The evidence behind the plan, shown under "Dlaczego tak". */
export const SOURCES: { text: string; ref: string; doi: string }[] = [
  { text: tt('Więcej serii w tygodniu daje więcej mięśni i siły, ale z malejącym zyskiem.'), ref: tt('Pelland i in. 2026, Sports Med'), doi: '10.1007/s40279-025-02344-w' },
  { text: tt('Dokładanie serii w jednym treningu daje coraz mniej, więc objętość rozkładamy na dni.'), ref: tt('Remmert i in. 2026, Sports Med'), doi: '10.1007/s40279-026-02590-6' },
  { text: tt('Każdy wzorzec ruchu co najmniej 2× w tygodniu: siła rośnie z częstotliwością.'), ref: tt('Schoenfeld i in. 2019, J Sports Sci'), doi: '10.1080/02640414.2018.1555906' },
  { text: tt('Mięśnie rosną tym bardziej, im bliżej upadku kończysz serię; siła rośnie podobnie w szerokim zakresie RIR.'), ref: tt('Robinson i in. 2024, Sports Med'), doi: '10.1007/s40279-024-02069-2' },
  { text: tt('Spadek prędkości w serii mierzy zmęczenie; niższy próg dla siły, wyższy dla masy.'), ref: tt('Jukic i in. 2023, Sports Med'), doi: '10.1007/s40279-022-01754-4' },
  { text: tt('Dni ciężki, średni i lekki dają więcej siły u trenujących; u początkujących nie ma różnicy.'), ref: tt('Moesgaard i in. 2022, Sports Med'), doi: '10.1007/s40279-021-01636-1' },
  { text: tt('Dłuższe przerwy lekko sprzyjają masie mięśni nóg i rąk.'), ref: tt('Singer i in. 2024, Front Sports Act Living'), doi: '10.3389/fspor.2024.1429789' },
  { text: tt('Bieganie może hamować przyrost mięśni bardziej niż rower, dlatego przy celu „masa” polecamy rower.'), ref: tt('Lundberg i in. 2022, Sports Med'), doi: '10.1007/s40279-022-01688-x' },
];

/** Monday 00:00 of the week containing t (local time). */
export function mondayOf(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
