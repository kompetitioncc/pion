// Workout mode: load → record (or log) → confirm reps → rest → next set, then a summary.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../App';
import { EXERCISE_LIST, EXERCISES } from '../../engine/exercises';
import type { Analysis, ExerciseId } from '../../engine/types';
import { newId, saveSession } from '../../store/db';
import { getProfile, recordUse, setLoad } from '../../store/prefs';
import { getPlan } from '../../store/training';
import * as W from '../../store/workout';
import { Icon } from '../icons';
import { LiveCam } from './Live';
import { nextDay } from './Plan';
import { tt, ttf, DS, LOCALE } from '../../i18n';

type Stage = 'load' | 'record' | 'confirm' | 'rest' | 'summary';
const kgText = (v: number) => `${String(Math.round(v * 100) / 100).replace('.', DS)} kg`;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

function useWorkout() {
  const [w, setW] = useState<W.Workout | null>(W.current);
  const put = useCallback((n: W.Workout | null) => {
    W.saveCurrent(n);
    setW(n);
  }, []);
  return [w, put] as const;
}

/** Keeps the screen on during the workout, where the browser allows it. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: { release(): Promise<void> } | null = null;
    const get = () =>
      (navigator as unknown as { wakeLock: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock
        .request('screen')
        .then((l) => (lock = l))
        .catch(() => {});
    get();
    const vis = () => document.visibilityState === 'visible' && get();
    document.addEventListener('visibilitychange', vis);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      lock?.release().catch(() => {});
    };
  }, [on]);
}

function beep() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new C();
    [0, 0.25].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.2, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
    setTimeout(() => ctx.close(), 800);
  } catch {
    /* no audio */
  }
}

function Stepper({ id, label, value, step, min, max, onChange, unit }: { id: string; label: string; value: number; step: number; min: number; max: number; onChange: (v: number) => void; unit?: string }) {
  const [text, setText] = useState(String(value).replace('.', DS));
  useEffect(() => setText(String(value).replace('.', DS)), [value]);
  const set = (v: number) => onChange(Math.max(min, Math.min(max, Math.round(v * 100) / 100)));
  return (
    <div className="field">
      <label className="lab" htmlFor={id}>
        {label}
      </label>
      <div className="stepper">
        <button className="btn" type="button" onClick={() => set(value - step)} aria-label={ttf('Mniej o {0}', String(step).replace('.', DS))}>
          −
        </button>
        <span className="unit">
          <input
            id={id}
            inputMode="decimal"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const v = Number(e.target.value.replace(',', '.'));
              if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) onChange(v);
            }}
          />
          {unit && <em>{unit}</em>}
        </span>
        <button className="btn" type="button" onClick={() => set(value + step)} aria-label={ttf('Więcej o {0}', String(step).replace('.', DS))}>
          +
        </button>
      </div>
    </div>
  );
}

function Start({ onStart }: { onStart: (w: W.Workout) => void }) {
  const nd = nextDay(getPlan());
  const [ex, setEx] = useState<ExerciseId>(EXERCISE_LIST[0].id);
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {nd && nd.day.items.some((i) => i.ex !== 'cardio') && (
        <div className="panel" style={{ display: 'grid', gap: 10 }}>
          <h2 className="as-h3">
            {nd.today ? tt('Dziś w planie') : tt('Następny trening z planu')}: {ttf('Tydzień {0}, dzień {1}', nd.day.week, nd.day.day)}
          </h2>
          <p className="small muted">
            {nd.day.items
              .filter((i) => i.ex !== 'cardio')
              .map((i) => `${EXERCISES[i.ex as ExerciseId].name} ${i.sets} × ${i.reps || '…'}`)
              .join('  ·  ')}
          </p>
          <div>
            <button className="btn primary" onClick={() => onStart(W.fromPlanDay(nd.day))}>
              {tt('Zacznij trening z planu')}</button>
          </div>
        </div>
      )}
      <div className="panel form" style={{ display: 'grid', gap: 12 }}>
        <h2 className="as-h3">{tt('Wolny trening')}</h2>
        <p className="small muted">{tt('Zacznij od jednego ćwiczenia; kolejne dodasz w trakcie.')}</p>
        <label className="f" htmlFor="w-ex">
          {tt('Ćwiczenie')}
          <select id="w-ex" className="select" value={ex} onChange={(e) => setEx(e.target.value as ExerciseId)}>
            {EXERCISE_LIST.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        <div>
          <button className="btn" onClick={() => onStart(W.adHoc(ex))}>
            {tt('Zacznij')}</button>
        </div>
      </div>
    </div>
  );
}

