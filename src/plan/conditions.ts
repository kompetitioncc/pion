// Health conditions the plan takes into account. This is a training app, not a medical one: each
// condition makes the plan more conservative (swaps, effort limits, notes) and the screen sends the
// athlete to a doctor or physiotherapist first. Sources in docs/PLANY.md, section "Schorzenia".
import type { Pattern } from '../engine/exercises';
import type { ExerciseId } from '../engine/types';
import { tt } from '../i18n';

export type Condition = 'krzyz' | 'kolano' | 'bark' | 'nadcisnienie' | 'ciaza';

export const CONDITION_NAME: Record<Condition, string> = {
  krzyz: tt('Przewlekły ból krzyża'),
  kolano: tt('Ból kolana lub choroba zwyrodnieniowa kolana'),
  bark: tt('Ból barku (stożek rotatorów)'),
  nadcisnienie: tt('Nadciśnienie tętnicze'),
  ciaza: tt('Ciąża'),
};

/** Shown next to the checkbox: who this is for, and when to see someone first. */
export const CONDITION_HINT: Record<Condition, string> = {
  krzyz: tt('Ból trwa ponad 3 miesiące i lekarz wykluczył poważną przyczynę.'),
  kolano: tt('Również po rekonstrukcji lub endoprotezie, gdy fizjoterapeuta pozwolił na trening siłowy.'),
  bark: tt('Ból przy unoszeniu ręki, bez urazu i bez utraty siły.'),
  nadcisnienie: tt('Ciśnienie leczone i kontrolowane. Przy wartościach 160/100 lub wyższych najpierw lekarz.'),
  ciaza: tt('Ciąża bez przeciwwskazań do aktywności, potwierdzona przez lekarza lub położną.'),
};

/** Signs that mean: stop and see a doctor, not adjust the plan. */
export const RED_FLAGS =
  tt('Przerwij trening i skontaktuj się z lekarzem, gdy pojawi się: ból w klatce piersiowej, duszność nieproporcjonalna do wysiłku, ') +
  tt('zawroty głowy lub omdlenie, drętwienie albo osłabienie nogi lub ręki, zaburzenia oddawania moczu, ból nocny niezależny od ruchu, ') +
  tt('a w ciąży: krwawienie, wyciek płynu, regularne skurcze, ból łydki z obrzękiem.');

/** How much pain during training is acceptable: a common rule for painful joints and backs. */
export const PAIN_RULE =
  tt('Ból w trakcie ćwiczenia do 3 na 10 jest w porządku, jeśli mija do następnego dnia i nie narasta z tygodnia na tydzień. ') +
  tt('Silniejszy albo utrzymujący się ból: zmniejsz ciężar lub zakres i daj znać fizjoterapeucie.');

export interface Swap {
  from: ExerciseId;
  /** Replacement, or undefined when the lift is left out for now. */
  to?: ExerciseId;
  why: string;
}

export interface Rules {
  /** Lowest RIR allowed on any lift, or per pattern. */
  minRir: number;
  minRirBy: Partial<Record<Pattern, number>>;
  /** Highest share of 1RM. */
  maxPct: number;
  /** Prefer the bike for cardio. */
  bike: boolean;
  /** Notes added to every lift of a pattern. */
  notes: Partial<Record<Pattern, string[]>>;
  /** Notes added to every lift. */
  every: string[];
  /** Shown once above the plan. */
  general: string[];
}

/** Replacements, in order of preference: the first one not already in the plan wins. */
const SWAPS: Record<Condition, { from: ExerciseId; to: ExerciseId[]; why: string }[]> = {
  krzyz: [
    {
      from: 'deadlift',
      to: ['hipthrust', 'rdl'],
      why: tt('Martwy ciąg z podłogi najmocniej obciąża odcinek lędźwiowy. Na start zawias bez odkładania sztangi na ziemię; wraca, gdy ból jest pod kontrolą.'),
    },
  ],
  kolano: [
    {
      from: 'bulgarian',
      to: ['lunge'],
      why: tt('Przysiad bułgarski daje największy nacisk na kolano nogi wykrocznej. Wykrok pozwala łatwiej dobrać zakres.'),
    },
  ],
  bark: [
    {
      from: 'ohp',
      to: ['pushup'],
      why: tt('Wyciskanie nad głowę wraca, gdy unoszenie ręki ponad bark jest bez bólu. Do tego czasu wypychanie w poziomie.'),
    },
  ],
  nadcisnienie: [],
  ciaza: [
    {
      from: 'bench',
      to: ['pushup'],
      why: tt('Po pierwszym trymestrze unikamy długiego leżenia na plecach. Pompki przy ścianie lub na podwyższeniu.'),
    },
    {
      from: 'hipthrust',
      to: ['rdl'],
      why: tt('Hip thrust to pozycja na plecach z ciężarem na brzuchu. Zamiast niego martwy ciąg rumuński z umiarkowanym ciężarem.'),
    },
  ],
};

