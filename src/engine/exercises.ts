// Exercise definitions: what the primary movement signal is, where the rep turns,
// and the technique rules with their thresholds. Thresholds come from common
// coaching standards and are deliberately tolerant: a "warn" is a cue, not a fault.
import { angle, clamp, dist, incline, j, jm, js, lerp, mid, polar, sideOfLine } from './geometry';
import type { Ctx, ExerciseId, Half, Pose, Pt, Seg, Side, Status, View } from './types';
import { tt, ttf, DS } from '../i18n';

export type Window = 'all' | 'first' | 'second' | 'turn' | 'edges';
export type Agg = 'max' | 'min' | 'absmax' | 'median';

export interface RuleDef {
  id: string;
  name: string;
  views: View[];
  segs: Seg[];
  weight: number;
  /** Safe to grade while the rep is still in progress (worst-so-far measures). */
  live?: boolean;
  /** Informational: never lowers the score. */
  info?: boolean;
  /** Needs the fault in at least two reps (of 3+) before it counts: guards small, jittery landmarks. */
  persist?: boolean;
  window: Window;
  agg: Agg;
  /** Per-frame value. `ref` is the pose at the start of the rep. */
  measure?: (pose: Pose, ctx: Ctx, ref: Pose) => number | null;
  /** Rep-level value (tempo) instead of a per-frame one. */
  fromRep?: (r: { ecc: number; con: number }) => number;
  grade: (v: number) => Status;
  shown: (v: number) => string;
  note: (s: Status, v: number) => string;
}

export interface GhostDef {
  views: View[];
  build: (pose: Pose, ctx: Ctx, p: number) => Pt[][];
  /** Built from the ankle up, feet planted: drawn on a steady lower body (src/engine/ghostbody.ts). */
  planted?: boolean;
}

export interface ExerciseDef {
  id: ExerciseId;
  name: string;
  short: string;
  free: boolean;
  views: View[];
  camera: string;
  signal: (pose: Pose, ctx: Ctx) => number | null;
  signalName: string;
  start: number;
  turn: number;
  qualify: number;
  firstHalf: Half;
  load: (pose: Pose, ctx: Ctx) => Pt;
  loadName: string;
  /** Share of body mass that moves with the load point (for power). */
  bodyShare: number;
  usesLoad: boolean;
  labels: (pose: Pose, ctx: Ctx) => { at: Pt; text: string }[];
  rules: RuleDef[];
  ghost?: GhostDef;
  /** Which way the athlete faces, by sign (+ = image right), when the nose can't tell: lying, planks. */
  facingOf?: (pose: Pose, side: Side) => number;
  /** Scale reference in px when the legs stay bent: thigh + shin instead of hip–ankle. */
  legOf?: (pose: Pose, ctx: Ctx) => number;
  /** Movement pattern, for grouping and plans. */
  pattern: Pattern;
  /**
   * The bar hangs from straight arms in front of the shins, feet planted (deadlift, RDL): from the side the plate
   * hides the feet and hands while the bar is low, and both are put back where they must be (src/engine/ghostbody.ts).
   */
  hangingBar?: boolean;
}

export type Pattern = 'squat' | 'hinge' | 'single' | 'hpush' | 'vpush' | 'hpull' | 'vpull';
export const PATTERNS: Record<Pattern, string> = {
  squat: tt('Przysiad'),
  hinge: tt('Zawias biodrowy'),
  single: tt('Jednonóż'),
  hpush: tt('Wypychanie poziome'),
  vpush: tt('Wypychanie pionowe'),
  hpull: tt('Przyciąganie poziome'),
  vpull: tt('Przyciąganie pionowe'),
};

const lo = (g: number, w: number) => (v: number): Status => (v <= g ? 'good' : v <= w ? 'warn' : 'bad');
const hi = (g: number, w: number) => (v: number): Status => (v >= g ? 'good' : v >= w ? 'warn' : 'bad');
const deg = (v: number) => `${Math.round(v)}°`;
const sec = (v: number) => `${v.toFixed(1).replace('.', DS)} s`;
const pct = (v: number) => `${Math.round(v * 100)}%`;

const knee = (p: Pose, c: Ctx) => angle(js(p, 'hip', c), js(p, 'knee', c), js(p, 'ankle', c));
const hipA = (p: Pose, c: Ctx) => angle(js(p, 'shoulder', c), js(p, 'hip', c), js(p, 'knee', c));
const elbow = (p: Pose, c: Ctx) => angle(js(p, 'shoulder', c), js(p, 'elbow', c), js(p, 'wrist', c));
const elbowS = (p: Pose, s: 0 | 1) => angle(j(p, 'shoulder', s), j(p, 'elbow', s), j(p, 'wrist', s));
const kneeS = (p: Pose, s: 0 | 1) => angle(j(p, 'hip', s), j(p, 'knee', s), j(p, 'ankle', s));
const trunk = (p: Pose, c: Ctx) => incline(js(p, 'hip', c), js(p, 'shoulder', c), c.facing);
const shin = (p: Pose, c: Ctx) => incline(js(p, 'ankle', c), js(p, 'knee', c), c.facing);
const midfoot = (p: Pose, c: Ctx) => mid(js(p, 'heel', c), js(p, 'foot', c));
const armLen = (p: Pose, s: 0 | 1) =>
  dist(j(p, 'shoulder', s), j(p, 'elbow', s)) + dist(j(p, 'elbow', s), j(p, 'wrist', s));
const near = (p: Pose, c: Ctx, joint: 'hip' | 'knee' | 'elbow', dy = -18): Pt => {
  const q = js(p, joint, c);
  return { x: q.x - 26 * c.facing, y: q.y + dy };
};

const eccTempo = (g: number, w: number, what: string): RuleDef => ({
  id: 'tempo',
  name: tt('Kontrola opuszczania'),
  views: ['side', 'front', 'oblique'],
  segs: [],
  weight: 0.6,
  window: 'all',
  agg: 'max',
  fromRep: (r) => r.ecc,
  grade: hi(g, w),
  shown: sec,
  note: (s, v) =>
    s === 'good'
      ? ttf('Faza ekscentryczna {0}: {1} pod kontrolą.', sec(v), what)
      : ttf('Opuszczanie trwa {0}. Celuj w {1} lub dłużej: wolniejsza faza ekscentryczna daje więcej kontroli i bodźca.', sec(v), sec(g)),
});

/** Turn a list of [p, ...angles] keyframes into angles for progress p. */
/**
 * Reference pattern keyframes, [progress, shin, thigh, trunk(, neck)] in degrees from vertical toward
 * the facing direction. The ghost on the video is these angles on the athlete's own segment lengths;
 * tests/pattern.test.ts checks that a body moving exactly along them passes every rule of its lift.
 */
export const GHOST_KEYS = {
  squat: [[0, 0, 0, 4, 8], [0.5, 22, -55, 24, 30], [1, 36, -100, 42, 48]],
  // bar in front: knees travel further forward, the trunk stays far more upright
  frontsquat: [[0, 0, 0, 2, 6], [0.5, 24, -55, 14, 18], [1, 40, -100, 24, 28]],
  // bottom: shins near vertical, hips pushed back, trunk ~70° (hamstrings, not the knees, limit the range)
  rdl: [[0, 2, -2, 2], [1, 10, -32, 72]],
  // progress 0 = bar on the floor, 1 = standing tall
  deadlift: [[0, 14, -64, 58], [0.45, 4, -38, 46], [1, 2, -2, 2]],
} satisfies Record<string, number[][]>;

export function key(frames: number[][], p: number): number[] {
  const q = clamp(p, 0, 1);
  for (let i = 1; i < frames.length; i++) {
    if (q <= frames[i][0]) {
      const a = frames[i - 1], b = frames[i];
      const t = (q - a[0]) / (b[0] - a[0] || 1);
      return a.slice(1).map((v, k) => lerp(v, b[k + 1], t));
    }
  }
  return frames[frames.length - 1].slice(1);
}

/** Build a joint chain from an anchor using the athlete's own segment lengths. */
/**
 * Straight-arm angle (from vertical, toward facing) that puts the hands over the midfoot: in a hinge the
 * lats pull the bar back against the legs, so the arms tilt back as far as needed, never past 35°.
 */
export function armOver(shoulderX: number, targetX: number, armLen: number, facing: 1 | -1): number {
  const dx = ((targetX - shoulderX) * facing) / (armLen || 1);
  const back = Math.asin(Math.max(-1, Math.min(1, dx))) * (180 / Math.PI);
  return 180 - Math.max(-35, Math.min(35, back));
}

