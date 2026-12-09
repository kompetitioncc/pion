// Standing posture from one photo: front or side. A screening, not a diagnosis: a single photo shows
// how someone stood for that second, and the link between static posture and pain is weak
// (docs/PLANY.md, "Postawa"). Thresholds leave room for model error and a slightly tilted camera.
import { angle } from './geometry';
import type { Pose, Pt } from './types';
import { tt, ttf, DS } from '../i18n';

export type PostureView = 'front' | 'side';
export interface Finding {
  id: string;
  name: string;
  /** Degrees, or % of body height for shifts. */
  value: number;
  unit: '°' | '%';
  status: 'good' | 'warn';
  text: string;
  /** What to do about it, when it is worth doing something. */
  tip?: string;
}
export interface PostureResult {
  view: PostureView;
  findings: Finding[];
  /** Lines to draw: the plumb line and the levels, in image pixels. */
  lines: { a: Pt; b: Pt; kind: 'plumb' | 'level' | 'seg' }[];
  /** Set when the photo cannot be judged, with the reason. */
  problem?: string;
}

const L = { ear: 7, sh: 11, hip: 23, knee: 25, ank: 27 } as const;
const R = { ear: 8, sh: 12, hip: 24, knee: 26, ank: 28 } as const;
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const deg = (r: number) => (r * 180) / Math.PI;
const r1 = (v: number) => Math.round(v * 10) / 10;
/** Polish decimal comma, for text. */
const pl = (v: number) => String(r1(v)).replace('.', DS);

/** Tilt of the line a–b from horizontal, degrees, and which end is lower. */
function tilt(a: Pt, b: Pt) {
  return { deg: deg(Math.atan2(Math.abs(a.y - b.y), Math.abs(a.x - b.x))), aLower: a.y > b.y };
}

/** Knee off the hip–ankle line: + toward the body's midline (knees in), − away from it (knees out). */
function kneeDev(hip: Pt, knee: Pt, ank: Pt, midX: number) {
  const dev = 180 - angle(hip, knee, ank);
  const t = (knee.y - hip.y) / (ank.y - hip.y || 1);
  const lineX = hip.x + (ank.x - hip.x) * t;
  const inward = Math.sign(knee.x - lineX) === Math.sign(midX - hip.x);
  return inward ? dev : -dev;
}

function visible(p: Pose, ids: number[], min = 0.5) {
  return ids.every((i) => p[i] && p[i].v >= min);
}

/** Which photo this looks like: shoulders wide apart → front, narrow → side. */
export function guessView(p: Pose): PostureView {
  const H = Math.abs(mid(p[L.ank], p[R.ank]).y - mid(p[L.ear], p[R.ear]).y) || 1;
  return Math.abs(p[L.sh].x - p[R.sh].x) / H > 0.12 ? 'front' : 'side';
}