export function swapExercises(list: ExerciseId[], conds: Condition[]): { list: ExerciseId[]; swaps: Swap[] } {
  let out = [...list];
  const swaps: Swap[] = [];
  for (const c of conds) {
    for (const s of SWAPS[c]) {
      if (!out.includes(s.from)) continue;
      const to = s.to.find((t) => !out.includes(t) && !conds.some((o) => SWAPS[o].some((x) => x.from === t)));
      out = to ? out.map((e) => (e === s.from ? to : e)) : out.filter((e) => e !== s.from);
      swaps.push({ from: s.from, to, why: to ? s.why : s.why + tt(' Zamiennik masz już w planie.') });
    }
  }
  return { list: out, swaps };
}

export function rulesFor(conds: Condition[]): Rules {
  const r: Rules = { minRir: 0, minRirBy: {}, maxPct: 100, bike: false, notes: {}, every: [], general: [] };
  const add = (p: Pattern, n: string) => (r.notes[p] = [...(r.notes[p] ?? []), n]);
  const rir = (p: Pattern, n: number) => (r.minRirBy[p] = Math.max(r.minRirBy[p] ?? 0, n));
  if (conds.length) r.general.push(PAIN_RULE);
  if (conds.includes('krzyz')) {
    rir('hinge', 2);
    rir('squat', 2);
    add('hinge', tt('Zakres bez bólu. Plecy w pozycji neutralnej, tułów napięty przed ruchem.'));
    r.general.push(tt('Ból krzyża: regularne ćwiczenia zmniejszają ból przewlekły. Pierwsze tygodnie z większym zapasem, ciężar w górę dopiero, gdy ból jest stabilny.'));
  }
  if (conds.includes('kolano')) {
    rir('squat', 2);
    rir('single', 2);
    add('squat', tt('Głębokość do granicy bez bólu, np. do skrzyni. Schodź niżej z tygodnia na tydzień.'));
    add('single', tt('Krótszy zakres na start. Kolano nad stopą.'));
    r.bike = true;
    r.general.push(tt('Kolano: trening siłowy i rower zmniejszają ból w chorobie zwyrodnieniowej. Cardio najlepiej na rowerze.'));
  }
  if (conds.includes('bark')) {
    rir('hpush', 2);
    rir('vpush', 2);
    rir('vpull', 2);
    add('hpush', tt('Łokcie ok. 45° od tułowia, zakres bez bólu.'));
    add('vpull', tt('Zakres bez bólu. Jeśli wis boli, ściąganie gumy z góry albo podciąganie z podparciem nóg.'));
    r.general.push(tt('Bark: ćwiczenia z kontrolą ruchu łopatki i stopniowo większym oporem pomagają przy bólu stożka rotatorów. Dodaj rotację zewnętrzną z gumą 2–3 × 15 na koniec treningu.'));
  }
  if (conds.includes('nadcisnienie')) {
    r.minRir = Math.max(r.minRir, 2);
    r.maxPct = Math.min(r.maxPct, 80);
    r.every.push(tt('Nie wstrzymuj oddechu: wydech przy wysiłku.'));
    r.general.push(tt('Nadciśnienie: siłowo do 80% maksimum, zawsze z zapasem powtórzeń i bez wstrzymywania oddechu. Ćwiczenia wytrzymałościowe i izometryczne (np. deska, ściskanie) obniżają ciśnienie skurczowe.'));
  }
  if (conds.includes('ciaza')) {
    r.minRir = Math.max(r.minRir, 3);
    r.maxPct = Math.min(r.maxPct, 70);
    r.every.push(tt('Tempo, przy którym da się rozmawiać. Bez wstrzymywania oddechu.'));
    r.general.push(tt('Ciąża: co najmniej 150 minut umiarkowanego ruchu w tygodniu, w tym trening siłowy. Bez ćwiczeń do upadku i bez leżenia na plecach, jeśli pojawiają się zawroty głowy lub mdłości.'));
  }
  return r;
}

export const CONDITION_SOURCES: { text: string; ref: string; doi: string }[] = [
  { text: tt('Ćwiczenia zmniejszają przewlekły ból krzyża w porównaniu z brakiem leczenia.'), ref: tt('Hayden i in. 2021, Cochrane'), doi: '10.1002/14651858.CD009790.pub2' },
  { text: tt('Trening siłowy, rower, joga i ćwiczenia w wodzie zmniejszają ból w chorobie zwyrodnieniowej kolana.'), ref: tt('Mo i in. 2023, Orthop J Sports Med'), doi: '10.1177/23259671231172773' },
  { text: tt('Ćwiczenia z oporem po endoprotezie kolana poprawiają siłę i zmniejszają ból.'), ref: tt('Wei i in. 2024, BMC Musculoskelet Disord'), doi: '10.1186/s12891-024-07845-9' },
  { text: tt('Programy z kontrolą ruchu zmniejszają niepełnosprawność przy bólu stożka rotatorów.'), ref: tt('Lafrance i in. 2024, JOSPT'), doi: '10.2519/jospt.2024.12453' },
  { text: tt('Ćwiczenia aerobowe i izometryczne obniżają ciśnienie skurczowe u osób z nadciśnieniem.'), ref: tt('Gao i in. 2023, Front Public Health'), doi: '10.3389/fpubh.2023.1194124' },
  { text: tt('Aktywność w ciąży, w tym siłowa, bez przeciwwskazań: korzyści dla matki i dziecka.'), ref: tt('Mottola i in. 2018, JOGC'), doi: '10.1016/j.jogc.2018.07.001' },
];