function chain(anchor: Pt, lens: number[], thetas: number[], facing: 1 | -1): Pt[] {
  const out = [anchor];
  let cur = anchor;
  thetas.forEach((t, i) => {
    cur = polar(cur, t, lens[i], facing);
    out.push(cur);
  });
  return out;
}

const squat: ExerciseDef = {
  id: 'squat',
  pattern: 'squat',
  name: tt('Przysiad'),
  short: tt('Przysiad ze sztangą, hantlami lub bez obciążenia'),
  free: true,
  views: ['side', 'front'],
  camera: tt('Telefon na wysokości bioder, 2,5–3 m z boku. Całe ciało w kadrze, łącznie ze stopami.'),
  signalName: tt('Wysokość bioder'),
  signal: (p, c) => {
    const h = c.view === 'side' ? js(p, 'hip', c) : jm(p, 'hip');
    const a = c.view === 'side' ? js(p, 'ankle', c) : jm(p, 'ankle');
    return c.legLen > 0 ? (a.y - h.y) / c.legLen : null;
  },
  start: 0.97,
  turn: 0.5,
  qualify: 0.4,
  firstHalf: 'ecc',
  load: (p, c) => (c.view === 'side' ? js(p, 'hip', c) : jm(p, 'hip')),
  loadName: tt('biodra'),
  bodyShare: 0.88,
  usesLoad: true,
  labels: (p, c) =>
    c.view === 'side'
      ? [
          { at: near(p, c, 'knee'), text: deg(knee(p, c)) },
          { at: near(p, c, 'hip'), text: deg(hipA(p, c)) },
        ]
      : [0, 1].map((s) => ({ at: { x: j(p, 'knee', s as 0 | 1).x, y: j(p, 'knee', s as 0 | 1).y - 22 }, text: deg(kneeS(p, s as 0 | 1)) })),
  rules: [
    {
      id: 'depth',
      name: tt('Głębokość'),
      views: ['side'],
      segs: ['thigh'],
      weight: 1.2,
      window: 'turn',
      agg: 'min',
      // thigh angle above horizontal: 0 = parallel, negative = hip below the knee
      measure: (p, c) => {
        const h = js(p, 'hip', c), k = js(p, 'knee', c);
        return Math.atan2(k.y - h.y, Math.abs(k.x - h.x) || 1e-6) * (180 / Math.PI);
      },
      grade: lo(4, 18),
      shown: (v) => (v > 0 ? ttf('udo {0} nad poziomem', deg(v)) : ttf('udo {0} pod poziomem', deg(-v))),
      note: (s, v) =>
        s === 'good'
          ? v <= 0
            ? tt('Biodra schodzą poniżej linii kolan: pełna głębokość.')
            : tt('Udo w poziomie: przysiad do równoległej.')
          : s === 'warn'
            ? ttf('Udo zatrzymuje się {0} nad poziomem. Zejdź kilka centymetrów niżej, jeśli mobilność pozwala.', deg(v))
            : ttf('Płytki przysiad: udo {0} nad poziomem. Zmniejsz ciężar i pracuj w pełnym zakresie.', deg(v)),
    },
    {
      id: 'depth-front',
      name: tt('Głębokość'),
      views: ['front', 'oblique'],
      segs: ['thigh'],
      weight: 1.2,
      window: 'turn',
      agg: 'min',
      measure: (p, c) => (jm(p, 'ankle').y - jm(p, 'hip').y) / c.legLen,
      grade: lo(0.6, 0.72),
      shown: (v) => ttf('biodra na {0} wysokości', pct(v)),
      note: (s) =>
        s === 'good'
          ? tt('Zejście na pełną głębokość.')
          : tt('Za płytko. Z tego ujęcia głębokość jest szacunkowa: dla pewności nagraj serię z boku.'),
    },
    {
      id: 'torso',
      name: tt('Tułów a piszczele'),
      views: ['side'],
      segs: ['trunk'],
      weight: 1,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p, c) => trunk(p, c) - shin(p, c),
      grade: lo(15, 26),
      shown: (v) => `+${Math.max(0, Math.round(v))}°`,
      note: (s, v) =>
        s === 'good'
          ? tt('Tułów i piszczele pracują niemal równolegle.')
          : ttf('Tułów pochyla się o {0}° bardziej niż piszczele: klatka opada. Napnij górę pleców i prowadź łokcie pod gryf. Przy przysiadzie z nisko położoną sztangą większy skłon jest naturalny.', Math.round(v)),
    },
    {
      id: 'heels',
      name: tt('Pięty na podłodze'),
      views: ['side'],
      segs: ['foot'],
      weight: 0.9,
      live: true,
      // judged at the bottom, where the ankle bends most, by the median: a real lift holds there,
      // while one blurred frame during a fast descent (or feet hidden behind gear) does not
      window: 'turn',
      agg: 'median',
      persist: true,
      // heel rise relative to the toes, in shin lengths, confirmed by the ankle. A real heel lift tips the foot over the toes;
      // when the model's whole foot drifts up (knees far forward, plates in the way) heel and toes move together.
      measure: (p, c, ref) => {
        if (js(p, 'heel', c).v < 0.5 || js(p, 'foot', c).v < 0.5) return null;
        const shinLen = dist(js(ref, 'knee', c), js(ref, 'ankle', c)) || 1;
        const heel = js(ref, 'heel', c).y - js(p, 'heel', c).y;
        const toe = js(ref, 'foot', c).y - js(p, 'foot', c).y;
        // the ankle sits above the heel and rises with it (~3/4 of the heel's rise) when the foot really
        // pivots on the toes; a heel point that jumps alone is landmark noise at the bottom of a deep squat
        const ankle = (js(ref, 'ankle', c).y - js(p, 'ankle', c).y) / 0.75;
        return Math.max(0, Math.min(heel, ankle) - Math.max(0, toe)) / shinLen;
      },
      // 8% of the shin is ~3 cm: below that a phone clip can't tell a lift from landmark jitter
      grade: lo(0.08, 0.14),
      shown: (v) => (v <= 0.08 ? tt('pięty na ziemi') : ttf('pięta w górę o {0} goleni', pct(v))),
      note: (s) =>
        s === 'good'
          ? tt('Ciężar na całej stopie, pięty zostają na ziemi.')
          : tt('Pięty odrywają się od podłogi. Przenieś ciężar na środek stopy; jeśli brakuje mobilności w stawie skokowym, podłóż niskie podkładki pod pięty.'),
    },
    {
      id: 'valgus',
      name: tt('Kolana nad stopami'),
      views: ['front'],
      segs: ['thigh', 'shin'],
      weight: 1.2,
      live: true,
      window: 'second',
      agg: 'min',
      measure: (p) => {
        const k = Math.abs(j(p, 'knee', 0).x - j(p, 'knee', 1).x);
        const a = Math.abs(j(p, 'ankle', 0).x - j(p, 'ankle', 1).x) || 1;
        return k / a;
      },
      grade: hi(0.9, 0.76),
      shown: (v) => ttf('rozstaw kolan {0} stóp', pct(v)),
      note: (s) =>
        s === 'good'
          ? tt('Kolana idą w linii stóp.')
          : tt('Kolana uciekają do środka przy wstawaniu (koślawienie). Myśl o „rozsuwaniu podłogi” stopami i wypychaniu kolan na zewnątrz.'),
    },
    {
      id: 'shift',
      name: tt('Symetria'),
      views: ['front'],
      segs: ['trunk'],
      weight: 0.8,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p) => {
        const hw = dist(j(p, 'hip', 0), j(p, 'hip', 1)) || 1;
        return Math.abs(jm(p, 'hip').x - jm(p, 'ankle').x) / hw;
      },
      grade: lo(0.16, 0.3),
      shown: (v) => ttf('przesunięcie {0} szer. bioder', pct(v)),
      note: (s) =>
        s === 'good'
          ? tt('Biodra zostają nad środkiem stóp.')
          : tt('Biodra uciekają w bok. Sprawdź, czy jedna strona nie przejmuje pracy; pomaga trening jednonóż.'),
    },
    eccTempo(0.8, 0.5, tt('zejście')),
  ],
  ghost: {
    planted: true,
    views: ['side'],
    build: (p, c, prog) => {
      const a = js(p, 'ankle', c), k = js(p, 'knee', c), h = js(p, 'hip', c), s = js(p, 'shoulder', c), e = js(p, 'ear', c);
      const th = key(GHOST_KEYS.squat, prog);
      return [chain(a, [dist(a, k), dist(k, h), dist(h, s), dist(s, e)], th, c.facing), [a, js(p, 'foot', c)]];
    },
  },
};

