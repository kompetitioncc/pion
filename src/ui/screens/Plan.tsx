import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../App';
import { EXERCISE_LIST, EXERCISES, PATTERNS, type Pattern } from '../../engine/exercises';
import type { ExerciseId } from '../../engine/types';
import type { Goal } from '../../engine/vbt';
import {
  AUTOREG, generatePlan, GOAL_NAME, INTENSITY_NAME, LEVEL_NAME, mondayOf, REGION_NAME, sameDay, SOURCES,
  type Level, type PlanDay, type PlanItem, type Region, type TrainingPlan,
} from '../../plan/generate';
import { CONDITION_HINT, CONDITION_NAME, CONDITION_SOURCES, RED_FLAGS, type Condition } from '../../plan/conditions';
import { setLoad } from '../../store/prefs';
import { getCardio, getPlan, lastLoads, maxima, savePlan } from '../../store/training';
import { Icon } from '../icons';
import { useSessions } from './History';
import { f2 } from './Report';

const kg = (v: number) => `${String(Math.round(v * 10) / 10).replace('.', ',')} kg`;
const dayName = (t: number) => new Date(t).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });

export function usePlan() {
  const [p, setP] = useState<TrainingPlan | null>(getPlan);
  useEffect(() => {
    const on = () => setP(getPlan());
    window.addEventListener('pion:training', on);
    return () => window.removeEventListener('pion:training', on);
  }, []);
  return p;
}

const restText = (s: number) => (s % 60 ? `${Math.floor(s / 60)},5 min` : `${s / 60} min`);

/** One line of a plan day, e.g. "4 × 5 · 95 kg · 0,52–0,62 m/s". */
export function itemText(i: PlanItem) {
  if (i.ex === 'cardio') return `${i.minutes} min`;
  const parts = [`${i.sets} × ${i.reps}`];
  if (i.kg) parts.push(kg(i.kg));
  else if (i.rir !== undefined) parts.push(`${i.rir} powt. w zapasie`);
  if (i.v) parts.push(`${f2(i.v[0])}–${f2(i.v[1])} m/s`);
  if (i.rest) parts.push(`przerwa ${restText(i.rest)}`);
  return parts.join(' · ');
}

/** The plan day for today, or the next one coming. */
export function nextDay(p: TrainingPlan | null, now = Date.now()): { day: PlanDay; today: boolean } | null {
  if (!p) return null;
  const today = p.days.find((d) => sameDay(d.date, now));
  if (today) return { day: today, today: true };
  const next = p.days.find((d) => d.date > now);
  return next ? { day: next, today: false } : null;
}

