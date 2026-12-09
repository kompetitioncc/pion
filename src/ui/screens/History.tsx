import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../App';
import { EXERCISES } from '../../engine/exercises';
import type { ExerciseId } from '../../engine/types';
import { listSessions, type SessionMeta } from '../../store/db';

export const scoreClass = (s: number | null) => (s === null ? '' : s >= 80 ? 's-good' : s >= 60 ? 's-warn' : 's-bad');
export const fmtDate = (t: number) =>
  new Date(t).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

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
  if (!rows) return <p className="muted">Wczytywanie…</p>;
  if (!rows.length)
    return (
      <div className="panel">
        <p>Tu pojawią się Twoje analizy. Nagrania nie są zapisywane: zostaje tylko szkielet ruchu, wynik i po jednym kadrze z każdego powtórzenia.</p>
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
                {r.sample && <span className="tag">Przykład</span>}
              </div>
              <div className="s">
                {fmtDate(r.createdAt)}, {r.reps} powt.{r.loadKg && EXERCISES[r.exercise].usesLoad ? `, ${r.loadKg} kg` : ''}
                {locked ? ', starsze analizy w planie Pro' : ''}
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
  if (pts.length < 2) return <p className="muted">Trend pojawi się po drugiej analizie tego ćwiczenia.</p>;
  const x = (i: number) => m.l + (i * (w - m.l - m.r)) / (pts.length - 1);
  const y = (s: number) => m.t + ((100 - s) * (H - m.t - m.b)) / 60;
  const ys = [100, 80, 60, 40].filter((v) => v >= 40);
  const clampS = (s: number) => Math.max(40, s);
  return (
    <div className="fig" ref={ref} style={{ minHeight: H }}>
      <svg role="img" aria-label="Wynik techniki w kolejnych sesjach">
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
              {new Date(p.createdAt).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}

export function History() {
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
          <h1>Historia</h1>
          <p className="lede">Wynik techniki w kolejnych sesjach. Dane są tylko na tym urządzeniu.</p>
        </div>
        {kinds.length > 1 && (
          <div className="seg" role="group" aria-label="Ćwiczenie">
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
              <span>sesji</span>
            </div>
            <div className="stat">
              <b>{filtered.reduce((a, r) => a + r.reps, 0)}</b>
              <span>powtórzeń</span>
            </div>
            <div className="stat">
              <b>{scores.length ? Math.max(...scores) : '–'}</b>
              <span>najlepszy wynik</span>
            </div>
            <div className="stat">
              <b>{scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : '–'}</b>
              <span>średni wynik</span>
            </div>
          </div>
        </div>
      )}
      <SessionList rows={filtered} />
    </div>
  );
}