const rdl: ExerciseDef = {
  id: 'rdl',
  pattern: 'hinge',
  hangingBar: true,
  name: tt('Martwy ciąg rumuński'),
  short: tt('Zawias biodrowy ze sztangą lub hantlami'),
  free: false,
  views: ['side'],
  camera: tt('Kamera dokładnie z boku, na wysokości bioder. Widoczne stopy, kolana i głowa.'),
  signalName: tt('Kąt biodra'),
  signal: hipA,
  start: 172,
  turn: 95,
  qualify: 0.45,
  firstHalf: 'ecc',
  load: (p, c) => js(p, 'wrist', c),
  loadName: tt('ciężar (nadgarstki)'),
  bodyShare: 0.5,
  usesLoad: true,
  labels: (p, c) => [
    { at: near(p, c, 'hip'), text: deg(hipA(p, c)) },
    { at: near(p, c, 'knee'), text: deg(knee(p, c)) },
  ],
  rules: [
    {
      id: 'hinge',
      name: tt('Zakres zawiasu'),
      views: ['side'],
      segs: ['trunk'],
      weight: 1,
      window: 'turn',
      agg: 'min',
      measure: hipA,
      grade: lo(105, 125),
      shown: (v) => `biodro ${deg(v)}`,
      note: (s, v) =>
        s === 'good'
          ? ttf('Pełny zawias: biodro zgięte do {0}.', deg(v))
          : ttf('Krótki zakres (biodro {0}). Odsuń biodra dalej w tył; schodź tak nisko, jak pozwala napięcie z tyłu ud przy prostych plecach.', deg(v)),
    },
    {
      id: 'knees',
      name: tt('Ugięcie kolan'),
      views: ['side'],
      segs: ['thigh', 'shin'],
      weight: 1,
      window: 'turn',
      agg: 'min',
      measure: knee,
      grade: (v) => (v >= 138 && v <= 172 ? 'good' : v >= 124 && v <= 178 ? 'warn' : 'bad'),
      shown: (v) => `kolano ${deg(v)}`,
      note: (s, v) =>
        s === 'good'
          ? tt('Kolana lekko ugięte i stałe, praca idzie z bioder.')
          : v < 138
            ? ttf('Kolana zginają się do {0}: ruch zamienia się w przysiad. Ustaw lekkie ugięcie na starcie i nie zmieniaj go.', deg(v))
            : tt('Kolana całkowicie zablokowane. Zostaw lekkie ugięcie, żeby odciążyć tył kolan.'),
    },
    {
      id: 'path',
      name: tt('Ciężar przy nogach'),
      views: ['side'],
      segs: ['forearm', 'upperarm'],
      weight: 1,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p, c) => Math.abs(js(p, 'wrist', c).x - midfoot(p, c).x) / c.legLen,
      grade: lo(0.14, 0.24),
      shown: (v) => ttf('{0} dł. nogi od śródstopia', pct(v)),
      note: (s) =>
        s === 'good'
          ? tt('Ciężar jedzie blisko nóg, nad środkiem stopy.')
          : tt('Ciężar odjeżdża od nóg i obciąża dolny odcinek pleców. Ściągnij łopatki i „przeciągaj” gryf po udach.'),
    },
    {
      id: 'neck',
      name: tt('Głowa w linii'),
      views: ['side'],
      segs: ['head'],
      weight: 0.5,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p, c) => {
        const t = incline(js(p, 'hip', c), js(p, 'shoulder', c), c.facing);
        const h = incline(js(p, 'shoulder', c), js(p, 'ear', c), c.facing);
        return Math.max(0, t - h);
      },
      grade: lo(28, 42),
      shown: (v) => `odchylenie ${deg(v)}`,
      note: (s) =>
        s === 'good'
          ? tt('Szyja w przedłużeniu tułowia.')
          : tt('Głowa zadarta do lustra. Patrz w podłogę ok. 2 m przed sobą, broda lekko schowana.'),
    },
    {
      id: 'lockout',
      name: tt('Wyprost na górze'),
      views: ['side'],
      segs: ['trunk', 'thigh'],
      weight: 0.6,
      window: 'edges',
      agg: 'max',
      measure: hipA,
      grade: hi(164, 154),
      shown: (v) => `biodro ${deg(v)}`,
      note: (s) =>
        s === 'good'
          ? tt('Pełny wyprost bioder między powtórzeniami.')
          : tt('Biodra nie dochodzą do pełnego wyprostu. Na górze napnij pośladki, bez odchylania tułowia w tył.'),
    },
    eccTempo(1.2, 0.7, 'opuszczanie'),
  ],
  ghost: {
    planted: true,
    views: ['side'],
    build: (p, c, prog) => {
      const a = js(p, 'ankle', c), k = js(p, 'knee', c), h = js(p, 'hip', c), s = js(p, 'shoulder', c);
      const el = js(p, 'elbow', c), w = js(p, 'wrist', c), e = js(p, 'ear', c);
      const th = key(GHOST_KEYS.rdl, prog);
      const legs = chain(a, [dist(a, k), dist(k, h), dist(h, s)], th, c.facing);
      const sh = legs[3];
      const head = polar(sh, th[2] + 4, dist(s, e), c.facing);
      const up = dist(s, el), fore = dist(el, w);
      const tilt = armOver(sh.x, midfoot(p, c).x, up + fore, c.facing);
      const arm = chain(sh, [up, fore], [tilt, tilt], c.facing);
      return [legs, [sh, head], arm, [a, js(p, 'foot', c)]];
    },
  },
};

/** Height of the hands (the bar) above the ankle, in leg lengths: about 0.25 with the bar on the floor, 0.9 at lockout. */
const barHeight = (p: Pose, c: Ctx) => (c.legLen > 0 ? (js(p, 'ankle', c).y - js(p, 'wrist', c).y) / c.legLen : null);

