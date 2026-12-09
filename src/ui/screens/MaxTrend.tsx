// Estimated 1RM over time for one lift, from the bar speed in the user's recordings, with a choice of period.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../App';
import type { ExerciseId } from '../../engine/types';
import { LIFTS, e1rmTrend } from '../../engine/vbt';
import type { SessionMeta } from '../../store/db';
import { DS, LOCALE, tt, ttf } from '../../i18n';

const RANGES = [
  { id: '1m', days: 31, label: () => tt('1 mies.') },
  { id: '3m', days: 92, label: () => tt('3 mies.') },
  { id: '6m', days: 183, label: () => tt('6 mies.') },
  { id: '1y', days: 366, label: () => tt('Rok') },
  { id: 'all', days: Infinity, label: () => tt('Wszystko') },
] as const;
type Range = (typeof RANGES)[number]['id'];
const KEY = 'pion.maxRange';

const kg = (x: number) => `${Math.round(x)} kg`;
const signed = (x: number, unit: string) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toFixed(unit === '%' ? 1 : 0).replace('.', DS)}${unit === '%' ? '%' : ' kg'}`;

export function MaxTrend({ ex, rows, now = Date.now() }: { ex: ExerciseId; rows: SessionMeta[]; now?: number }) {
  const { plan, paywall } = useApp();
  const [range, setRange] = useState<Range>(() => (RANGES.find((r) => r.id === localStorage.getItem(KEY))?.id ?? '3m'));
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const trend = useMemo(
    () => e1rmTrend(ex, rows.filter((r) => r.exercise === ex && !r.sample && r.fresh !== null && r.loadKg > 0).map((r) => ({ loadKg: r.loadKg, v: r.fresh!, at: r.createdAt }))),
    [ex, rows],
  );
  if (!LIFTS[ex]) return null;
  const span = RANGES.find((r) => r.id === range)!.days;
  const shown = trend.filter((p) => now - p.at <= span * 864e5);
  const pick = (r: Range) => {
    setRange(r);
    localStorage.setItem(KEY, r);
  };

  const head = (
    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 12 }}>
      <h2 id="mt-h">{tt('Szacowane maksimum (1RM)')}</h2>
      {plan.active && trend.length > 0 && (
        <div className="seg tight" role="radiogroup" aria-label={tt('Okres')}>
          {RANGES.map((r) => (
            <button key={r.id} role="radio" aria-checked={range === r.id} onClick={() => pick(r.id)}>
              {r.label()}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (!plan.active)
    return (
      <section className="section panel" aria-labelledby="mt-h">
        {head}
        <p className="muted" style={{ marginBottom: 12 }}>{tt('Z prędkości sztangi w Twoich seriach: ile podniesiesz na jedno powtórzenie i jak to się zmienia.')}</p>
        <button className="btn" onClick={() => paywall(tt('Prędkość, moc i zmęczenie są w planie Pro.'))}>
          {tt('Zobacz w planie Pro')}</button>
      </section>
    );

  if (!trend.length)
    return (
      <section className="section panel" aria-labelledby="mt-h">
        {head}
        <p className="muted">{tt('Pojawi się po pierwszej serii z ciężarem: wpisz ciężar przed analizą, a Pion policzy maksimum z prędkości sztangi.')}</p>
      </section>
    );

  const last = shown[shown.length - 1] ?? null;
  const first = shown[0] ?? null;
  const best = shown.length ? shown.reduce((a, b) => (b.kg > a.kg ? b : a)) : null;
  const diff = last && first && shown.length > 1 ? last.kg - first.kg : null;

  // chart: time on x, kg on y; the line is the estimate, grey dots the loads actually lifted
  const H = 220, m = { l: 48, r: 16, t: 16, b: 30 };
  const t0 = shown.length ? (span === Infinity ? shown[0].at : now - span * 864e5) : now;
  const t1 = now;
  const vals = shown.flatMap((p) => [p.kg, p.loadKg]);
  const lo = vals.length ? Math.floor((Math.min(...vals) * 0.95) / 5) * 5 : 0;
  const hi = vals.length ? Math.ceil((Math.max(...vals) * 1.03) / 5) * 5 : 100;
  const X = (t: number) => m.l + ((t - t0) / Math.max(864e5, t1 - t0)) * (w - m.l - m.r);
  const Y = (v: number) => m.t + ((hi - v) / Math.max(5, hi - lo)) * (H - m.t - m.b);
  const step = Math.max(5, Math.ceil((hi - lo) / 4 / 5) * 5);
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  const date = (t: number) => new Date(t).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });

  return (
    <section className="section panel" aria-labelledby="mt-h">
      {head}
      <div className="stats" style={{ marginBottom: 14 }}>
        <div className="stat">
          <b>{last ? kg(last.kg) : '–'}</b>
          <span>{tt('teraz, szacunek')}</span>
        </div>
        <div className="stat">
          <b className={diff !== null ? (diff > 0.5 ? 'up' : diff < -0.5 ? 'down' : '') : ''}>{diff !== null ? signed(diff, 'kg') : '–'}</b>
          <span>{diff !== null && first ? ttf('zmiana w okresie ({0})', signed((diff / first.kg) * 100, '%')) : tt('zmiana w okresie')}</span>
        </div>
        <div className="stat">
          <b>{best ? kg(best.kg) : '–'}</b>
          <span>{tt('najwyżej w okresie')}</span>
        </div>
        <div className="stat">
          <b>{shown.length}</b>
          <span>{tt('serii z ciężarem')}</span>
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="muted">{tt('W tym okresie nie ma serii z ciężarem. Wybierz dłuższy okres.')}</p>
      ) : (
        <div className="fig" ref={ref} style={{ minHeight: H }}>
          <svg role="img" aria-label={ttf('Szacowane maksimum: od {0} do {1}', kg(first!.kg), kg(last!.kg))}>
            {ticks.map((v) => (
              <g key={v}>
                <line x1={m.l} x2={w - m.r} y1={Y(v)} y2={Y(v)} stroke="var(--line)" />
                <text x={m.l - 8} y={Y(v) + 5} textAnchor="end">
                  {v}
                </text>
              </g>
            ))}
            {shown.map((p) => (
              <circle key={'l' + p.at} cx={X(p.at)} cy={Y(p.loadKg)} r="3.5" fill="var(--muted)" opacity="0.55" />
            ))}
            {shown.length > 1 && <polyline fill="none" stroke="var(--plate)" strokeWidth="3" strokeLinejoin="round" points={shown.map((p) => `${X(p.at)},${Y(p.kg)}`).join(' ')} />}
            {shown.map((p) => (
              <circle key={p.at} cx={X(p.at)} cy={Y(p.kg)} r="5" fill={p.method === 'profile' ? 'var(--plate)' : 'var(--bg)'} stroke="var(--plate)" strokeWidth="3">
                <title>{`${date(p.at)}: ${kg(p.kg)} (${p.method === 'profile' ? tt('profil z kilku serii') : tt('z jednej serii')}), ${tt('ciężar')} ${kg(p.loadKg)}`}</title>
              </circle>
            ))}
            <text x={m.l} y={H - 8} textAnchor="start">{date(t0)}</text>
            <text x={w - m.r} y={H - 8} textAnchor="end">{date(t1)}</text>
          </svg>
        </div>
      )}
      <p className="small muted" style={{ marginTop: 10 }}>
        {tt('Linia: szacowane maksimum z serii z ostatnich 6 tygodni przed każdym dniem. Pełne kropki: profil z kilku ciężarów, puste: z jednej serii. Szare: ciężar, z którym była seria. To szacunek z wideo, zwykle w granicach kilku do kilkunastu procent.')}
      </p>
    </section>
  );
}