function DayCard({ d, done, onStart, locked }: { d: PlanDay; done: Set<string>; onStart: (ex: ExerciseId, kg?: number) => void; locked?: boolean }) {
  const isToday = sameDay(d.date, Date.now());
  return (
    <div className={`panel day${isToday ? ' today' : ''}`}>
      <div className="day-h">
        <div>
          <div className="small muted">{dayName(d.date)}</div>
          <h3>
            Dzień {d.day}{isToday ? ': dziś' : ''}
            {d.kind && <span className="day-kind">{d.kind}</span>}
          </h3>
        </div>
      </div>
      <div className="lifts">
        {d.items.map((i, k) => {
          const key = `${new Date(d.date).toDateString()}|${i.ex}`;
          const ok = done.has(key);
          return (
            <div className="lift" key={k}>
              <span className={`tick${ok ? ' on' : ''}`} role="img" aria-label={ok ? 'zrobione' : 'do zrobienia'}>
                {ok ? '✓' : ''}
              </span>
              <div className="lift-t">
                <b>
                  {i.ex === 'cardio' ? 'Cardio' : EXERCISES[i.ex].name}
                  {i.intensity && <span className={`int int-${i.intensity}`}>{INTENSITY_NAME[i.intensity]}</span>}
                </b>
                <span>{itemText(i)}</span>
                {i.warmup && <span className="fine">{i.warmup}</span>}
                {i.v && i.vlStop && <span className="fine">Koniec serii przy spadku prędkości o {Math.round(i.vlStop * 100)}%.</span>}
                {i.note && <span className="fine">{i.note}</span>}
              </div>
              {i.ex !== 'cardio' && !locked && (
                <button className="btn small-btn" onClick={() => onStart(i.ex as ExerciseId, i.kg)}>
                  <Icon.video /> Nagraj
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

type FormOut = { goal: Goal; days: 2 | 3 | 4 | 5; level: Level; exercises: ExerciseId[]; cardio: boolean; conditions: Condition[] };

function Form({ onMake, initial }: { onMake: (f: FormOut) => void; initial?: Condition[] }) {
  const [goal, setGoal] = useState<Goal>('sila');
  const [days, setDays] = useState<2 | 3 | 4 | 5>(3);
  const [lvl, setLvl] = useState<Level>('sredni');
  const [ex, setEx] = useState<ExerciseId[]>(['squat', 'deadlift', 'bench', 'row', 'ohp', 'pullup']);
  const [cardio, setCardio] = useState(true);
  const [conds, setConds] = useState<Condition[]>(initial ?? []);
  const toggleCond = (c: Condition) => setConds((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]));
  const toggle = (id: ExerciseId) => setEx((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const missing = (Object.keys(PATTERNS) as Pattern[]).filter((pat) => !ex.some((e) => EXERCISES[e].pattern === pat));
  return (
    <div className="panel form">
      <div className="field">
        <span className="lab">Cel</span>
        <div className="seg" role="group" aria-label="Cel">
          {(Object.keys(GOAL_NAME) as Goal[]).map((g) => (
            <button key={g} aria-pressed={goal === g} onClick={() => setGoal(g)}>
              {GOAL_NAME[g]}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="lab">Dni w tygodniu</span>
        <div className="seg" role="group" aria-label="Dni w tygodniu">
          {([2, 3, 4, 5] as const).map((n) => (
            <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="lab">Doświadczenie</span>
        <div className="seg" role="group" aria-label="Doświadczenie">
          {(Object.keys(LEVEL_NAME) as Level[]).map((l) => (
            <button key={l} aria-pressed={lvl === l} onClick={() => setLvl(l)}>
              {LEVEL_NAME[l]}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="lab">Ćwiczenia</span>
        <div className="pick">
          {(Object.keys(PATTERNS) as Pattern[]).map((pat) => (
            <div className="pick-row" key={pat}>
              <span className="pick-pat">{PATTERNS[pat]}</span>
              <div className="chips">
                {EXERCISE_LIST.filter((e) => e.pattern === pat).map((e) => (
                  <button key={e.id} className={`chip toggle${ex.includes(e.id) ? ' on' : ''}`} aria-pressed={ex.includes(e.id)} onClick={() => toggle(e.id)}>
                    {e.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {missing.length > 0 && (
          <p className="fine warn-t">
            Bez ćwiczenia: {missing.map((m) => PATTERNS[m].toLowerCase()).join(', ')}.{' '}
            {missing.some((m) => m === 'hpull' || m === 'vpull') && ex.some((e) => ['hpush', 'vpush'].includes(EXERCISES[e].pattern))
              ? 'Plan z samym wypychaniem przeciąża przód barków: dodaj wiosłowanie albo podciąganie.'
              : 'Plan obejmie tylko wybrane wzorce.'}
          </p>
        )}
      </div>
      <label className="check">
        <input type="checkbox" checked={cardio} onChange={(e) => setCardio(e.target.checked)} /> Dodaj cardio (bieg, rower, marsz)
      </label>
      <fieldset className="field conds">
        <legend className="lab">Zdrowie (opcjonalnie)</legend>
        <p className="fine">Plan dobierze ćwiczenia, ciężar i zapas powtórzeń ostrożniej. Odpowiedzi zostają na tym urządzeniu.</p>
        {(Object.keys(CONDITION_NAME) as Condition[]).map((c) => (
          <label className="check cond" key={c}>
            <input type="checkbox" checked={conds.includes(c)} onChange={() => toggleCond(c)} />
            <span>
              {CONDITION_NAME[c]}
              <span className="fine">{CONDITION_HINT[c]}</span>
            </span>
          </label>
        ))}
        {conds.length > 0 && <p className="fine warn-t">Zanim zaczniesz, pokaż plan lekarzowi lub fizjoterapeucie. {RED_FLAGS}</p>}
      </fieldset>
      <button className="btn primary" disabled={!ex.length} onClick={() => onMake({ goal, days, level: lvl, exercises: ex, cardio, conditions: conds })}>
        Utwórz plan na 4 tygodnie
      </button>
    </div>
  );
}

export function Plan() {
  const { go, plan: sub, paywall, toast } = useApp();
  const p = usePlan();
  const rows = useSessions();
  const [week, setWeek] = useState(1);
  const [editing, setEditing] = useState(false);
  const real = useMemo(() => (rows ?? []).filter((r) => !r.sample), [rows]);
  const max = useMemo(() => maxima(real), [real]);

  // a plan exercise counts as done when a session of it was saved that day
  const done = useMemo(() => {
    const s = new Set(real.map((r) => `${new Date(r.createdAt).toDateString()}|${r.exercise}`));
    for (const c of getCardio()) s.add(`${new Date(c.start).toDateString()}|cardio`);
    return s;
  }, [real]);

  useEffect(() => {
    if (!p) return;
    const n = nextDay(p);
    if (n) setWeek(n.day.week);
  }, [p]);

  const make = (f: FormOut) => {
    const e1rm: Partial<Record<ExerciseId, number>> = {};
    for (const [k, v] of Object.entries(max)) if (v) e1rm[k as ExerciseId] = v.kg;
    savePlan(generatePlan({ ...f, e1rm, lastLoad: lastLoads(real), start: mondayOf() }));
    setEditing(false);
    setWeek(1);
    toast('Plan gotowy');
  };

  const start = (ex: ExerciseId, load?: number) => {
    if (load) setLoad(ex, load);
    go({ name: 'setup', ex });
  };

  const maxRows = Object.entries(max) as [ExerciseId, NonNullable<(typeof max)[ExerciseId]>][];

  return (
    <div className="wrap">
      <div className="top">
        <div>
          <h1>Plan</h1>
          <p className="lede">
            {p && !editing
              ? `${GOAL_NAME[p.input.goal]}, ${p.input.days} dni w tygodniu, ${LEVEL_NAME[p.input.level].toLowerCase()}. Ciężary liczone z prędkości sztangi w Twoich nagraniach.`
              : 'Cztery tygodnie: trzy z rosnącym ciężarem i jeden lżejszy. Ciężary liczymy z prędkości sztangi w Twoich nagraniach.'}
          </p>
        </div>
        {p && !editing && (
          <button className="btn" onClick={() => setEditing(true)}>
            Nowy plan
          </button>
        )}
      </div>

      {(!p || editing) && (
        <div className="section two">
          <Form onMake={make} initial={p?.input.conditions} />
          <div>
            <h2 style={{ marginBottom: 12 }}>Twoje szacowane maksimum</h2>
            {maxRows.length ? (
              <div className="list">
                {maxRows.map(([id, m]) => (
                  <div className="item static" key={id}>
                    <div>
                      <div className="t">{EXERCISES[id].name}</div>
                      <div className="s">
                        {m.method === 'profile' ? `profil obciążenie–prędkość z ${m.points} serii` : 'z jednej serii i typowej krzywej'}
                      </div>
                    </div>
                    <b className="kg">{kg(Math.round(m.kg))}</b>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">
                Nagraj serię z obciążeniem (przysiad, martwy ciąg, wyciskanie), a z prędkości sztangi policzymy Twoje maksimum i ciężary w planie. Bez tego plan podaje wysiłek: ile powtórzeń zostawić w zapasie.
              </p>
            )}
            <p className="fine" style={{ marginTop: 12 }}>
              Maksimum to szacunek z nagrań 2D, nie wynik próby. Najdokładniejsze jest przy 2–3 seriach z różnym ciężarem.
            </p>
          </div>
        </div>
      )}

      {p && !editing && (
        <>
          {((p.health && p.health.length > 0) || (p.swaps && p.swaps.length > 0)) && (
            <div className="panel health">
              <h2>Zdrowie w tym planie</h2>
              <p className="small">
                Uwzględnione: {(p.input.conditions ?? []).map((c) => CONDITION_NAME[c].toLowerCase()).join(', ')}.
              </p>
              {p.swaps && p.swaps.length > 0 && (
                <ul>
                  {p.swaps.map((s) => (
                    <li key={s.from}>
                      <b>{EXERCISES[s.from].name}</b> {s.to ? <>→ <b>{EXERCISES[s.to].name}</b></> : 'na razie poza planem'}. {s.why}
                    </li>
                  ))}
                </ul>
              )}
              <ul>
                {p.health?.map((h) => <li key={h}>{h}</li>)}
              </ul>
              <p className="fine">{RED_FLAGS}</p>
            </div>
          )}
          <div className="seg weeks" role="tablist" aria-label="Tydzień">
            {[1, 2, 3, 4].map((w) => (
              <button
                key={w}
                role="tab"
                aria-selected={week === w}
                onClick={() => (w > 1 && !sub.active ? paywall('Pełny plan na 4 tygodnie jest w planie Pro.') : setWeek(w))}
              >
                Tydzień {w}
                {w === 4 ? ' (lżejszy)' : ''}
                {w > 1 && !sub.active && <Icon.lock />}
              </button>
            ))}
          </div>
          <h2 className="sr-only">Tydzień {week}</h2>
          <div className="days">
            {p.days
              .filter((d) => d.week === week)
              .map((d) => (
                <DayCard key={`${d.week}-${d.day}`} d={d} done={done} onStart={start} />
              ))}
          </div>
          <p className="fine section">{AUTOREG} Serię kończ, gdy prędkość spadnie o podany procent.</p>
          {p.dropped && p.dropped.length > 0 && (
            <p className="fine">
              Nie zmieściły się w tym układzie: {p.dropped.map((e) => EXERCISES[e].name.toLowerCase()).join(', ')}. Przy tej liczbie dni więcej serii
              przekroczyłoby rozsądną objętość tygodniową; dodaj dzień treningowy albo wymień je w następnym bloku.
            </p>
          )}
          {p.weekly && (
            <p className="fine">
              Trudne serie w zwykłym tygodniu:{' '}
              {(Object.keys(p.weekly) as Region[]).filter((r) => p.weekly![r]).map((r) => `${REGION_NAME[r]} ${p.weekly![r]}`).join(', ')}.
            </p>
          )}
          <details className="why section">
            <summary>Dlaczego tak</summary>
            <ul>
              {[...SOURCES, ...(p.input.conditions?.length ? CONDITION_SOURCES : [])].map((x) => (
                <li key={x.doi}>
                  {x.text}{' '}
                  <a href={`https://doi.org/${x.doi}`} target="_blank" rel="noreferrer">
                    {x.ref}
                  </a>
                </li>
              ))}
            </ul>
            <p className="fine">Źródła wyszukane w PubMed. Plan nie zastępuje trenera ani fizjoterapeuty: ból w ruchu to sygnał, żeby przerwać i skonsultować.</p>
          </details>
        </>
      )}
    </div>
  );
}
