import { FREE_EDITION } from '../../edition';
import { MaxTrend } from './MaxTrend';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../App';
import { EXERCISES } from '../../engine/exercises';
import type { ExerciseId } from '../../engine/types';
import { listSessions, type SessionMeta } from '../../store/db';
import { getCardio, type Cardio } from '../../store/training';
import { finished, summary } from '../../store/workout';
import { accountsAvailable, currentUser } from '../../auth/account';
import { anyProvider, SignIn, useProviders, useUser } from './SignIn';
import { tt, ttf, LOCALE, DS } from '../../i18n';

export const scoreClass = (s: number | null) => (s === null ? '' : s >= 80 ? 's-good' : s >= 60 ? 's-warn' : 's-bad');
export const fmtDate = (t: number) =>
  new Date(t).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function useSessions() {
  const [rows, setRows] = useState<SessionMeta[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      listSessions()
        .then((r) => live && setRows(r))
        .catch(() => live && setRows([]));
    load();
    window.addEventListener('pion:sessions', load);
    return () => {
      live = false;
      window.removeEventListener('pion:sessions', load);
    };
  }, []);
  return rows;
}

export function SessionList({ limit, rows: given }: { limit?: number; rows?: SessionMeta[] }) {
  const { go, plan } = useApp();
  const all = useSessions();
  const rows = given ?? all;
  if (!rows) return <p className="muted">{tt('Wczytywanie…')}</p>;
  if (!rows.length)
    return (
      <div className="panel">
        <p>{tt('Tu pojawią się Twoje analizy. Wszystko zostaje na tym urządzeniu: wynik, szkielet ruchu, kadry powtórzeń i nagranie (możesz to wyłączyć w Koncie).')}</p>
      </div>
    );
  const cap = plan.active ? Infinity : 5;
  return (
    <div className="list">
      {rows.slice(0, limit ?? rows.length).map((r, i) => {
        const locked = !r.sample && i >= cap;
        return (
          <button key={r.id} className="item" onClick={() => go({ name: 'report', id: r.id })} disabled={locked} aria-disabled={locked}>
            {r.thumb ? <img className="th" src={r.thumb} alt="" /> : <div className="th" />}
            <div>
              <div className="t">
                {EXERCISES[r.exercise].name}
                {r.sample && <span className="tag">{tt('przykład')}</span>}
              </div>
              <div className="s">
                {fmtDate(r.createdAt)}, {ttf('{0} powt.', r.reps)}{r.loadKg && EXERCISES[r.exercise].usesLoad ? `, ${r.loadKg} kg` : ''}
                {locked ? tt(', starsze analizy w planie Pro') : ''}
              </div>
            </div>
            <span className={`score-pill ${scoreClass(r.score)}`}>{r.score ?? '–'}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Score of each session over time for one exercise. */
function Trend({ rows }: { rows: SessionMeta[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pts = [...rows].filter((r) => r.score !== null).reverse();
  const H = 220, m = { l: 36, r: 16, t: 16, b: 30 };
  if (pts.length < 2) return <p className="muted">{tt('Trend pojawi się po drugiej analizie tego ćwiczenia.')}</p>;
  const x = (i: number) => m.l + (i * (w - m.l - m.r)) / (pts.length - 1);
  const y = (s: number) => m.t + ((100 - s) * (H - m.t - m.b)) / 60;
  const ys = [100, 80, 60, 40].filter((v) => v >= 40);
  const clampS = (s: number) => Math.max(40, s);
  return (
    <div className="fig" ref={ref} style={{ minHeight: H }}>
      <svg role="img" aria-label={tt('Wynik techniki w kolejnych sesjach')}>
        {ys.map((v) => (
          <g key={v}>
            <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={m.l - 8} y={y(v) + 5} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        <polyline
          fill="none"
          stroke="var(--plate)"
          strokeWidth="3"
          points={pts.map((p, i) => `${x(i)},${y(clampS(p.score!))}`).join(' ')}
        />
        {pts.map((p, i) => (
          <circle key={p.id} cx={x(i)} cy={y(clampS(p.score!))} r="5" fill="var(--bg)" stroke="var(--plate)" strokeWidth="3" />
        ))}
        {pts.map((p, i) =>
          i === 0 || i === pts.length - 1 || (w > 520 && i % Math.ceil(pts.length / 6) === 0) ? (
            <text key={'d' + p.id} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}>
              {new Date(p.createdAt).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' })}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}

const CARDIO_NAME: Record<string, string> = { Run: tt('Bieg'), Ride: tt('Rower'), Walk: tt('Marsz'), Hike: tt('Wędrówka'), Swim: tt('Pływanie'), Rowing: tt('Wioślarz'), VirtualRide: tt('Rower (trenażer)'), VirtualRun: tt('Bieg (bieżnia)'), Elliptical: tt('Orbitrek') };
export const cardioName = (t: string) => CARDIO_NAME[t] ?? t;
const num = (v: number) => Math.round(v).toLocaleString(LOCALE);

/** Training days: every analysis and imported cardio activity, grouped by date, with the day's volume. */
function Journal({ rows }: { rows: SessionMeta[] }) {
  const { go } = useApp();
  const [cardio, setCardio] = useState<Cardio[]>(getCardio);
  useEffect(() => {
    const on = () => setCardio(getCardio());
    window.addEventListener('pion:training', on);
    return () => window.removeEventListener('pion:training', on);
  }, []);
  const days = useMemo(() => {
    const m = new Map<string, { t: number; s: SessionMeta[]; c: Cardio[] }>();
    const at = (t: number) => {
      const k = new Date(t).toDateString();
      if (!m.has(k)) m.set(k, { t, s: [], c: [] });
      return m.get(k)!;
    };
    for (const r of rows) if (!r.sample) at(r.createdAt).s.push(r);
    for (const c of cardio) at(c.start).c.push(c);
    return [...m.values()].sort((a, b) => b.t - a.t).slice(0, 14);
  }, [rows, cardio]);
  if (!days.length) return null;
  return (
    <section className="section">
      <h2 style={{ marginBottom: 12 }}>{tt('Dziennik')}</h2>
      <div className="log">
        {days.map((d) => {
          const sets = d.s.reduce((a, r) => a + Math.max(1, r.sets.length), 0);
          const reps = d.s.reduce((a, r) => a + r.reps, 0);
          const vol = d.s.reduce((a, r) => a + (EXERCISES[r.exercise].usesLoad ? r.loadKg * r.reps : 0), 0);
          const min = d.c.reduce((a, c) => a + c.movingS / 60, 0);
          const sum = [
            sets ? `${sets} ${sets === 1 ? tt('seria') : sets < 5 ? tt('serie') : tt('serii')}` : '',
            reps ? ttf('{0} powt.', reps) : '',
            vol ? ttf('{0} kg objętości', num(vol)) : '',
            min ? ttf('{0} min cardio', num(min)) : '',
          ].filter(Boolean);
          return (
            <div className="log-day" key={d.t}>
              <h3>{new Date(d.t).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
              <p className="log-sum">{sum.join(' · ')}</p>
              <div className="list">
                {d.s.map((r) => (
                  <button key={r.id} className="item" onClick={() => go({ name: 'report', id: r.id })}>
                    {r.thumb ? <img className="th" src={r.thumb} alt="" /> : <div className="th" />}
                    <div>
                      <div className="t">{EXERCISES[r.exercise].name}</div>
                      <div className="s">
                        {ttf('{0} powt.', r.sets.length > 1 ? r.sets.join(' + ') : r.reps)}
                        {r.loadKg && EXERCISES[r.exercise].usesLoad ? `, ${r.loadKg} kg` : ''}
                        {r.fresh ? `, ${r.fresh.toFixed(2).replace('.', DS)} m/s` : ''}
                      </div>
                    </div>
                    <span className={`score-pill ${scoreClass(r.score)}`}>{r.score ?? '–'}</span>
                  </button>
                ))}
                {d.c.map((c) => (
                  <div key={c.id} className="item static" style={{ gridTemplateColumns: '64px minmax(0,1fr) auto' }}>
                    <div className="cardio-ic">{cardioName(c.type).slice(0, 4)}</div>
                    <div>
                      <div className="t">{c.name || cardioName(c.type)}</div>
                      <div className="s">
                        {cardioName(c.type)}, {num(c.movingS / 60)} min
                        {c.distanceM ? `, ${(c.distanceM / 1000).toFixed(1).replace('.', DS)} km` : ''}
                        {c.avgHr ? ttf(', śr. tętno {0}', num(c.avgHr)) : ''}
                      </div>
                    </div>
                    <span className="s strava">{c.kcal ? `${num(c.kcal)} kcal` : tt('Strava')}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function History() {
  const user = useUser();
  const prov = useProviders();
  // the free App Store edition keeps history usable without an account (sign-in stays on the Account tab)
  if (!FREE_EDITION && accountsAvailable() && !user && anyProvider(prov))
    return (
      <div className="wrap">
        <div className="top">
          <div>
            <h1>{tt('Historia')}</h1>
            <p className="lede">{tt('Historia analiz, treningów i postępów jest zapisywana na Twoim koncie.')}</p>
          </div>
        </div>
        <div style={{ maxWidth: 520 }}>
          <SignIn title={tt('Zaloguj się, żeby zobaczyć historię')} lede={tt('Analizy z tego urządzenia trafią na konto po zalogowaniu, więc nic nie zginie. Nagrania wideo zostają na telefonie.')} />
        </div>
      </div>
    );
  return <HistoryList />;
}

function HistoryList() {
  const rows = useSessions();
  const kinds = useMemo(() => [...new Set((rows ?? []).map((r) => r.exercise))], [rows]);
  const [ex, setEx] = useState<ExerciseId | null>(null);
  const cur = ex ?? kinds[0] ?? null;
  const filtered = (rows ?? []).filter((r) => !cur || r.exercise === cur);
  const scores = filtered.map((r) => r.score).filter((s): s is number => s !== null);
  return (
    <div className="wrap">
      <div className="top">
        <div>
          <h1>{tt('Historia')}</h1>
          <p className="lede">{accountsAvailable() && currentUser() ? tt('Wynik techniki w kolejnych sesjach, zapisany na Twoim koncie.') : tt('Wynik techniki w kolejnych sesjach. Dane są tylko na tym urządzeniu.')}</p>
        </div>
        {kinds.length > 1 && (
          <div className="seg" role="group" aria-label={tt('Ćwiczenie')}>
            {kinds.map((k) => (
              <button key={k} aria-pressed={k === cur} onClick={() => setEx(k)}>
                {EXERCISES[k].name}
              </button>
            ))}
          </div>
        )}
      </div>
      {cur && (
        <div className="two" style={{ marginBottom: 32, alignItems: 'start' }}>
          <div className="panel">
            <h2 style={{ marginBottom: 12 }}>{EXERCISES[cur].name}</h2>
            <Trend rows={filtered} />
          </div>
          <div className="stats">
            <div className="stat">
              <b>{filtered.length}</b>
              <span>{tt('sesji')}</span>
            </div>
            <div className="stat">
              <b>{filtered.reduce((a, r) => a + r.reps, 0)}</b>
              <span>{tt('powtórzeń')}</span>
            </div>
            <div className="stat">
              <b>{scores.length ? Math.max(...scores) : '–'}</b>
              <span>{tt('najlepszy wynik')}</span>
            </div>
            <div className="stat">
              <b>{scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : '–'}</b>
              <span>{tt('średni wynik')}</span>
            </div>
          </div>
        </div>
      )}
      {cur && <MaxTrend ex={cur} rows={rows ?? []} />}
      <Workouts />
      <SessionList rows={filtered} />
      <Journal rows={rows ?? []} />
    </div>
  );
}

/** Finished workouts from workout mode, newest first. */
function Workouts() {
  const [list, setList] = useState(finished);
  useEffect(() => {
    const on = () => setList(finished());
    window.addEventListener('pion:workout', on);
    return () => window.removeEventListener('pion:workout', on);
  }, []);
  if (!list.length) return null;
  return (
    <section className="section" aria-labelledby="h-wk">
      <h2 id="h-wk" style={{ marginBottom: 12 }}>{tt('Treningi')}</h2>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th className="l">{tt('Data')}</th>
              <th className="l">{tt('Ćwiczenia')}</th>
              <th>{tt('Serie')}</th>
              <th>{tt('Powt.')}</th>
              <th>{tt('Objętość')}</th>
              <th>{tt('Czas')}</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, 20).map((w) => {
              const sm = summary(w);
              return (
                <tr key={w.id}>
                  <td className="l">{fmtDate(w.startedAt)}</td>
                  <td className="l">{sm.perEx.map((p) => EXERCISES[p.ex].name).join(', ')}</td>
                  <td className="num">{sm.sets}</td>
                  <td className="num">{sm.reps}</td>
                  <td className="num">{sm.volume ? `${sm.volume} kg` : '–'}</td>
                  <td className="num">{sm.minutes} min</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