const deadlift: ExerciseDef = {
  id: 'deadlift',
  pattern: 'hinge',
  hangingBar: true,
  name: tt('Martwy ciąg'),
  short: tt('Klasyczny, sztanga z podłogi'),
  free: false,
  views: ['side', 'oblique'],
  camera: tt('Kamera z boku, lekko z przodu (ok. 30–45°), żeby talerz nie zasłaniał nóg i rąk. Telefon na wysokości kolan, 3–4 m od sztangi, cała sylwetka z głową w kadrze.'),
  signalName: tt('Wysokość sztangi'),
  signal: barHeight,
  start: 0.25,
  turn: 0.88,
  qualify: 0.55,
  firstHalf: 'con',
  load: (p, c) => js(p, 'wrist', c),
  loadName: tt('sztanga (dłonie)'),
  bodyShare: 0.4,
  usesLoad: true,
  labels: (p, c) => [
    { at: near(p, c, 'hip'), text: deg(hipA(p, c)) },
    { at: near(p, c, 'knee'), text: deg(knee(p, c)) },
  ],
  rules: [
    {
      id: 'path',
      name: tt('Sztanga nad śródstopiem'),
      views: ['side'],
      segs: ['forearm', 'upperarm'],
      weight: 1,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p, c) => Math.abs(js(p, 'wrist', c).x - midfoot(p, c).x) / c.legLen,
      grade: lo(0.13, 0.22),
      shown: (v) => ttf('{0} dł. nogi od śródstopia', pct(v)),
      note: (s) =>
        s === 'good'
          ? tt('Sztanga jedzie pionowo, blisko nóg, nad środkiem stopy.')
          : tt('Sztanga odjeżdża od nóg. Przed ruchem „złam” gryf w dłoniach, ściągnij łopatki i prowadź sztangę po goleniach i udach.'),
    },
    {
      id: 'hips',
      name: tt('Biodra i klatka razem'),
      views: ['side', 'oblique'],
      segs: ['thigh', 'trunk'],
      weight: 0.9,
      window: 'first',
      agg: 'max',
      // from the floor to the knees the back angle should hold or rise; hips shooting up tip it towards horizontal
      measure: (p, c, ref) => {
        const bh = barHeight(p, c);
        if (bh === null || bh > 0.55) return null;
        return trunk(p, c) - trunk(ref, c);
      },
      grade: lo(5, 10),
      shown: (v) => ttf('plecy pochylone o {0}', deg(Math.max(0, v))),
      note: (s) =>
        s === 'good'
          ? tt('Biodra i klatka idą w górę razem, plecy trzymają kąt do kolan.')
          : tt('Biodra uciekają w górę szybciej niż klatka i ciąg przechodzi na plecy. Przed oderwaniem napnij najszersze i „pchaj podłogę” nogami.'),
    },
    {
      id: 'lockout',
      name: tt('Pełny wyprost'),
      views: ['side', 'oblique'],
      segs: ['trunk', 'thigh'],
      weight: 0.7,
      window: 'turn',
      agg: 'max',
      measure: hipA,
      grade: hi(166, 156),
      shown: (v) => `biodro ${deg(v)}`,
      note: (s) =>
        s === 'good'
          ? tt('Pełny wyprost bioder i kolan na górze.')
          : tt('Na górze brakuje wyprostu bioder. Dokończ ruch pośladkami, aż staniesz prosto.'),
    },
    {
      id: 'lean',
      name: tt('Bez odchylania na górze'),
      views: ['side'],
      segs: ['trunk'],
      weight: 0.6,
      window: 'turn',
      agg: 'min',
      measure: trunk,
      grade: (v) => (v >= -7 ? 'good' : v >= -15 ? 'warn' : 'bad'),
      shown: (v) => ttf('tułów {0} za pionem', deg(-Math.min(0, v))),
      note: (s) =>
        s === 'good'
          ? tt('Na górze stoisz prosto, bez przeprostu w lędźwiach.')
          : tt('Odchylasz się za pion na górze. Zatrzymaj ruch w pozycji stojącej, napinając pośladki i brzuch.'),
    },
    {
      id: 'neck',
      name: tt('Głowa w linii'),
      views: ['side'],
      segs: ['head'],
      weight: 0.4,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p, c) => Math.max(0, trunk(p, c) - incline(js(p, 'shoulder', c), js(p, 'ear', c), c.facing)),
      grade: lo(30, 45),
      shown: (v) => `odchylenie ${deg(v)}`,
      note: (s) =>
        s === 'good' ? tt('Szyja w przedłużeniu tułowia.') : tt('Głowa mocno zadarta. Wzrok w podłogę kilka metrów przed sobą.'),
    },
    eccTempo(0.9, 0.5, 'opuszczanie'),
  ],
  ghost: {
    planted: true,
    views: ['side', 'oblique'],
    build: (p, c, prog) => {
      const a = js(p, 'ankle', c), k = js(p, 'knee', c), h = js(p, 'hip', c), s = js(p, 'shoulder', c);
      const el = js(p, 'elbow', c), w = js(p, 'wrist', c), e = js(p, 'ear', c);
      const th = key(GHOST_KEYS.deadlift, prog);
      const legs = chain(a, [dist(a, k), dist(k, h), dist(h, s)], th, c.facing);
      const sh = legs[3];
      const head = polar(sh, th[2] + 4, dist(s, e), c.facing);
      const up = dist(s, el), fore = dist(el, w);
      const tilt = armOver(sh.x, midfoot(p, c).x, up + fore, c.facing);
      const arm = chain(sh, [up, fore], [tilt, tilt], c.facing);
      return [legs, [sh, head], arm, [a, js(p, 'foot', c)]];
    },
  },
};

const pushup: ExerciseDef = {
  id: 'pushup',
  pattern: 'hpush',
  facingOf: (p, s) => j(p, 'shoulder', s).x - j(p, 'ankle', s).x,
  name: tt('Pompka'),
  short: tt('Klasyczna pompka na dłoniach'),
  free: true,
  views: ['side'],
  camera: tt('Telefon na podłodze, 2 m z boku. Widoczne całe ciało od dłoni do stóp.'),
  signalName: tt('Kąt łokcia'),
  signal: elbow,
  start: 165,
  turn: 85,
  qualify: 0.45,
  firstHalf: 'ecc',
  load: (p, c) => js(p, 'shoulder', c),
  loadName: tt('barki'),
  bodyShare: 0.64,
  usesLoad: false,
  labels: (p, c) => [
    { at: near(p, c, 'elbow', -22), text: deg(elbow(p, c)) },
    { at: near(p, c, 'hip', -24), text: deg(angle(js(p, 'shoulder', c), js(p, 'hip', c), js(p, 'ankle', c))) },
  ],
  rules: [
    {
      id: 'depth',
      name: tt('Głębokość'),
      views: ['side'],
      segs: ['upperarm', 'forearm'],
      weight: 1.2,
      window: 'turn',
      agg: 'min',
      measure: elbow,
      grade: lo(92, 110),
      shown: (v) => ttf('łokieć {0}', deg(v)),
      note: (s, v) =>
        s === 'good'
          ? ttf('Klatka schodzi nisko, łokieć {0}.', deg(v))
          : ttf('Łokieć zgina się tylko do {0}. Schodź, aż klatka będzie kilka centymetrów nad podłogą; jeśli brakuje siły, oprzyj dłonie wyżej.', deg(v)),
    },
    {
      id: 'line',
      name: tt('Linia ciała'),
      views: ['side'],
      segs: ['trunk', 'thigh'],
      weight: 1.2,
      live: true,
      window: 'all',
      agg: 'absmax',
      measure: (p, c) => {
        const sh = js(p, 'shoulder', c), hp = js(p, 'hip', c), an = js(p, 'ankle', c);
        const dev = 180 - angle(sh, hp, an);
        return sideOfLine(sh, an, hp) > 0 ? dev : -dev;
      },
      grade: (v) => lo(10, 18)(Math.abs(v)),
      shown: (v) => `${v > 0 ? tt('opad') : tt('uniesienie')} ${deg(Math.abs(v))}`,
      note: (s, v) =>
        s === 'good'
          ? tt('Ciało w jednej linii od barków do kostek.')
          : v > 0
            ? ttf('Biodra opadają ({0} od linii). Napnij brzuch i pośladki, jakbyś trzymał deskę.', deg(Math.abs(v)))
            : ttf('Biodra za wysoko ({0} od linii). Opuść je do linii barków i kostek.', deg(Math.abs(v))),
    },
    {
      id: 'lockout',
      name: tt('Wyprost na górze'),
      views: ['side'],
      segs: ['upperarm', 'forearm'],
      weight: 0.6,
      window: 'edges',
      agg: 'max',
      measure: elbow,
      grade: hi(158, 146),
      shown: (v) => ttf('łokieć {0}', deg(v)),
      note: (s) =>
        s === 'good' ? tt('Pełny wyprost rąk w każdym powtórzeniu.') : tt('Ręce nie prostują się do końca. Dokończ każde powtórzenie na górze.'),
    },
    eccTempo(0.8, 0.5, 'opuszczanie'),
  ],
  ghost: {
    views: ['side'],
    build: (p, c, prog) => {
      const a = js(p, 'ankle', c), k = js(p, 'knee', c), h = js(p, 'hip', c), s = js(p, 'shoulder', c);
      const el = js(p, 'elbow', c), w = js(p, 'wrist', c);
      const body = incline(a, s, c.facing);
      const legs = chain(a, [dist(a, k), dist(k, h), dist(h, s)], [body, body, body], c.facing);
      const e = lerp(168, 85, clamp(prog, 0, 1));
      const arm = chain(legs[3], [dist(s, el), dist(el, w)], [-e, 180], c.facing);
      return [legs, arm];
    },
  },
};

const ohpArm = (p: Pose, s: 0 | 1) => {
  const len = armLen(p, s) || 1;
  return (j(p, 'shoulder', s).y - j(p, 'wrist', s).y) / len;
};