export function front(p: Pose): PostureResult {
  const lines: PostureResult['lines'] = [];
  const need = [L.ear, R.ear, L.sh, R.sh, L.hip, R.hip, L.knee, R.knee, L.ank, R.ank];
  if (!visible(p, need)) return { view: 'front', findings: [], lines, problem: tt('Na zdjęciu nie widać całej sylwetki od uszu po kostki.') };
  if (guessView(p) !== 'front') return { view: 'front', findings: [], lines, problem: tt('To zdjęcie wygląda na zrobione z boku. Tu potrzebne jest zdjęcie przodem albo tyłem.') };
  const ankles = mid(p[L.ank], p[R.ank]);
  const ears = mid(p[L.ear], p[R.ear]);
  const H = ankles.y - ears.y;
  const midX = mid(p[L.hip], p[R.hip]).x;
  const out: Finding[] = [];

  const sh = tilt(p[L.sh], p[R.sh]);
  out.push({
    id: 'shoulders',
    name: tt('Wysokość barków'),
    value: r1(sh.deg),
    unit: '°',
    status: sh.deg > 2.5 ? 'warn' : 'good',
    text: sh.deg > 2.5 ? ttf('{0} bark niżej o {1}°.', sh.aLower ? tt('Lewy') : tt('Prawy'), pl(sh.deg)) : tt('Barki na podobnej wysokości.'),
    tip: sh.deg > 2.5 ? tt('Częste i zwykle bez znaczenia, np. u osób noszących torbę na jednym ramieniu. Ćwiczenia jednorącz pomogą wyrównać siłę stron.') : undefined,
  });
  const hp = tilt(p[L.hip], p[R.hip]);
  out.push({
    id: 'pelvis',
    name: tt('Wysokość bioder'),
    value: r1(hp.deg),
    unit: '°',
    status: hp.deg > 2.5 ? 'warn' : 'good',
    text: hp.deg > 2.5 ? ttf('{0} biodro niżej o {1}°.', hp.aLower ? tt('Lewe') : tt('Prawe'), pl(hp.deg)) : tt('Biodra na podobnej wysokości.'),
    tip:
      hp.deg > 2.5
        ? tt('Sprawdź, czy stoisz z ciężarem równo na obu stopach. Jeśli różnica powtarza się na kolejnych zdjęciach, a do tego jeden bark jest wyżej, pokaż to fizjoterapeucie: przyczyną bywa różnica długości nóg albo skolioza.')
        : undefined,
  });
  // facing the camera the person's left is on image right; photographed from behind it is the other way
  const fromBack = p[L.sh].x < p[R.sh].x;
  const shift = ((mid(p[L.sh], p[R.sh]).x - ankles.x) / H) * 100 * (fromBack ? -1 : 1);
  // from behind the ears are guesses: head tilt only from the front
  if (!fromBack) {
    const hd = tilt(p[L.ear], p[R.ear]);
    out.push({
      id: 'head-tilt',
      name: tt('Przechylenie głowy'),
      value: r1(hd.deg),
      unit: '°',
      status: hd.deg > 4 ? 'warn' : 'good',
      text: hd.deg > 4 ? ttf('Głowa przechylona o {0}° w {1} stronę.', pl(hd.deg), hd.aLower ? tt('lewą') : tt('prawą')) : tt('Głowa prosto.'),
    });
  }
  out.push({
    id: 'shift',
    name: tt('Tułów nad stopami'),
    value: r1(Math.abs(shift)),
    unit: '%',
    status: Math.abs(shift) > 3 ? 'warn' : 'good',
    text: Math.abs(shift) > 3 ? ttf('Tułów przesunięty w {0} stronę względem stóp.', shift < 0 ? tt('prawą') : tt('lewą')) : tt('Tułów nad środkiem stóp.'),
  });
  for (const [s, name] of [[L, 'lewe'], [R, 'prawe']] as const) {
    const d = kneeDev(p[s.hip], p[s.knee], p[s.ank], midX);
    const bad = Math.abs(d) > 6;
    out.push({
      id: `knee-${name}`,
      name: ttf('Kolano {0}', name),
      value: r1(Math.abs(d)),
      unit: '°',
      status: bad ? 'warn' : 'good',
      text: bad ? (d > 0 ? ttf('Kolano schodzi do środka o {0}° (koślawość).', pl(d)) : ttf('Kolano odchodzi na zewnątrz o {0}° (szpotawość).', pl(-d))) : tt('Kolano w linii biodra i kostki.'),
      tip: bad
        ? tt('Na stojąco to często budowa kości, a nie błąd. W przysiadzie Pion sprawdzi, czy kolana idą nad stopami.')
        : undefined,
    });
    lines.push({ a: p[s.hip], b: p[s.knee], kind: 'seg' }, { a: p[s.knee], b: p[s.ank], kind: 'seg' });
  }
  lines.push(
    { a: { x: ankles.x, y: ankles.y }, b: { x: ankles.x, y: ears.y - H * 0.08 }, kind: 'plumb' },
    { a: p[L.sh], b: p[R.sh], kind: 'level' },
    { a: p[L.hip], b: p[R.hip], kind: 'level' },
    { a: p[L.ear], b: p[R.ear], kind: 'level' },
  );
  return { view: 'front', findings: out, lines };
}