function Progress({ w, at }: { w: W.Workout; at: number }) {
  return (
    <ol className="wk-blocks" aria-label={tt('Ćwiczenia w treningu')}>
      {w.blocks.map((b, i) => (
        <li key={i} className={i === at ? 'cur' : W.setsDone(w, i) >= b.sets ? 'done' : ''} aria-current={i === at ? 'step' : undefined}>
          <span>{EXERCISES[b.ex].name}</span>
          <span className="num">
            {W.setsDone(w, i)}/{b.sets}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function Workout({ from, ex }: { from?: { week: number; day: number }; ex?: ExerciseId }) {
  const { go, toast, blocked, paywall } = useApp();
  const [w, put] = useWorkout();
  const [stage, setStage] = useState<Stage>(() => (W.current()?.restUntil ? 'rest' : 'load'));
  const [pend, setPend] = useState<W.WSet | null>(null);
  const [adding, setAdding] = useState(false);
  const [now, setNow] = useState(Date.now());
  useWakeLock(!!w);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  // started from the plan or an exercise card
  const started = useRef(false);
  useEffect(() => {
    if (started.current || w) return;
    started.current = true;
    if (ex) put(W.adHoc(ex));
    else if (from) {
      const d = getPlan()?.days.find((x) => x.week === from.week && x.day === from.day);
      if (d) put(W.fromPlanDay(d));
    }
  }, [from, ex, w, put]);

  const pos = w ? W.position(w) : null;
  const blk = w && pos ? w.blocks[pos.block] : null;
  const last = w?.sets.filter((s) => s.ex === blk?.ex).slice(-1)[0];
  const [kg, setKg] = useState(0);
  useEffect(() => {
    if (blk) setKg(last?.kg ?? blk.kg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blk?.ex, pos?.block]);

  // the rest timer: counts down to restUntil, then beeps and moves on to the next set
  useEffect(() => {
    if (stage !== 'rest' || !w?.restUntil) return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= w.restUntil!) {
        clearInterval(t);
        beep();
        if ('speechSynthesis' in window) {
          const u = new SpeechSynthesisUtterance(tt('Koniec przerwy'));
          u.lang = LOCALE;
          speechSynthesis.speak(u);
        }
        put({ ...w, restUntil: undefined });
        setStage(W.position(w) ? 'load' : 'summary');
      }
    }, 250);
    return () => clearInterval(t);
  }, [stage, w, put]);

  if (!w)
    return (
      <div className="wrap">
        <button className="back" onClick={() => go({ name: 'home' })}>
          <Icon.back /> {' '}{tt('Trening')}</button>
        <div className="top">
          <div>
            <h1>{tt('Tryb treningu')}</h1>
            <p className="lede">{tt('Ciężar, nagranie serii, potwierdzenie powtórzeń, przerwa i następna seria, aż do podsumowania.')}</p>
          </div>
        </div>
        <Start onStart={put} />
      </div>
    );

  const end = () => {
    const done = W.finish(w);
    put(null);
    if (done.sets.length) toast(tt('Trening zapisany'));
    go({ name: 'history' });
  };

  const save = (s: W.WSet) => {
    if (!blk || !pos) return;
    if (EXERCISES[s.ex].usesLoad) setLoad(s.ex, s.kg);
    const next = W.addSet(w, s);
    const more = W.position(next);
    put(more ? { ...next, restUntil: Date.now() + blk.rest * 1000 } : next);
    setPend(null);
    setNow(Date.now());
    setStage(more ? 'rest' : 'summary');
  };

  const recorded = async (a: Analysis, thumbs: string[]) => {
    if (!blk) return;
    const id = newId();
    recordUse();
    await saveSession({ id, createdAt: Date.now(), analysis: a, thumbs });
    window.dispatchEvent(new Event('pion:sessions'));
    setPend({ ex: blk.ex, kg, detected: a.reps.length, reps: a.reps.length, score: a.score, session: id, at: Date.now() });
    setStage('confirm');
  };

  const header = (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="back" onClick={() => go({ name: 'home' })}>
          <Icon.back /> {' '}{tt('Trening')}</button>
        <span className="small muted num">{ttf('{0} min', Math.max(0, Math.floor((now - w.startedAt) / 60000)))}</span>
      </div>
      <Progress w={w} at={pos?.block ?? -1} />
    </>
  );

  if (stage === 'summary' || !pos || !blk) {
    const sm = W.summary(w);
    return (
      <div className="wrap">
        {header}
        <h1 style={{ marginTop: 12 }}>{tt('Podsumowanie treningu')}</h1>
        <div className="stats" style={{ marginTop: 16 }}>
          <div className="stat">
            <b>{sm.minutes} min</b>
            <span>{tt('czas')}</span>
          </div>
          <div className="stat">
            <b>{sm.sets}</b>
            <span>{tt('serie')}</span>
          </div>
          <div className="stat">
            <b>{sm.reps}</b>
            <span>{tt('powtórzenia')}</span>
          </div>
          <div className="stat">
            <b>{kgText(sm.volume)}</b>
            <span>{tt('objętość (ciężar × powtórzenia)')}</span>
          </div>
          {sm.score !== null && (
            <div className="stat">
              <b>{sm.score}/100</b>
              <span>{tt('średnia ocena techniki')}</span>
            </div>
          )}
        </div>
        {sm.perEx.length > 0 && (
          <div className="tablewrap" style={{ marginTop: 16 }}>
            <table>
              <thead>
                <tr>
                  <th className="l">{tt('Ćwiczenie')}</th>
                  <th>{tt('Serie')}</th>
                  <th>{tt('Powt.')}</th>
                  <th>{tt('Najwięcej')}</th>
                </tr>
              </thead>
              <tbody>
                {sm.perEx.map((p) => (
                  <tr key={p.ex}>
                    <td className="l">{EXERCISES[p.ex].name}</td>
                    <td className="num">{p.sets}</td>
                    <td className="num">{p.reps}</td>
                    <td className="num">{EXERCISES[p.ex].usesLoad ? kgText(p.top) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="actions" style={{ marginTop: 20 }}>
          {pos && (
            <button className="btn" onClick={() => setStage('load')}>
              {tt('Wróć do treningu')}</button>
          )}
          <button className="btn primary" onClick={end}>
            {w.sets.length ? tt('Zakończ i zapisz') : tt('Zakończ bez zapisu')}</button>
          <button
            className="btn"
            onClick={() => {
              setAdding(true);
              setStage('load');
            }}
          >
            {tt('Dodaj ćwiczenie')}</button>
        </div>
        {adding && <AddExercise onPick={(e) => (put(W.addBlock(w, e)), setAdding(false))} onClose={() => setAdding(false)} />}
      </div>
    );
  }

  const e = EXERCISES[blk.ex];
  const target = blk.reps ? ttf('{0} powtórzeń', blk.reps) : tt('do zapasu z planu');
  const prof = { ...getProfile(), loadKg: e.usesLoad ? kg : 0 };

  if (stage === 'record')
    return (
      <div className="wrap">
        {header}
        <h1 className="as-h2" style={{ margin: '8px 0 12px' }}>
          {ttf('{0}, seria {1} z {2}', e.name, pos.set, blk.sets)}
          {e.usesLoad ? `, ${kgText(kg)}` : ''}
        </h1>
        <LiveCam ex={blk.ex} profile={prof} onDone={recorded} doneLabel={tt('Koniec serii')}>
          <button className="btn ghost" onClick={() => setStage('load')}>
            {tt('Anuluj nagrywanie')}</button>
        </LiveCam>
      </div>
    );

  if (stage === 'confirm' && pend)
    return (
      <div className="wrap">
        {header}
        <div className="panel form wk-card">
          <h1 className="as-h2">{ttf('{0}, seria {1} z {2}', e.name, pos.set, blk.sets)}</h1>
          {pend.detected !== null && (
            <p className="muted">
              {ttf('Kamera policzyła {0} powt.', pend.detected)}
              {pend.score !== null ? ttf(', technika {0}/100', pend.score) : ''}
            </p>
          )}
          <Stepper id="w-reps" label={tt('Ile powtórzeń w serii?')} value={pend.reps} step={1} min={0} max={100} onChange={(v) => setPend({ ...pend, reps: Math.round(v) })} />
          {e.usesLoad && <Stepper id="w-kg2" label={tt('Ciężar')} value={pend.kg} step={2.5} min={0} max={500} unit="kg" onChange={(v) => setPend({ ...pend, kg: v })} />}
          <div className="actions">
            <button className="btn primary" onClick={() => save(pend)}>
              {tt('Zapisz serię')}</button>
            {pend.session && (
              <button className="btn" onClick={() => go({ name: 'report', id: pend.session! })}>
                {tt('Zobacz analizę')}</button>
            )}
          </div>
        </div>
      </div>
    );

  if (stage === 'rest' && w.restUntil) {
    const left = Math.ceil((w.restUntil - now) / 1000);
    const total = blk.rest;
    const nxt = W.position(w);
    const nb = nxt ? w.blocks[nxt.block] : null;
    return (
      <div className="wrap">
        {header}
        <div className="panel wk-card wk-rest">
          <h1 className="as-h3">{tt('Przerwa')}</h1>
          <div className="wk-timer" role="timer" aria-live="off">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="54" className="track" />
              <circle cx="60" cy="60" r="54" className="bar" style={{ strokeDasharray: 339.3, strokeDashoffset: 339.3 * (1 - Math.max(0, left) / Math.max(1, total)) }} />
            </svg>
            <span className="num">{mmss(left)}</span>
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn" onClick={() => put({ ...w, restUntil: w.restUntil! - 15000 })}>
              −15 s</button>
            <button className="btn" onClick={() => put({ ...w, restUntil: w.restUntil! + 30000 })}>
              +30 s</button>
            <button
              className="btn primary"
              onClick={() => {
                put({ ...w, restUntil: undefined });
                setStage('load');
              }}
            >
              {tt('Pomiń przerwę')}</button>
          </div>
          {nb && nxt && (
            <p className="muted" style={{ textAlign: 'center' }}>
              {ttf('Następnie: {0}, seria {1} z {2}', EXERCISES[nb.ex].name, nxt.set, nb.sets)}
              {EXERCISES[nb.ex].usesLoad ? `, ${kgText(w.sets.filter((s) => s.ex === nb.ex).slice(-1)[0]?.kg ?? nb.kg)}` : ''}
            </p>
          )}
        </div>
      </div>
    );
  }

  // stage 'load': choose the weight, then record or log the set
  const why = blocked(blk.ex);
  return (
    <div className="wrap">
      {header}
      <div className="panel form wk-card">
        <div>
          <div className="small muted">{ttf('Seria {0} z {1}', pos.set, blk.sets)}</div>
          <h1 className="as-h2">{e.name}</h1>
          <p className="muted">
            {ttf('Cel: {0}', target)}
            {last ? ttf('. Poprzednia seria: {0} × {1}', last.reps, e.usesLoad ? kgText(last.kg) : tt('bez obciążenia')) : ''}
          </p>
        </div>
        {e.usesLoad && <Stepper id="w-kg" label={tt('Ciężar')} value={kg} step={2.5} min={0} max={500} unit="kg" onChange={setKg} />}
        <div className="actions">
          <button className="btn primary" onClick={() => (why ? paywall(why) : setStage('record'))}>
            <Icon.camera /> {' '}{tt('Nagrywaj serię')}
            {why && <Icon.lock />}
          </button>
          <button
            className="btn"
            onClick={() => {
              setPend({ ex: blk.ex, kg, detected: null, reps: blk.reps || last?.reps || 8, score: null, at: Date.now() });
              setStage('confirm');
            }}
          >
            {tt('Zapisz bez nagrania')}</button>
        </div>
        <p className="fine">{e.camera}</p>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn ghost" onClick={() => put(W.extraSet(w, pos.block))}>
          {tt('Dodatkowa seria')}</button>
        <button className="btn ghost" onClick={() => put(W.skipBlock(w, pos.block))}>
          {tt('Pomiń to ćwiczenie')}</button>
        <button className="btn ghost" onClick={() => setAdding(true)}>
          {tt('Dodaj ćwiczenie')}</button>
        <button className="btn ghost" onClick={() => setStage('summary')}>
          {tt('Zakończ trening')}</button>
      </div>
      {adding && <AddExercise onPick={(x) => (put(W.addBlock(w, x)), setAdding(false))} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddExercise({ onPick, onClose }: { onPick: (ex: ExerciseId) => void; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="add-t" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 id="add-t">{tt('Dodaj ćwiczenie')}</h2>
          <button className="btn ghost" onClick={onClose}>
            {tt('Zamknij')}</button>
        </div>
        <div className="wk-pick">
          {EXERCISE_LIST.map((e) => (
            <button key={e.id} className="btn" onClick={() => onPick(e.id)}>
              {e.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