const ohp: ExerciseDef = {
  id: 'ohp',
  pattern: 'vpush',
  name: tt('Wyciskanie nad głowę'),
  short: tt('Stojąc, sztanga lub hantle'),
  free: false,
  views: ['front', 'side'],
  camera: tt('Najlepiej dwa nagrania: z przodu (symetria rąk) i z boku (tułów, tor ciężaru). Kamera na wysokości klatki.'),
  signalName: tt('Wysokość dłoni'),
  signal: (p, c) => (c.view === 'side' ? ohpArm(p, c.side) : (ohpArm(p, 0) + ohpArm(p, 1)) / 2),
  start: 0.12,
  turn: 0.9,
  qualify: 0.55,
  firstHalf: 'con',
  load: (p, c) => (c.view === 'side' ? js(p, 'wrist', c) : jm(p, 'wrist')),
  loadName: tt('ciężar (dłonie)'),
  bodyShare: 0.1,
  usesLoad: true,
  labels: (p, c) =>
    c.view === 'side'
      ? [{ at: near(p, c, 'elbow', -22), text: deg(elbow(p, c)) }]
      : [0, 1].map((s) => {
          const e = j(p, 'elbow', s as 0 | 1);
          return { at: { x: e.x + (s ? 30 : -30) * (j(p, 'shoulder', 1).x > j(p, 'shoulder', 0).x ? 1 : -1), y: e.y }, text: deg(elbowS(p, s as 0 | 1)) };
        }),
  rules: [
    {
      id: 'lockout',
      name: tt('Wyprost łokci'),
      views: ['front', 'side', 'oblique'],
      segs: ['upperarm', 'forearm'],
      weight: 1,
      window: 'turn',
      agg: 'max',
      measure: (p, c) => (c.view === 'side' ? elbow(p, c) : Math.min(elbowS(p, 0), elbowS(p, 1))),
      grade: hi(160, 146),
      shown: (v) => ttf('łokieć {0}', deg(v)),
      note: (s, v) =>
        s === 'good'
          ? tt('Pełny wyprost nad głową.')
          : ttf('Ręce zatrzymują się przy {0}. Dociśnij ciężar do pełnego wyprostu, głowa „przechodzi” pod ramionami.', deg(v)),
    },
    {
      id: 'symmetry',
      name: tt('Symetria rąk'),
      views: ['front'],
      segs: ['upperarm', 'forearm'],
      weight: 0.9,
      window: 'turn',
      agg: 'max',
      measure: (p) => Math.abs(elbowS(p, 0) - elbowS(p, 1)),
      grade: lo(8, 15),
      shown: (v) => ttf('różnica {0}', deg(v)),
      note: (s, v) =>
        s === 'good'
          ? tt('Obie ręce prostują się tak samo.')
          : ttf('Różnica wyprostu łokci między stronami: {0}. Jedna ręka kończy ruch wcześniej; sprawdź, czy ciężar nie przechyla się na mocniejszą stronę.', deg(v)),
    },
    {
      id: 'forearm',
      name: tt('Przedramiona w pionie'),
      views: ['front'],
      segs: ['forearm'],
      weight: 1,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p) =>
        Math.max(
          ...([0, 1] as const).map((s) => {
            const el = j(p, 'elbow', s), w = j(p, 'wrist', s);
            if (w.y > el.y) return 0;
            return Math.abs(incline(el, w, 1));
          }),
        ),
      grade: lo(15, 25),
      shown: (v) => `odchylenie ${deg(v)}`,
      note: (s, v) =>
        s === 'good'
          ? tt('Przedramiona pionowo pod ciężarem przez cały ruch.')
          : ttf('Przedramiona odchylają się o {0} od pionu. Trzymaj nadgarstki dokładnie nad łokciami, wtedy siła idzie prosto w górę.', deg(v)),
    },
    {
      id: 'variant',
      name: tt('Wariant dolnej pozycji'),
      views: ['front'],
      segs: [],
      weight: 0,
      info: true,
      window: 'edges',
      agg: 'max',
      measure: (p) => {
        const ua = (dist(j(p, 'shoulder', 0), j(p, 'elbow', 0)) + dist(j(p, 'shoulder', 1), j(p, 'elbow', 1))) / 2 || 1;
        return (jm(p, 'elbow').y - jm(p, 'shoulder').y) / ua;
      },
      grade: () => 'good',
      shown: (v) => (v > 0.35 ? tt('łokcie poniżej barków') : tt('łokcie na wysokości barków')),
      note: (_s, v) =>
        v > 0.35
          ? tt('Głęboki wariant: łokcie schodzą poniżej barków. To poprawna odmiana, większy zakres dla barków.')
          : tt('Krótszy wariant: łokcie zatrzymują się na wysokości barków. To poprawna odmiana, mniej obciąża stawy barkowe.'),
    },
    {
      id: 'lean',
      name: tt('Tułów stabilny'),
      views: ['side'],
      segs: ['trunk'],
      weight: 1.1,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p, c) => Math.max(0, -trunk(p, c)),
      grade: lo(8, 15),
      shown: (v) => `odchylenie ${deg(v)}`,
      note: (s, v) =>
        s === 'good'
          ? tt('Tułów pionowo, bez nadmiernego wygięcia w lędźwiach.')
          : ttf('Tułów odchyla się w tył o {0}, lędźwie przejmują pracę. Napnij pośladki i brzuch, żebra w dół.', deg(v)),
    },
    {
      id: 'path',
      name: tt('Tor nad środkiem stopy'),
      views: ['side'],
      segs: ['forearm'],
      weight: 0.8,
      window: 'turn',
      agg: 'max',
      measure: (p, c) => Math.abs(js(p, 'wrist', c).x - midfoot(p, c).x) / (armLen(p, c.side) || 1),
      grade: lo(0.2, 0.34),
      shown: (v) => ttf('{0} dł. ręki od pionu', pct(v)),
      note: (s) =>
        s === 'good'
          ? tt('Na górze ciężar stoi nad środkiem stopy.')
          : tt('Na górze ciężar jest przed linią środka stopy. Przesuń go nad głowę, w linię barków i bioder.'),
    },
    {
      id: 'legs',
      name: tt('Bez pomocy nóg'),
      views: ['front', 'side', 'oblique'],
      segs: ['thigh', 'shin'],
      weight: 0.7,
      live: true,
      window: 'all',
      agg: 'min',
      measure: (p, c) => (c.view === 'side' ? knee(p, c) : Math.min(kneeS(p, 0), kneeS(p, 1))),
      grade: hi(162, 150),
      shown: (v) => `kolano ${deg(v)}`,
      note: (s) =>
        s === 'good'
          ? tt('Nogi proste, pracują tylko ręce i barki.')
          : tt('Kolana się uginają, nogi pomagają wypchnąć ciężar (push press). Jeśli to ma być ścisłe wyciskanie, zablokuj kolana.'),
    },
    eccTempo(1.2, 0.8, tt('opuszczanie ciężaru')),
  ],
  ghost: {
    views: ['front'],
    build: (p, _c, prog) =>
      ([0, 1] as const).map((s) => {
        const sh = j(p, 'shoulder', s), el = j(p, 'elbow', s), w = j(p, 'wrist', s);
        const out: 1 | -1 = sh.x < j(p, 'shoulder', s ? 0 : 1).x ? -1 : 1;
        const th = key([[0, 125, 0], [1, 12, 4]], prog);
        return chain(sh, [dist(sh, el), dist(el, w)], th, out);
      }),
  },
};

const frontKnee = (p: Pose): 0 | 1 => (kneeS(p, 0) <= kneeS(p, 1) ? 0 : 1);

const lunge: ExerciseDef = {
  id: 'lunge',
  pattern: 'single',
  name: tt('Wykrok'),
  short: tt('Wykrok w przód, w tył lub w miejscu'),
  free: false,
  views: ['side', 'front'],
  camera: tt('Kamera z boku, na wysokości bioder, tak by obie nogi były widoczne w kroku.'),
  signalName: tt('Kąt przedniego kolana'),
  signal: (p) => Math.min(kneeS(p, 0), kneeS(p, 1)),
  start: 168,
  turn: 92,
  qualify: 0.45,
  firstHalf: 'ecc',
  load: (p) => jm(p, 'hip'),
  loadName: tt('biodra'),
  bodyShare: 0.88,
  usesLoad: true,
  labels: (p) => {
    const s = frontKnee(p);
    const k = j(p, 'knee', s);
    return [{ at: { x: k.x, y: k.y - 24 }, text: deg(kneeS(p, s)) }];
  },
  rules: [
    {
      id: 'depth',
      name: tt('Głębokość'),
      views: ['side', 'front', 'oblique'],
      segs: ['thigh', 'shin'],
      weight: 1.1,
      window: 'turn',
      agg: 'min',
      measure: (p) => Math.min(kneeS(p, 0), kneeS(p, 1)),
      grade: lo(100, 116),
      shown: (v) => ttf('przednie kolano {0}', deg(v)),
      note: (s, v) =>
        s === 'good'
          ? ttf('Pełne zejście, przednie kolano {0}.', deg(v))
          : ttf('Przednie kolano zgina się tylko do {0}. Opuść tylne kolano niemal do podłogi.', deg(v)),
    },
    {
      id: 'torso',
      name: tt('Tułów w pionie'),
      views: ['side'],
      segs: ['trunk'],
      weight: 0.9,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p, c) => Math.abs(incline(jm(p, 'hip'), jm(p, 'shoulder'), c.facing)),
      grade: lo(15, 26),
      shown: (v) => `pochylenie ${deg(v)}`,
      note: (s, v) =>
        s === 'good'
          ? tt('Tułów prosto nad biodrami.')
          : ttf('Tułów pochyla się o {0}. Jeśli to nie jest celowy wariant na pośladki, trzymaj klatkę wysoko i schodź pionowo w dół.', deg(v)),
    },
    {
      id: 'knee-track',
      name: tt('Kolano nad stopą'),
      views: ['front'],
      segs: ['thigh', 'shin'],
      weight: 1,
      live: true,
      window: 'second',
      agg: 'max',
      measure: (p) => {
        const s = frontKnee(p);
        const hw = dist(j(p, 'hip', 0), j(p, 'hip', 1)) || 1;
        return Math.abs(j(p, 'knee', s).x - j(p, 'ankle', s).x) / hw;
      },
      grade: lo(0.22, 0.36),
      shown: (v) => ttf('{0} szer. bioder', pct(v)),
      note: (s) =>
        s === 'good' ? tt('Przednie kolano prowadzone nad stopą.') : tt('Przednie kolano ucieka w bok. Prowadź je w linii drugiego palca stopy.'),
    },
    eccTempo(0.8, 0.5, tt('zejście')),
  ],
};