export function side(p: Pose): PostureResult {
  const lines: PostureResult['lines'] = [];
  const vis = (s: typeof L | typeof R) => [s.ear, s.sh, s.hip, s.knee, s.ank].reduce((a, i) => a + (p[i]?.v ?? 0), 0);
  const s = vis(L) >= vis(R) ? L : R;
  if (!visible(p, [s.ear, s.sh, s.hip, s.knee, s.ank])) return { view: 'side', findings: [], lines, problem: tt('Na zdjęciu nie widać całej sylwetki od ucha po kostkę.') };
  if (guessView(p) !== 'side') return { view: 'side', findings: [], lines, problem: tt('To zdjęcie wygląda na zrobione przodem. Tu potrzebne jest zdjęcie z boku.') };
  const ear = p[s.ear], sh = p[s.sh], hip = p[s.hip], knee = p[s.knee], ank = p[s.ank];
  const facing = p[0].x >= ear.x ? 1 : -1;
  const H = ank.y - ear.y;
  const fwd = (q: Pt) => ((q.x - ank.x) * facing) / H * 100; // % of height ahead of the ankle
  const out: Finding[] = [];

  const head = deg(Math.atan2((ear.x - sh.x) * facing, sh.y - ear.y));
  out.push({
    id: 'head',
    name: tt('Głowa nad barkami'),
    value: r1(Math.max(0, head)),
    unit: '°',
    status: head > 18 ? 'warn' : 'good',
    text: head > 18 ? ttf('Głowa wysunięta do przodu: ucho {0}° przed linią barku.', pl(head)) : tt('Ucho mniej więcej nad barkiem.'),
    tip:
      head > 18
        ? tt('U dorosłych wysunięta głowa wiąże się z bólem szyi, a ćwiczenia (wzmacnianie głębokich zginaczy szyi i mięśni między łopatkami) zmniejszają ją. Dodaj wiosłowanie do planu i cofanie brody 2 × 10 dziennie.')
        : undefined,
  });
  const hipAhead = fwd(hip) - (fwd(sh) + fwd(ank)) / 2;
  out.push({
    id: 'sway',
    name: tt('Biodra względem linii pionu'),
    value: r1(Math.abs(hipAhead)),
    unit: '%',
    status: hipAhead > 3 ? 'warn' : 'good',
    text: hipAhead > 3 ? tt('Biodra wysunięte przed linię barków i kostek, tułów odchylony do tyłu.') : tt('Bark, biodro i kostka blisko jednej linii.'),
    tip: hipAhead > 3 ? tt('Wzmacniaj mięśnie brzucha i pośladków (deska, hip thrust) i ćwicz stanie z ciężarem na całej stopie.') : undefined,
  });
  const hyper = 180 - angle(hip, knee, ank);
  const t = (knee.y - hip.y) / (ank.y - hip.y || 1);
  const behind = (knee.x - (hip.x + (ank.x - hip.x) * t)) * facing < 0;
  const over = behind ? hyper : 0;
  out.push({
    id: 'knee-hyper',
    name: tt('Kolana w wyproście'),
    value: r1(over),
    unit: '°',
    status: over > 5 ? 'warn' : 'good',
    text: over > 5 ? ttf('Kolano przeprostowane o {0}°.', pl(over)) : tt('Kolano wyprostowane bez przeprostu.'),
    tip: over > 5 ? tt('Stój z lekko odblokowanymi kolanami. W ćwiczeniach kończ wyprost bez „zamykania” kolana.') : undefined,
  });
  lines.push(
    { a: { x: ank.x, y: ank.y }, b: { x: ank.x, y: ear.y - H * 0.08 }, kind: 'plumb' },
    { a: ear, b: sh, kind: 'seg' },
    { a: sh, b: hip, kind: 'seg' },
    { a: hip, b: knee, kind: 'seg' },
    { a: knee, b: ank, kind: 'seg' },
  );
  return { view: 'side', findings: out, lines };
}

export function analyzePosture(p: Pose, view: PostureView): PostureResult {
  return view === 'front' ? front(p) : side(p);
}

export const POSTURE_SOURCES: { text: string; ref: string; doi: string }[] = [
  { text: tt('Wysunięta głowa wiąże się z bólem szyi u dorosłych i starszych, ale nie u nastolatków.'), ref: tt('Mahmoud i in. 2019, Curr Rev Musculoskelet Med'), doi: '10.1007/s12178-019-09594-y' },
  { text: tt('Ćwiczenia zmniejszają wysunięcie głowy i umiarkowanie zmniejszają ból szyi.'), ref: tt('Sheikhhoseini i in. 2018, J Manipulative Physiol Ther'), doi: '10.1016/j.jmpt.2018.02.002' },
  { text: tt('Związek postawy w płaszczyźnie strzałkowej z bólem pleców jest niepewny; wytrzymałość mięśni tułowia wydaje się ważniejsza.'), ref: tt('Potthoff i in. 2018, J Pediatr Rehabil Med'), doi: '10.3233/PRM-170526' },
  { text: tt('Część cech postawy stojącej (wysunięta głowa, „sway-back”) wiąże się z bólem szyi u młodzieży; badania są przekrojowe.'), ref: tt('Wirth i in. 2018, Chiropr Man Therap'), doi: '10.1186/s12998-018-0206-y' },
];
