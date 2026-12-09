import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../App';
import { EXERCISES } from '../../engine/exercises';
import { median } from '../../engine/geometry';
import type { Analysis, Rep, Status } from '../../engine/types';
import { deleteSession, getSession, getVideo, type Session } from '../../store/db';
import { Icon } from '../icons';
import { ctxOf, drawOverlayAt, ghostShown } from '../overlay';
import { fmtDate, scoreClass, useSessions } from './History';
import { estimateRIR, freshVelocity, pctOf1RM, rirText, setAdvice, setsOf, zoneOf } from '../../engine/vbt';
import { getGoal, maxima } from '../../store/training';
import { sentId, uploadSession } from '../../integrations/strava';
import { useStrava } from './StravaPanel';
import { tt, ttf, DS } from '../../i18n';
import { BETA } from '../../billing/billing';
import { FEATURES, FREE_EDITION } from '../../edition';
import { BugSheet, HelpModel } from './Feedback';
import { consistencyOf, tutOf } from '../../engine/setstats';
import { recordsOf } from '../../store/records';
import { ExportSheet } from './ExportSheet';

export const f1 = (v: number) => v.toFixed(1).replace('.', DS);
export const f2 = (v: number) => v.toFixed(2).replace('.', DS);
const statusOf = (s: number): Status => (s >= 80 ? 'good' : s >= 60 ? 'warn' : 'bad');
export function verdict(s: number | null) {
  if (s === null) return tt('Brak pełnych powtórzeń');
  if (s >= 85) return tt('Bardzo dobra technika');
  if (s >= 70) return tt('Dobra technika, jest co dopracować');
  if (s >= 55) return tt('Technika wymaga pracy');
  return tt('Popraw technikę, zanim dołożysz ciężaru');
}
export function fatigue(vl: number) {
  if (vl < 0.1) return tt('mięśnie świeże');
  if (vl < 0.2) return tt('umiarkowane zmęczenie');
  if (vl < 0.3) return tt('wysokie zmęczenie');
  return tt('blisko upadku mięśniowego');
}
export const tempo = (r: { ecc: number; pause: number; con: number }) => `${f1(r.ecc)}–${f1(r.pause)}–${f1(r.con)}`;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** The recording (kept on the device) with the lines drawn on it, or a skeleton replay when it was not kept. */
function Player({ a, url, rep, onTime }: { a: Analysis; url?: string; rep: Rep | null; onTime: (t: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [t, setT] = useState(rep?.tStart ?? a.frames[0]?.t ?? 0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);
  const [ghost, setGhost] = useState(true);
  const [labels, setLabels] = useState(true);
  const t0 = a.frames[0]?.t ?? 0, t1 = a.frames[a.frames.length - 1]?.t ?? 0;
  const hasGhost = ghostShown(a);
  const ghostHidden = !hasGhost && !!EXERCISES[a.exercise].ghost?.views.includes(a.view);

  const draw = useCallback(
    (time: number) => {
      const c = canvas.current;
      if (!c) return;
      const g = c.getContext('2d')!;
      if (c.width !== a.width) {
        c.width = a.width;
        c.height = a.height;
      }
      const v = video.current;
      if (v && v.readyState >= 2) {
        g.drawImage(v, 0, 0, c.width, c.height);
      } else {
        g.fillStyle = '#16181c';
        g.fillRect(0, 0, c.width, c.height);
        const f = a.frames.find((x) => x.pose);
        if (f?.pose) {
          const ctx = ctxOf(a);
          const floor = Math.max(f.pose[27 + ctx.side].y, f.pose[29 + ctx.side].y) + 8;
          g.fillStyle = '#23262b';
          g.fillRect(0, floor, c.width, c.height - floor);
        }
      }
      drawOverlayAt(g, a, time, { ghost, labels });
    },
    [a, ghost, labels],
  );

  useEffect(() => {
    const v = video.current;
    if (v) v.playbackRate = speed;
  }, [speed, url]);

  const tRef = useRef(t);
  const playRef = useRef(playing);
  playRef.current = playing;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const seekTo = (v: number) => {
    tRef.current = v;
    setT(v);
    if (video.current) video.current.currentTime = v;
  };

  useEffect(() => {
    if (rep) seekTo(rep.tStart);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rep]);

  // the time of the frame actually on screen (requestVideoFrameCallback), so the lines never run ahead of the picture
  const shownMedia = useRef<number | null>(null);
  useEffect(() => {
    const v = video.current;
    if (!v || !('requestVideoFrameCallback' in v)) return;
    let id = 0;
    const cb = (_n: number, m: VideoFrameCallbackMetadata) => {
      shownMedia.current = m.mediaTime;
      id = v.requestVideoFrameCallback(cb);
    };
    id = v.requestVideoFrameCallback(cb);
    return () => v.cancelVideoFrameCallback(id);
  }, [url]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let shown = -1;
    const loop = (now: number) => {
      const v = video.current;
      let time = tRef.current;
      if (v) {
        time = !v.paused && shownMedia.current !== null ? shownMedia.current : v.currentTime;
        if (playRef.current && v.paused && !v.ended) v.play().catch(() => setPlaying(false));
        if (!playRef.current && !v.paused) v.pause();
        if (v.ended && playRef.current) setPlaying(false);
      } else if (playRef.current) {
        time += ((now - last) / 1000) * speedRef.current;
        if (time >= t1) time = t0;
      }
      last = now;
      tRef.current = time;
      drawRef.current(time);
      if (Math.abs(time - shown) > 0.03) {
        shown = time;
        setT(time);
        onTime(time);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [t0, t1, onTime]);

  return (
    <div>
      <div className="screen" style={{ ['--ar' as string]: `${a.width}/${a.height}` }}>
        {url && <video ref={video} src={url} muted playsInline preload="auto" style={{ opacity: 0 }} />}
        <canvas ref={canvas} aria-label={tt('Nagranie z nałożonym szkieletem')} />
        <div className="hud">
          <span className="badge">{url ? tt('Twoje nagranie') : tt('Odtworzenie ruchu (nagranie nie zostało zachowane)')}</span>
        </div>
      </div>
      <input
        className="scrub"
        type="range"
        min={t0}
        max={t1}
        step={0.01}
        value={t}
        aria-label={tt('Pozycja w nagraniu')}
        onChange={(e) => {
          setPlaying(false);
          seekTo(Number(e.target.value));
        }}
      />
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn primary" onClick={() => setPlaying((p) => !p)} style={{ minWidth: 120 }}>
          {playing ? tt('Pauza') : tt('Odtwórz')}
        </button>
        <div className="seg" role="group" aria-label={tt('Prędkość odtwarzania')}>
          {[0.25, 0.5, 1].map((s) => (
            <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>
              {String(s).replace('.', DS)}×
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label={tt('Warstwy')}>
          {hasGhost && (
            <button aria-pressed={ghost} onClick={() => setGhost((x) => !x)}>
              {tt('Wzorzec')}</button>
          )}
          <button aria-pressed={labels} onClick={() => setLabels((x) => !x)}>
            {tt('Kąty')}</button>
        </div>
      </div>
      {ghostHidden && <p className="fine" style={{ marginTop: 8 }}>{tt('Wzorzec ukryty: na większości nagrania nie widać goleni i kostek (np. zasłania je talerz), więc nie da się go ustawić w dobrym miejscu.')}</p>}
      {hasGhost && <p className="fine" style={{ marginTop: 8 }}>{tt('Niebieska linia to wzorzec: Twoje proporcje ciała ustawione w poprawnej pozycji dla tej samej fazy ruchu.')}</p>}
    </div>
  );
}

/** The primary movement signal over time with each rep shaded by its score. */
function Trace({ a, sel, onPick }: { a: Analysis; sel: number; onPick: (i: number) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const ex = EXERCISES[a.exercise];
  const H = 260, m = { l: 48, r: 16, t: 28, b: 30 };
  const pts = a.frames.filter((f) => f.s !== null);
  if (!pts.length || !w) return <div className="fig" ref={ref} style={{ minHeight: H }} />;
  const ratio = Math.abs(ex.start) < 3;
  const vals = pts.map((f) => f.s!);
  const lo = Math.min(...vals, ex.turn, ex.start), hi = Math.max(...vals, ex.turn, ex.start);
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t || 1;
  const x = (t: number) => m.l + ((t - t0) / (t1 - t0 || 1)) * (w - m.l - m.r);
  const y = (v: number) => m.t + ((hi - v) / (hi - lo || 1)) * (H - m.t - m.b);
  const fmt = (v: number) => (ratio ? `${Math.round(v * 100)}%` : `${Math.round(v)}°`);
  const ticks = [lo, (lo + hi) / 2, hi];
  const step = Math.max(1, Math.round(pts.length / Math.max(60, w / 2)));
  const line = pts.filter((_, i) => i % step === 0).map((f) => `${x(f.t).toFixed(1)},${y(f.s!).toFixed(1)}`).join(' ');
  const col: Record<Status, string> = { good: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)' };
  return (
    <div className="fig" ref={ref} style={{ minHeight: H }}>
      <svg role="img" aria-label={ttf('{0} w czasie', ex.signalName)}>
        {a.reps.map((r, i) => (
          <g key={r.n} onClick={() => onPick(i)} style={{ cursor: 'pointer' }}>
            <rect x={x(r.tStart)} width={Math.max(2, x(r.tEnd) - x(r.tStart))} y={m.t} height={H - m.t - m.b} fill={col[statusOf(r.score)]} opacity={i === sel ? 0.28 : 0.12} />
            <text x={(x(r.tStart) + x(r.tEnd)) / 2} y={m.t - 8} textAnchor="middle" style={{ fontWeight: i === sel ? 700 : 400 }}>
              {r.n}
            </text>
          </g>
        ))}
        {ticks.map((v, i) => (
          <text key={i} x={m.l - 8} y={y(v) + 5} textAnchor="end">
            {fmt(v)}
          </text>
        ))}
        <line x1={m.l} x2={w - m.r} y1={y(ex.turn)} y2={y(ex.turn)} stroke="var(--plate)" strokeDasharray="5 5" />
        <text x={w - m.r} y={y(ex.turn) - 6} textAnchor="end" style={{ fill: 'var(--plate)' }}>
          {tt('cel')}
        </text>
        <polyline points={line} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
        <text x={m.l} y={H - 8}>0 s</text>
        <text x={w - m.r} y={H - 8} textAnchor="end">
          {f1(t1 - t0)} s
        </text>
      </svg>
    </div>
  );
}

/** Path of the load point per rep, in centimetres, equal scale on both axes. */
function Path({ a, sel }: { a: Analysis; sel: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const ex = EXERCISES[a.exercise];
  const H = 300, pad = 34;
  const ctx = ctxOf(a);
  const k = a.cmPerPx ?? 0;
  const paths = a.reps.map((r) => {
    const out: { x: number; y: number }[] = [];
    const first = a.frames[r.start].pose;
    if (!first) return out;
    const o = ex.load(first, ctx);
    for (let i = r.start; i <= r.end; i++) {
      const p = a.frames[i].pose;
      if (!p) continue;
      const q = ex.load(p, ctx);
      out.push({ x: (q.x - o.x) * k * a.facing, y: (o.y - q.y) * k });
    }
    return out;
  });
  const all = paths.flat();
  if (!all.length || !w) return <div className="fig" ref={ref} style={{ minHeight: H }} />;
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const x0 = Math.min(...xs, -5), x1 = Math.max(...xs, 5), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min((w - pad * 2) / (x1 - x0 || 1), (H - pad * 2) / (y1 - y0 || 1));
  const cx = w / 2 - ((x0 + x1) / 2) * s, cy = H / 2 + ((y0 + y1) / 2) * s;
  const X = (v: number) => cx + v * s, Y = (v: number) => cy - v * s;
  const drift = paths[sel]?.length ? Math.max(...paths[sel].map((p) => Math.abs(p.x))) : 0;
  return (
    <div>
      <div className="fig" ref={ref} style={{ minHeight: H }}>
        <svg role="img" aria-label={tt('Tor ruchu w centymetrach')}>
          <line x1={X(0)} x2={X(0)} y1={pad / 2} y2={H - pad / 2} stroke="var(--plate)" strokeDasharray="5 5" />
          {paths.map((p, i) => (
            <polyline
              key={i}
              points={p.map((q) => `${X(q.x).toFixed(1)},${Y(q.y).toFixed(1)}`).join(' ')}
              fill="none"
              stroke={i === sel ? 'var(--plate)' : 'var(--muted)'}
              strokeOpacity={i === sel ? 1 : 0.35}
              strokeWidth={i === sel ? 3 : 1.5}
            />
          ))}
          <text x={X(0) + 8} y={pad / 2 + 12} style={{ fill: 'var(--plate)' }}>
            {tt('pion od startu')}</text>
          <text x={w - 8} y={H - 8} textAnchor="end">
            {ttf('{0} cm w pionie', Math.round(y1 - y0))}</text>
        </svg>
      </div>
      <p className="small muted">
        {ttf('Powtórzenie {0}: największe odejście od pionu {1} cm ({2}).', sel + 1, Math.round(drift), ex.loadName)}</p>
    </div>
  );
}

/** "2 serie", "5 serii", "22 serie": Polish plural; English has one form for 2+. */
const seriesOf = (n: number) => {
  const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
  return few ? ttf('{0} serie', n) : ttf('{0} serii', n);
};

export function Report({ id }: { id: string }) {
  const { go, videoFor, plan, paywall, toast } = useApp();
  const [s, setS] = useState<Session | null | undefined>(undefined);
  const [sel, setSel] = useState(0);
  const [picked, setPicked] = useState<Rep | null>(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | undefined>(videoFor[id]);
  const [exporting, setExporting] = useState(false);
  const strava = useStrava() && FEATURES.strava;
  const [sent, setSent] = useState<string | null>(() => sentId(id));
  const [sending, setSending] = useState(false);
  const [bug, setBug] = useState(false);
  useEffect(() => {
    getSession(id).then(setS).catch(() => setS(null));
    if (videoFor[id]) return;
    let made: string | undefined;
    getVideo(id)
      .then((b) => {
        if (b) setUrl((made = URL.createObjectURL(b)));
      })
      .catch(() => {});
    return () => {
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, videoFor]);
  const onTime = useCallback(() => {}, []);
  const a = s?.analysis;
  const all = useSessions();
  const vbt = useMemo(() => {
    if (!a) return null;
    const v = freshVelocity(a.reps);
    const sets = setsOf(a.reps);
    const m = maxima((all ?? []).filter((r) => r.exercise === a.exercise))[a.exercise] ?? null;
    // with a load and an estimated max, the share of 1RM comes from those; otherwise from the speed
    const share = a.profile.loadKg > 0 && m ? Math.min(100, (a.profile.loadKg / m.kg) * 100) : null;
    const rir = sets.map((x) => estimateRIR(a.exercise, x, share));
    return { v, zone: v !== null ? zoneOf(a.exercise, v) : null, pct: v !== null ? pctOf1RM(a.exercise, v) : null, sets, max: m, rir };
  }, [a, all]);
  const stats = useMemo(() => {
    if (!a) return null;
    const R = a.reps;
    const mcv = R.map((r) => r.mcv).filter((v): v is number => v !== null);
    const pw = R.map((r) => r.powerW).filter((v): v is number => v !== null);
    const rom = R.map((r) => r.romCm).filter((v): v is number => v !== null);
    return {
      tempo: R.length ? tempo({ ecc: median(R.map((r) => r.ecc)), pause: median(R.map((r) => r.pause)), con: median(R.map((r) => r.con)) }) : '–',
      mcv: mcv.length ? f2(mcv.reduce((x, y) => x + y, 0) / mcv.length) : null,
      pw: pw.length ? Math.round(pw.reduce((x, y) => x + y, 0) / pw.length) : null,
      rom: rom.length ? Math.round(median(rom)) : null,
      maxV: mcv.length ? Math.max(...mcv) : 0,
      tut: tutOf(R),
      cons: consistencyOf(R),
    };
  }, [a]);
  const recs = useMemo(() => recordsOf(id, all ?? []), [id, all]);

  if (s === undefined) return <div className="wrap muted">{tt('Wczytywanie…')}</div>;
  if (!s || !a || !stats)
    return (
      <div className="wrap">
        <h1>{tt('Nie ma tej analizy')}</h1>
        <p className="muted" style={{ marginTop: 8 }}>{tt('Mogła zostać usunięta.')}</p>
        <button className="btn" style={{ marginTop: 16 }} onClick={() => go({ name: 'history' })}>
          {tt('Historia')}</button>
      </div>
    );

  const ex = EXERCISES[a.exercise];
  const rep = a.reps[sel] ?? null;
  const issues = a.findings.filter((f) => f.worst !== 'good');
  const fine = a.findings.filter((f) => f.worst === 'good');
  const pro = plan.active;
  const pick = (i: number) => {
    setSel(i);
    setPicked(a.reps[i]);
  };

  const pdf = async () => {
    if (!pro) return paywall(tt('Raport PDF jest w planie Pro.'));
    setBusy(true);
    try {
      const { makePdf } = await import('../../report/pdf');
      await makePdf(s);
    } catch (e) {
      toast((e as Error).message || tt('Nie udało się utworzyć PDF'));
    } finally {
      setBusy(false);
    }
  };

  const toStrava = async () => {
    setSending(true);
    try {
      setSent(await uploadSession(s));
      toast(tt('Wysłano do Stravy'));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="wrap">
      <button className="back" onClick={() => go({ name: 'history' })}>
        <Icon.back /> {' '}{tt('Historia')}</button>
      <div className="top">
        <div>
          <h1>
            {ex.name}
            {s.sample && <span className="tag">{tt('przykład')}</span>}
          </h1>
          <p className="lede">
            {fmtDate(s.createdAt)}
            {!a.unreliable && ttf(', ujęcie {0}', a.view === 'side' ? tt('z boku') : a.view === 'front' ? tt('z przodu') : tt('pod kątem'))}
            {ex.usesLoad && a.profile.loadKg ? `, ${a.profile.loadKg} kg` : ''}
          </p>
        </div>
        <div className="row">
          {url && !a.unreliable && typeof VideoEncoder !== 'undefined' && (
            <button className="btn" onClick={() => setExporting(true)}>
              <Icon.video /> {tt('Wideo na rolkę')}
            </button>
          )}
          {strava && !s.sample &&
            (sent ? (
              <a className="btn strava" href={`https://www.strava.com/activities/${sent}`} target="_blank" rel="noreferrer">
                {tt('Zobacz na Stravie')}</a>
            ) : (
              <button className="btn" onClick={toStrava} disabled={sending}>
                <Icon.share /> {sending ? tt('Wysyłanie…') : tt('Wyślij do Stravy')}
              </button>
            ))}
          <button className="btn" onClick={pdf} disabled={busy}>
            <Icon.file /> {busy ? tt('Tworzenie PDF…') : tt('Raport PDF')}
            {!pro && <Icon.lock />}
          </button>
          <button
            className="btn ghost danger"
            onClick={async () => {
              await deleteSession(s.id);
              window.dispatchEvent(new Event('pion:sessions'));
              toast(tt('Analiza usunięta'));
              go({ name: 'history' });
            }}
          >
            {tt('Usuń')}</button>
        </div>
      </div>
      {a.unreliable && (
        <div className="err" style={{ marginBottom: 16 }}>
          <p>
            <b>{tt('Tego nagrania nie da się rzetelnie ocenić.')}</b> {a.unreliable}
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" onClick={() => go({ name: 'setup', ex: a.exercise })}>
              {tt('Nagraj ponownie')}</button>
          </div>
        </div>
      )}
      {s.sample && (
        <p className="note info" style={{ marginBottom: 16 }}>
          {tt('To przykładowa analiza wygenerowana na manekinie, żeby pokazać raport. Twoje analizy pojawią się obok.')}</p>
      )}

      {recs.length > 0 && !a.unreliable && (
        <div className="record" role="status">
          <Icon.trophy />
          <div>
            <b>{recs.length > 1 ? tt('Nowe rekordy') : tt('Nowy rekord')}</b>
            {recs.map((r) => (
              <span key={r.kind}>{r.text}</span>
            ))}
          </div>
        </div>
      )}

      <div className="stage">
        <Player a={a} url={url} rep={picked} onTime={onTime} />
        <div className="side">
          {!a.unreliable && (<>
          <div className="score">
            <span className={`big ${a.score === null ? '' : `c-${statusOf(a.score)}`}`} style={{ color: a.score === null ? 'var(--muted)' : `var(--${statusOf(a.score)})` }}>
              {a.score ?? '–'}
            </span>
            <div>
              <div className="verdict">{verdict(a.score)}</div>
              <div className="small muted">{tt('średnia ocena powtórzeń, na 100')}</div>
            </div>
          </div>
          <div className="stats">
            <div className="stat">
              <b>{a.reps.length}</b>
              <span>{ttf('powtórzeń{0}', a.partials ? ttf(', {0} niepełne', a.partials) : '')}</span>
            </div>
            <div className="stat">
              <b>{stats.tempo} s</b>
              <span>{tt('tempo: dół, pauza, góra')}</span>
            </div>
            <div className="stat">
              <b>{Math.round(stats.tut)} s</b>
              <span>{tt('czas pod napięciem')}</span>
            </div>
            <div className="stat">
              <b>{stats.cons !== null ? `${stats.cons}%` : '–'}</b>
              <span>{stats.cons !== null ? tt('powtarzalność ruchu') : tt('powtarzalność (od 3 powt.)')}</span>
            </div>
            {pro ? (
              <>
                <div className="stat">
                  <b>{stats.mcv ? `${stats.mcv} m/s` : '–'}</b>
                  <span>{tt('śr. prędkość koncentryczna')}</span>
                </div>
                <div className="stat">
                  <b>{a.velocityLoss !== null ? `${Math.round(a.velocityLoss * 100)}%` : '–'}</b>
                  <span>{a.velocityLoss !== null ? ttf('spadek prędkości, {0}', fatigue(a.velocityLoss)) : tt('spadek prędkości (od 3 powt.)')}</span>
                </div>
                <div className="stat">
                  <b>{stats.rom !== null ? `${stats.rom} cm` : '–'}</b>
                  <span>{ttf('zakres ruchu ({0})', ex.loadName)}</span>
                </div>
                <div className="stat">
                  <b>{stats.pw !== null ? `${stats.pw} W` : '–'}</b>
                  <span>{tt('śr. moc, szacunek')}</span>
                </div>
              </>
            ) : (
              <button className="stat" style={{ gridColumn: '1 / -1', textAlign: 'left', border: 0, cursor: 'pointer' }} onClick={() => paywall(tt('Prędkość, moc i zmęczenie są w planie Pro.'))}>
                <b>
                  <Icon.lock /> {tt('m/s, W, cm')}
                </b>
                <span>{tt('Prędkość, moc, zakres i spadek prędkości w planie Pro')}</span>
              </button>
            )}
          </div>
          </>)}
          {a.reps.length > 0 && (
            <div>
              <h2 className="as-h3" style={{ marginBottom: 10 }}>{tt('Powtórzenia')}</h2>
              <div className="reps-wrap">
                <div className="reps" role="group" aria-label={tt('Ocena kolejnych powtórzeń')}>
                  {a.reps.map((r, i) => (
                    <button
                      key={r.n}
                      aria-pressed={i === sel}
                      aria-label={ttf('Powtórzenie {0}: {1} na 100', r.n, r.score)}
                      onClick={() => pick(i)}
                      style={{ height: `${Math.max(14, r.score)}%`, background: `var(--${statusOf(r.score)})` }}
                    >
                      <span>{r.n}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {rep && (
            <div className="panel">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h3>{ttf('Powtórzenie {0}', rep.n)}</h3>
                <span className={`score-pill ${scoreClass(rep.score)}`}>{rep.score}</span>
              </div>
              <div className="checks" style={{ marginTop: 6 }}>
                {rep.rules.map((r) => (
                  <div className="check" key={r.id}>
                    <span className={`dot ${r.status}`} />
                    <span>{r.name}</span>
                    <span className="v">{r.shown}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {(a.warnings.length > 0 || a.unsupported.length > 0) && (
        <div className="section" style={{ display: 'grid', gap: 8 }}>
          {a.warnings.map((w) => (
            <p key={w} className="note">
              {w}
            </p>
          ))}
          {a.unsupported.length > 0 && (
            <p className="note info">
              {ttf('Z tego ujęcia nie oceniamy: {0}. Nagraj serię {1}, żeby to sprawdzić.', a.unsupported.join(', ').toLowerCase(), a.view === 'side' ? tt('z przodu') : tt('z boku'))}</p>
          )}
        </div>
      )}

      {issues.length > 0 && (
        <section className="section">
          <h2>{tt('Co poprawić')}</h2>
          <div className="findings">
            {issues.map((f) => (
              <div className="finding" key={f.id}>
                <span className={`dot ${f.worst}`} />
                <h3>{f.name}</h3>
                <div className="meta">
                  {ttf('{0} z {1} powtórzeń, typowo {2}', f.bad + f.warn, f.good + f.warn + f.bad, f.typical)}
                </div>
                <p>{f.note}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      {fine.length > 0 && (
        <section className="section">
          <h2>{tt('Co działa')}</h2>
          <div className="findings">
            {fine.map((f) => (
              <div className="finding" key={f.id}>
                <span className="dot good" />
                <h3>{f.name}</h3>
                <div className="meta">{ttf('wszystkie powtórzenia, typowo {0}', f.typical)}</div>
                <p>{f.note}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {a.reps.length > 0 && (
        <section className="section">
          <h2>{ttf('{0} w czasie', ex.signalName)}</h2>
          <p className="muted small" style={{ margin: '-8px 0 8px' }}>{tt('Pola to kolejne powtórzenia, kolor to ich ocena. Kliknij pole, żeby je wybrać.')}</p>
          <Trace a={a} sel={sel} onPick={pick} />
        </section>
      )}

      {a.reps.length > 0 && (
        <section className="section two">
          <div>
            <h2 style={{ marginBottom: 16 }}>{tt('Prędkość w kolejnych powtórzeniach')}</h2>
            {pro && stats.maxV > 0 ? (
              <>
                {vbt && (
                  <div className="vbt">
                    {vbt.zone && (
                      <div>
                        <b>{vbt.zone.name}</b>
                        <span>{ttf('strefa prędkości: {0}', vbt.zone.use)}</span>
                      </div>
                    )}
                    {vbt.pct !== null && a.profile.loadKg > 0 && (
                      <div>
                        <b>{ttf('ok. {0}%', Math.round(vbt.pct / 5) * 5)}</b>
                        <span>{tt('maksimum na dziś, z prędkości pierwszych powtórzeń')}</span>
                      </div>
                    )}
                    {vbt.max && (
                      <div>
                        <b>{Math.round(vbt.max.kg)} kg</b>
                        <span>{ttf('szacowane maksimum ({0})', vbt.max.method === 'profile' ? seriesOf(vbt.max.points) : tt('1 seria'))}</span>
                      </div>
                    )}
                    {vbt.rir.some((r) => r) && (
                      <div>
                        <b>{rirText(vbt.rir.filter((r) => r).pop()!)}</b>
                        <span>
                          {vbt.sets.length > 1
                            ? ttf('powtórzeń w zapasie (RIR) w kolejnych seriach: {0}', vbt.rir.map((r) => (r ? rirText(r) : '–')).join(', '))
                            : tt('powtórzeń w zapasie (RIR), szacunek z prędkości i ciężaru')}
                        </span>
                      </div>
                    )}
                    {vbt.sets.length > 1 && (
                      <div>
                        <b>{seriesOf(vbt.sets.length)}</b>
                        <span>{ttf('w nagraniu: {0} powt.', vbt.sets.map((x) => x.length).join(' + '))}</span>
                      </div>
                    )}
                  </div>
                )}
                {a.velocityLoss !== null && <p className="note info" style={{ marginBottom: 12 }}>{setAdvice(a.velocityLoss, getGoal())}</p>}
                <div className="vrows">
                  {a.reps.map((r) => (
                    <div className="vrow" key={r.n}>
                      <span className="num">{r.n}</span>
                      <span className="track">
                        <i
                          className={r.mcv !== null && r.mcv < stats.maxV * 0.8 ? 'slow' : ''}
                          style={{ width: `${((r.mcv ?? 0) / stats.maxV) * 100}%` }}
                        />
                      </span>
                      <span className="num" style={{ textAlign: 'right' }}>
                        {r.mcv !== null ? `${f2(r.mcv)} m/s` : '–'}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="fine" style={{ marginTop: 12 }}>
                  {ttf('Średnia prędkość fazy koncentrycznej ({0}). Pomarańczowe: ponad 20% wolniej niż najszybsze powtórzenie. Spadek o 20–30% zwykle oznacza, że do upadku mięśniowego zostało niewiele powtórzeń.', ex.loadName)}</p>
              </>
            ) : (
              <button className="btn" onClick={() => paywall(tt('Prędkość powtórzeń jest w planie Pro.'))}>
                <Icon.lock /> {' '}{tt('Prędkość i moc każdego powtórzenia: Pro')}</button>
            )}
          </div>
          <div>
            <h2 style={{ marginBottom: 16 }}>{tt('Tor ruchu')}</h2>
            {a.view === 'side' && a.cmPerPx ? (
              pro ? (
                <Path a={a} sel={sel} />
              ) : (
                <button className="btn" onClick={() => paywall(tt('Tor ruchu w centymetrach jest w planie Pro.'))}>
                  <Icon.lock /> {' '}{tt('Tor sztangi w centymetrach: Pro')}</button>
              )
            ) : (
              <p className="muted">{tt('Tor ruchu rysujemy z nagrań z boku.')}</p>
            )}
          </div>
        </section>
      )}

      {a.reps.length > 0 && (
        <section className="section">
          <h2 style={{ marginBottom: 16 }}>{tt('Tabela powtórzeń')}</h2>
          <div className="tablewrap">
            <table className="stack reps-t">
              <thead>
                <tr>
                  <th>{tt('Nr')}</th>
                  <th>{tt('Ocena')}</th>
                  <th>{tt('Tempo, s')}</th>
                  {pro && <th>{tt('Zakres')}</th>}
                  {pro && <th>{tt('Prędkość')}</th>}
                  {pro && <th>{tt('Moc')}</th>}
                  <th className="l">{tt('Najważniejsza uwaga')}</th>
                </tr>
              </thead>
              <tbody>
                {a.reps.map((r) => {
                  const w = [...r.rules].sort((x, y) => (x.status === 'bad' ? -2 : x.status === 'warn' ? -1 : 0) - (y.status === 'bad' ? -2 : y.status === 'warn' ? -1 : 0))[0];
                  return (
                    <tr key={r.n}>
                      <td data-l={tt('Nr')} className="nr">{r.n}</td>
                      <td data-l={tt('Ocena')} className="sc">
                        <span className={`score-pill ${scoreClass(r.score)}`} style={{ fontSize: 20 }}>
                          {r.score}
                        </span>
                      </td>
                      <td data-l={tt('Tempo, s')} className="num">{tempo(r)}</td>
                      {pro && <td data-l={tt('Zakres')}>{r.romCm !== null ? `${Math.round(r.romCm)} cm` : '–'}</td>}
                      {pro && <td data-l={tt('Prędkość')}>{r.mcv !== null ? `${f2(r.mcv)} m/s` : '–'}</td>}
                      {pro && <td data-l={tt('Moc')}>{r.powerW !== null ? `${Math.round(r.powerW)} W` : '–'}</td>}
                      <td className="l" data-l={tt('Uwaga')}>{w && w.status !== 'good' ? `${w.name}: ${w.shown}` : tt('bez uwag')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!s.sample && FEATURES.coach && (
        <section className="section">
          <button className="panel today-card item-like" onClick={() => go({ name: 'coach', about: s.id })}>
            <div>
              <h2 className="as-h3">{tt('Zapytaj trenera o tę analizę')}</h2>
              <p className="small muted" style={{ marginTop: 4 }}>
                {tt('Co oznacza wynik, skąd uwagi i co zmienić na następnym treningu.')}</p>
            </div>
            <Icon.coach />
          </button>
        </section>
      )}

      {s.thumbs.length > 0 && (
        <section className="section">
          <h2 style={{ marginBottom: 16 }}>{ttf('{0} każdego powtórzenia', ex.firstHalf === 'con' ? tt('Górny punkt') : tt('Najniższy punkt'))}</h2>
          <div className="stills" tabIndex={0} role="region" aria-label={tt('Kadry z kolejnych powtórzeń, przewijane w poziomie')}>
            {s.thumbs.map((src, i) => (
              <figure key={i}>
                <img src={src} alt={ttf('Powtórzenie {0}', i + 1)} />
                <figcaption>
                  {ttf('Powtórzenie {0}, {1}/100', i + 1, a.reps[i]?.score ?? '–')}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {BETA && !s.sample && <HelpModel s={s} />}
      {(BETA || FREE_EDITION) && (
        <p className="section">
          <button className="btn ghost" onClick={() => setBug(true)}>
            {tt('Zgłoś problem z tą analizą')}</button>
        </p>
      )}
      {exporting && url && <ExportSheet s={s} url={url} onClose={() => setExporting(false)} />}
      {bug && <BugSheet onClose={() => setBug(false)} screen="report" session={s.sample ? undefined : s.id} />}

      <p className="fine section">
        {tt('Pion ocenia geometrię ruchu z obrazu 2D. Wartości w centymetrach, m/s i watach są szacunkami z wzrostu i ujęcia kamery. To narzędzie treningowe, nie diagnoza: przy bólu przerwij ćwiczenie i skonsultuj się z fizjoterapeutą.')}</p>
    </div>
  );
}