/** Thigh + shin, independent of the knee angle: the scale for lifts done with bent legs. */
const legSegs = (p: Pose, c: Ctx) => dist(js(p, 'hip', c), js(p, 'knee', c)) + dist(js(p, 'knee', c), js(p, 'ankle', c));
/** Upper arm from vertical toward facing: 90 = horizontal forward. */
const upperArm = (p: Pose, c: Ctx) => incline(js(p, 'shoulder', c), js(p, 'elbow', c), c.facing);

const frontsquat: ExerciseDef = {
  ...squat,
  id: 'frontsquat',
  pattern: 'squat',
  name: tt('Przysiad przedni'),
  short: tt('Sztanga z przodu, na barkach'),
  free: false,
  camera: tt('Telefon na wysokości bioder, 2,5–3 m z boku. Całe ciało w kadrze, łokcie widoczne.'),
  rules: [
    ...squat.rules.filter((r) => r.id !== 'torso'),
    {
      id: 'torso',
      name: tt('Tułów pionowo'),
      views: ['side'],
      segs: ['trunk'],
      weight: 1,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p, c) => trunk(p, c) - shin(p, c),
      grade: lo(8, 18),
      shown: (v) => `+${Math.max(0, Math.round(v))}°`,
      note: (s, v) =>
        s === 'good'
          ? tt('Tułów stoi wyżej niż piszczele: sztanga zostaje nad środkiem stopy.')
          : ttf('Tułów pochyla się o {0}° bardziej niż piszczele i sztanga zaczyna zjeżdżać z barków. Prowadź łokcie w górę i do przodu, kolana wypychaj nad palce.', Math.round(v)),
    },
    {
      id: 'elbows',
      name: tt('Łokcie wysoko'),
      views: ['side'],
      segs: ['upperarm'],
      weight: 0.9,
      live: true,
      window: 'second',
      agg: 'min',
      measure: upperArm,
      grade: hi(60, 45),
      shown: (v) => ttf('ramię {0} pod poziomem', deg(Math.max(0, 90 - v))),
      note: (s, v) =>
        s === 'good'
          ? tt('Łokcie wysoko przez całe wstawanie, sztanga leży na barkach.')
          : ttf('Łokcie opadają (ramię {0} pod poziomem), góra pleców się zaokrągla. Na wyjściu z dołu myśl „łokcie do sufitu”.', deg(Math.max(0, 90 - v))),
    },
  ],
  ghost: {
    planted: true,
    views: ['side'],
    build: (p, c, prog) => {
      const a = js(p, 'ankle', c), k = js(p, 'knee', c), h = js(p, 'hip', c), s = js(p, 'shoulder', c), e = js(p, 'ear', c);
      const th = key(GHOST_KEYS.frontsquat, prog);
      return [chain(a, [dist(a, k), dist(k, h), dist(h, s), dist(s, e)], th, c.facing), [a, js(p, 'foot', c)]];
    },
  },
};

/** The leg in front is the one whose ankle is lower: the rear foot rests on the bench. */
const frontLeg = (p: Pose): 0 | 1 => (j(p, 'ankle', 0).y >= j(p, 'ankle', 1).y ? 0 : 1);

const bulgarian: ExerciseDef = {
  ...lunge,
  id: 'bulgarian',
  pattern: 'single',
  name: tt('Przysiad bułgarski'),
  short: tt('Tylna stopa na ławce, hantle lub bez'),
  free: false,
  camera: tt('Kamera z boku, na wysokości bioder, 2,5 m. W kadrze ławka i obie stopy.'),
  signalName: tt('Kąt przedniego kolana'),
  signal: (p) => kneeS(p, frontLeg(p)),
  start: 165,
  turn: 95,
  legOf: legSegs,
  labels: (p) => {
    const s = frontLeg(p);
    const k = j(p, 'knee', s);
    return [{ at: { x: k.x, y: k.y - 24 }, text: deg(kneeS(p, s)) }];
  },
  rules: [
    {
      id: 'depth',
      name: tt('Głębokość'),
      views: ['side', 'front', 'oblique'],
      segs: ['thigh', 'shin'],
      weight: 1.1,
      window: 'turn',
      agg: 'min',
      measure: (p) => kneeS(p, frontLeg(p)),
      grade: lo(100, 116),
      shown: (v) => ttf('przednie kolano {0}', deg(v)),
      note: (s, v) =>
        s === 'good'
          ? ttf('Pełne zejście, przednie kolano {0}.', deg(v))
          : ttf('Przednie kolano zgina się tylko do {0}. Schodź, aż udo będzie w poziomie; jeśli tylne biodro to blokuje, obniż ławkę.', deg(v)),
    },
    {
      id: 'torso',
      name: tt('Pochylenie tułowia'),
      views: ['side'],
      segs: ['trunk'],
      weight: 0.7,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p, c) => Math.abs(incline(jm(p, 'hip'), jm(p, 'shoulder'), c.facing)),
      grade: lo(30, 42),
      shown: (v) => `pochylenie ${deg(v)}`,
      note: (s, v) =>
        s === 'good'
          ? tt('Tułów lekko pochylony nad przednią nogą: tak ma być.')
          : ttf('Tułów pochyla się o {0}. Niewielki skłon przenosi pracę na pośladek, ale tak duży zabiera równowagę. Stań dalej od ławki i trzymaj klatkę wyżej.', deg(v)),
    },
    {
      id: 'knee-track',
      name: tt('Kolano nad stopą'),
      views: ['front'],
      segs: ['thigh', 'shin'],
      weight: 1,
      live: true,
      window: 'second',
      agg: 'max',
      measure: (p) => {
        const s = frontLeg(p);
        const hw = dist(j(p, 'hip', 0), j(p, 'hip', 1)) || 1;
        return Math.abs(j(p, 'knee', s).x - j(p, 'ankle', s).x) / hw;
      },
      grade: lo(0.22, 0.36),
      shown: (v) => ttf('{0} szer. bioder', pct(v)),
      note: (s) =>
        s === 'good' ? tt('Przednie kolano prowadzone nad stopą.') : tt('Przednie kolano ucieka do środka. Prowadź je w linii drugiego palca stopy.'),
    },
    eccTempo(1, 0.6, tt('zejście')),
  ],
};

/** Hands above the shoulder in arm lengths: 1 = arms straight up (bench lockout, pull-up hang). */
const handsUp = (p: Pose, s: 0 | 1) => (j(p, 'shoulder', s).y - j(p, 'wrist', s).y) / (armLen(p, s) || 1);

const bench: ExerciseDef = {
  id: 'bench',
  pattern: 'hpush',
  name: tt('Wyciskanie leżąc'),
  short: tt('Sztanga na ławce płaskiej'),
  free: false,
  views: ['side'],
  camera: tt('Kamera dokładnie z boku ławki, na jej wysokości, 2–2,5 m. W kadrze dłonie na gryfie, biodra i stopy.'),
  signalName: tt('Wysokość sztangi'),
  signal: (p, c) => handsUp(p, c.side),
  start: 0.88,
  turn: 0.22,
  qualify: 0.5,
  firstHalf: 'ecc',
  // head direction: the shoulders lie past the hips
  facingOf: (p, s) => j(p, 'shoulder', s).x - j(p, 'hip', s).x,
  legOf: legSegs,
  load: (p, c) => js(p, 'wrist', c),
  loadName: tt('sztanga (dłonie)'),
  bodyShare: 0,
  usesLoad: true,
  labels: (p, c) => [{ at: near(p, c, 'elbow', 30), text: deg(elbow(p, c)) }],
  rules: [
    {
      id: 'depth',
      name: tt('Do klatki'),
      views: ['side'],
      segs: ['upperarm', 'forearm'],
      weight: 1.2,
      window: 'turn',
      agg: 'min',
      measure: (p, c) => handsUp(p, c.side),
      grade: lo(0.3, 0.42),
      shown: (v) => ttf('{0} dł. ręki nad barkiem', pct(v)),
      note: (s) =>
        s === 'good'
          ? tt('Sztanga schodzi do klatki w każdym powtórzeniu.')
          : tt('Sztanga zatrzymuje się nad klatką. Opuszczaj ją do dolnej części mostka; krótszy zakres to mniej pracy dla klatki.'),
    },
    {
      id: 'lockout',
      name: tt('Wyprost na górze'),
      views: ['side'],
      segs: ['upperarm', 'forearm'],
      weight: 0.6,
      window: 'edges',
      agg: 'max',
      measure: elbow,
      grade: hi(160, 148),
      shown: (v) => ttf('łokieć {0}', deg(v)),
      note: (s) =>
        s === 'good' ? tt('Pełny wyprost łokci między powtórzeniami.') : tt('Łokcie nie prostują się do końca. Dociśnij sztangę do pełnego wyprostu.'),
    },
    {
      id: 'forearm',
      name: tt('Przedramię w pionie'),
      views: ['side'],
      segs: ['forearm'],
      weight: 1,
      window: 'turn',
      agg: 'max',
      measure: (p, c) => Math.abs(incline(js(p, 'elbow', c), js(p, 'wrist', c), c.facing)),
      grade: lo(15, 25),
      shown: (v) => `odchylenie ${deg(v)}`,
      note: (s) =>
        s === 'good'
          ? tt('Na dole przedramię stoi pionowo pod sztangą: siła idzie prosto w górę.')
          : tt('Na dole przedramię jest pochylone: sztanga dotyka klatki za wysoko albo za nisko względem łokci. Szukaj miejsca, w którym nadgarstek jest dokładnie nad łokciem.'),
    },
    {
      id: 'path',
      name: tt('Sztanga nad barkiem'),
      views: ['side'],
      segs: ['forearm'],
      weight: 0.6,
      // at lockout: the closest the bar comes to the shoulder while the arms are (nearly) straight
      window: 'edges',
      agg: 'min',
      measure: (p, c) => Math.abs(js(p, 'wrist', c).x - js(p, 'shoulder', c).x) / (armLen(p, c.side) || 1),
      grade: lo(0.14, 0.24),
      shown: (v) => ttf('{0} dł. ręki od barku', pct(v)),
      note: (s) =>
        s === 'good'
          ? tt('Na górze sztanga stoi nad stawem barkowym.')
          : tt('Na górze sztanga jest przesunięta względem barków. Kończ ruch z gryfem nad barkami, wtedy łatwiej go utrzymać.'),
    },
    {
      id: 'hips',
      name: tt('Biodra na ławce'),
      views: ['side'],
      segs: ['thigh', 'trunk'],
      weight: 0.9,
      live: true,
      window: 'all',
      agg: 'max',
      measure: (p, c, ref) => (c.legLen > 0 ? (js(ref, 'hip', c).y - js(p, 'hip', c).y) / c.legLen : null),
      grade: lo(0.05, 0.1),
      shown: (v) => ttf('biodra w górę o {0} dł. nogi', pct(Math.max(0, v))),
      note: (s) =>
        s === 'good'
          ? tt('Pośladki zostają na ławce, napęd z nóg idzie w podłogę.')
          : tt('Biodra odrywają się od ławki. Pchaj stopami w podłogę w stronę głowy, ale pośladki trzymaj na ławce.'),
    },
    eccTempo(1, 0.6, tt('opuszczanie sztangi')),
  ],
};

const row: ExerciseDef = {
  id: 'row',
  pattern: 'hpull',
  name: tt('Wiosłowanie sztangą'),
  short: tt('W opadzie tułowia, nachwytem lub podchwytem'),
  free: false,
  views: ['side'],
  camera: tt('Kamera z boku, na wysokości bioder, 2,5–3 m. W kadrze głowa, dłonie i stopy.'),
  signalName: tt('Kąt łokcia'),
  signal: elbow,
  start: 160,
  turn: 90,
  qualify: 0.5,
  firstHalf: 'con',
  load: (p, c) => js(p, 'wrist', c),
  loadName: tt('sztanga (dłonie)'),
  bodyShare: 0,
  usesLoad: true,
  labels: (p, c) => [
    { at: near(p, c, 'elbow', -22), text: deg(elbow(p, c)) },
    { at: near(p, c, 'hip'), text: deg(trunk(p, c)) },
  ],
  rules: [
    {
      id: 'pull',
      name: tt('Pełne przyciągnięcie'),
      views: ['side'],
      segs: ['upperarm', 'forearm'],
      weight: 1.1,
      window: 'turn',
      agg: 'min',
      measure: elbow,
      grade: lo(100, 118),
      shown: (v) => ttf('łokieć {0}', deg(v)),
      note: (s, v) =>
        s === 'good'
          ? tt('Sztanga dochodzi do brzucha, łokcie za linią tułowia.')
          : ttf('Łokieć zgina się tylko do {0}: sztanga nie dochodzi do tułowia. Zmniejsz ciężar i ciągnij łokcie za plecy.', deg(v)),
    },
    {
      id: 'torso',
      name: tt('Tułów nieruchomo'),
      views: ['side'],
      segs: ['trunk'],
      weight: 1.1,
      live: true,
      window: 'all',
      agg: 'absmax',
      measure: (p, c, ref) => trunk(p, c) - trunk(ref, c),
      grade: (v) => lo(10, 18)(Math.abs(v)),
      shown: (v) => ttf('tułów {0} o {1}', v < 0 ? tt('w górę') : tt('w dół'), deg(Math.abs(v))),
      note: (s, v) =>
        s === 'good'
          ? tt('Tułów stoi w miejscu, pracują plecy i ręce.')
          : v < 0
            ? ttf('Tułów podnosi się o {0} przy każdym ciągnięciu: ruch robią biodra, nie plecy. Zmniejsz ciężar.', deg(Math.abs(v)))
            : ttf('Tułów opada o {0}. Napnij brzuch i trzymaj stały kąt w biodrach.', deg(Math.abs(v))),
    },
    {
      id: 'hinge',
      name: tt('Opad tułowia'),
      views: ['side'],
      segs: ['trunk'],
      weight: 0.6,
      window: 'all',
      agg: 'median',
      measure: trunk,
      grade: hi(35, 22),
      shown: (v) => ttf('tułów {0} od pionu', deg(v)),
      note: (s, v) =>
        s === 'good'
          ? ttf('Tułów pochylony o {0}: sztanga ciągnięta w stronę bioder, pracują plecy.', deg(v))
          : ttf('Tułów prawie pionowo ({0}). Ruch przechodzi w szrugsy; pochyl się mocniej, z biodrami w tył.', deg(v)),
    },
    {
      id: 'lockout',
      name: tt('Wyprost na dole'),
      views: ['side'],
      segs: ['upperarm', 'forearm'],
      weight: 0.5,
      window: 'edges',
      agg: 'max',
      measure: elbow,
      grade: hi(155, 140),
      shown: (v) => ttf('łokieć {0}', deg(v)),
      note: (s) =>
        s === 'good' ? tt('Ręce prostują się na dole, pełny zakres.') : tt('Ręce nie prostują się na dole. Opuszczaj sztangę do pełnego wyprostu łokci.'),
    },
    eccTempo(0.8, 0.5, tt('opuszczanie sztangi')),
  ],
};

/** Mean hands-up ratio of both arms when seen from the front. */
const handsUpView = (p: Pose, c: Ctx) => (c.view === 'side' ? handsUp(p, c.side) : (handsUp(p, 0) + handsUp(p, 1)) / 2);

const pullup: ExerciseDef = {
  id: 'pullup',
  pattern: 'vpull',
  name: tt('Podciąganie'),
  short: tt('Na drążku, nachwytem lub podchwytem'),
  free: false,
  views: ['front', 'side'],
  camera: tt('Kamera z przodu lub z boku, 2,5–3 m, nieco poniżej drążka. W kadrze drążek i stopy.'),
  signalName: tt('Wysokość barków pod drążkiem'),
  signal: handsUpView,
  start: 0.88,
  turn: 0.25,
  qualify: 0.5,
  firstHalf: 'con',
  load: (p, c) => (c.view === 'side' ? js(p, 'shoulder', c) : jm(p, 'shoulder')),
  loadName: tt('barki'),
  bodyShare: 1,
  usesLoad: true,
  labels: (p, c) =>
    c.view === 'side'
      ? [{ at: near(p, c, 'elbow', -22), text: deg(elbow(p, c)) }]
      : ([0, 1] as const).map((s) => {
          const e = j(p, 'elbow', s);
          return { at: { x: e.x + (s ? 30 : -30) * (j(p, 'shoulder', 1).x > j(p, 'shoulder', 0).x ? 1 : -1), y: e.y }, text: deg(elbowS(p, s)) };
        }),
  rules: [
    {
      id: 'chin',
      name: tt('Broda nad drążkiem'),
      views: ['front', 'side', 'oblique'],
      segs: ['upperarm', 'forearm'],
      weight: 1.2,
      window: 'turn',
      agg: 'min',
      // nose below the hands, in arm lengths: the chin sits a little lower than the nose
      measure: (p, c) => {
        const w = c.view === 'side' ? js(p, 'wrist', c) : jm(p, 'wrist');
        const len = c.view === 'side' ? armLen(p, c.side) : (armLen(p, 0) + armLen(p, 1)) / 2;
        return (p[0].y - w.y) / (len || 1);
      },
      grade: lo(0.02, 0.14),
      shown: (v) => (v <= 0 ? tt('nos nad drążkiem') : ttf('nos {0} dł. ręki pod drążkiem', pct(v))),
      note: (s) =>
        s === 'good'
          ? tt('Broda przechodzi nad drążek.')
          : tt('Broda zostaje pod drążkiem. Ciągnij łokcie w dół do żeber; jeśli brakuje siły, użyj gumy lub zrób wolne opuszczanie.'),
    },
    {
      id: 'hang',
      name: tt('Pełny zwis'),
      views: ['front', 'side', 'oblique'],
      segs: ['upperarm', 'forearm'],
      weight: 0.8,
      window: 'edges',
      agg: 'max',
      measure: (p, c) => (c.view === 'side' ? elbow(p, c) : Math.min(elbowS(p, 0), elbowS(p, 1))),
      grade: hi(155, 140),
      shown: (v) => ttf('łokieć {0}', deg(v)),
      note: (s) =>
        s === 'good' ? tt('Każde powtórzenie zaczyna się z prostych rąk.') : tt('Ręce nie prostują się na dole. Opuszczaj się do pełnego zwisu, inaczej zakres jest połowiczny.'),
    },
    {
      id: 'kip',
      name: tt('Bez bujania'),
      views: ['side'],
      segs: ['thigh', 'trunk'],
      weight: 0.9,
      live: true,
      window: 'all',
      agg: 'absmax',
      measure: (p, c, ref) => {
        if (!(c.legLen > 0)) return null;
        const off = (q: Pose) => js(q, 'hip', c).x - js(q, 'wrist', c).x;
        return ((off(p) - off(ref)) * c.facing) / c.legLen;
      },
      grade: (v) => lo(0.15, 0.26)(Math.abs(v)),
      shown: (v) => ttf('biodra {0} dł. nogi {1}', pct(Math.abs(v)), v > 0 ? tt('w przód') : tt('w tył')),
      note: (s) =>
        s === 'good'
          ? tt('Ciało wisi spokojnie, ciągną plecy i ręce.')
          : tt('Biodra bujają się w przód i w tył: rozpęd zabiera pracę mięśniom. Napnij brzuch i pośladki, nogi trzymaj razem.'),
    },
    {
      id: 'symmetry',
      name: tt('Symetria rąk'),
      views: ['front'],
      segs: ['upperarm', 'forearm'],
      weight: 0.7,
      window: 'turn',
      agg: 'max',
      measure: (p) => Math.abs(elbowS(p, 0) - elbowS(p, 1)),
      grade: lo(10, 18),
      shown: (v) => ttf('różnica {0}', deg(v)),
      note: (s, v) =>
        s === 'good'
          ? tt('Obie ręce pracują tak samo.')
          : ttf('Na górze łokcie różnią się o {0}: jedna strona ciągnie więcej. Sprawdź chwyt i ustaw dłonie symetrycznie.', deg(v)),
    },
    eccTempo(1, 0.6, 'opuszczanie'),
  ],
};

const hipthrust: ExerciseDef = {
  id: 'hipthrust',
  pattern: 'hinge',
  name: tt('Hip thrust'),
  short: tt('Łopatki na ławce, sztanga na biodrach'),
  free: false,
  views: ['side'],
  camera: tt('Kamera dokładnie z boku, na wysokości ławki, 2–2,5 m. W kadrze barki, biodra, kolana i stopy.'),
  signalName: tt('Kąt biodra'),
  signal: hipA,
  start: 112,
  turn: 170,
  qualify: 0.55,
  firstHalf: 'con',
  // knees point away from the bench
  facingOf: (p, s) => j(p, 'knee', s).x - j(p, 'hip', s).x,
  legOf: legSegs,
  load: (p, c) => js(p, 'hip', c),
  loadName: tt('biodra'),
  bodyShare: 0.6,
  usesLoad: true,
  labels: (p, c) => [
    { at: near(p, c, 'hip', 30), text: deg(hipA(p, c)) },
    { at: near(p, c, 'knee'), text: deg(knee(p, c)) },
  ],
  rules: [
    {
      id: 'lockout',
      name: tt('Pełny wyprost bioder'),
      views: ['side'],
      segs: ['thigh', 'trunk'],
      weight: 1.2,
      window: 'turn',
      agg: 'max',
      measure: hipA,
      grade: hi(166, 154),
      shown: (v) => `biodro ${deg(v)}`,
      note: (s, v) =>
        s === 'good'
          ? tt('Na górze barki, biodra i kolana w jednej linii.')
          : ttf('Biodra zatrzymują się przy {0}. Dociśnij pośladkami do linii barki–kolana, bez wyginania lędźwi.', deg(v)),
    },
    {
      id: 'shin',
      name: tt('Piszczele w pionie'),
      views: ['side'],
      segs: ['shin'],
      weight: 0.9,
      window: 'turn',
      agg: 'max',
      measure: (p, c) => shin(p, c),
      grade: (v) => lo(12, 22)(Math.abs(v)),
      shown: (v) => ttf('piszczel {0} od pionu', deg(Math.abs(v))),
      note: (s, v) =>
        s === 'good'
          ? tt('Na górze piszczele pionowo: pracują głównie pośladki.')
          : v > 0
            ? tt('Stopy za blisko ławki, kolana wychodzą przed stopy i pracują uda. Odsuń stopy dalej.')
            : tt('Stopy za daleko od ławki, pracuje tył uda. Przysuń stopy bliżej.'),
    },
    {
      id: 'chin',
      name: tt('Tułów prowadzi miednicę'),
      views: ['side'],
      segs: ['head'],
      weight: 0.4,
      window: 'turn',
      agg: 'max',
      // head thrown back at lockout: neck angle above the trunk line
      measure: (p, c) => Math.abs(incline(js(p, 'shoulder', c), js(p, 'ear', c), c.facing) - incline(js(p, 'hip', c), js(p, 'shoulder', c), c.facing)),
      grade: lo(35, 55),
      shown: (v) => ttf('głowa {0} od linii tułowia', deg(v)),
      note: (s) =>
        s === 'good'
          ? tt('Broda lekko schowana, wzrok do przodu.')
          : tt('Głowa odchyla się w tył razem z ruchem. Patrz przed siebie, broda schowana: łatwiej utrzymać żebra w dół i nie przeprostować lędźwi.'),
    },
    eccTempo(0.8, 0.5, tt('opuszczanie bioder')),
  ],
};

export const EXERCISES: Record<ExerciseId, ExerciseDef> = {
  squat, frontsquat, deadlift, rdl, hipthrust, lunge, bulgarian, bench, pushup, ohp, row, pullup,
};
/** In the order of the movement patterns: squat, hinge, single leg, pushes, pulls. */
export const EXERCISE_LIST: ExerciseDef[] = Object.values(EXERCISES);
