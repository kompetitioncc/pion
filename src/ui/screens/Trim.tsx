// Pick the part of the clip that holds the set. Only that part goes through the model, so cutting
// the walk-in and the re-rack shortens the analysis in proportion.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../App';
import { EXERCISES } from '../../engine/exercises';
import { Icon } from '../icons';
import { tt, ttf, DS } from '../../i18n';

/** Clips this short go straight to analysis: there is nothing worth cutting. */
const SHORT = 12;

/** A row of small frames along the clip, so the set is easy to find on the track. */
async function filmstrip(url: string, dur: number, n: number, signal: { off: boolean }): Promise<string[]> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  await new Promise<void>((res, rej) => {
    v.onloadeddata = () => res();
    v.onerror = () => rej(new Error('no frames'));
  });
  const c = document.createElement('canvas');
  c.height = 72;
  c.width = Math.max(24, Math.round((72 * v.videoWidth) / (v.videoHeight || 1)));
  const g = c.getContext('2d')!;
  const out: string[] = [];
  for (let i = 0; i < n && !signal.off; i++) {
    await new Promise<void>((res) => {
      const t = setTimeout(res, 3000);
      v.onseeked = () => {
        clearTimeout(t);
        res();
      };
      v.currentTime = ((i + 0.5) * dur) / n;
    });
    g.drawImage(v, 0, 0, c.width, c.height);
    out.push(c.toDataURL('image/jpeg', 0.6));
  }
  v.removeAttribute('src');
  v.load();
  return out;
}

const clock = (s: number) => {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1).replace('.', DS)}`;
};

export function Trim() {
  const { pending, setPending, go } = useApp();
  const v = useRef<HTMLVideoElement>(null);
  const [dur, setDur] = useState(0);
  const [ar, setAr] = useState('9/16');
  const [t, setT] = useState(0);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [strip, setStrip] = useState<string[]>([]);

  useEffect(() => {
    if (!dur || !pending) return;
    const flag = { off: false };
    filmstrip(pending.url, dur, 10, flag).then((x) => !flag.off && setStrip(x)).catch(() => {});
    return () => {
      flag.off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dur]);

  useEffect(() => {
    if (!pending) go({ name: 'home' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!pending) return null;
  const e = EXERCISES[pending.ex];

  const start = (range?: { from: number; to: number }) => {
    setPending({ ...pending, range });
    go({ name: 'process' });
  };

  const onMeta = () => {
    const el = v.current!;
    const d = el.duration;
    if (!Number.isFinite(d) || d <= SHORT) {
      start(); // short or unreadable here: let the analysis report any problem
      return;
    }
    setDur(d);
    setTo(d);
    setAr(`${el.videoWidth}/${el.videoHeight}`);
  };

  const seekTo = (x: number) => {
    const el = v.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(dur, x));
    setT(el.currentTime);
  };
  const toggle = () => {
    const el = v.current!;
    if (el.paused) {
      if (el.currentTime >= to - 0.05 || el.currentTime < from) el.currentTime = from;
      void el.play();
    } else el.pause();
  };
  const len = Math.max(0, to - from);
  const pct = (x: number) => `${(100 * x) / (dur || 1)}%`;
  const whole = from <= 0.05 && to >= dur - 0.05;

  return (
    <div className="wrap">
      <button
        className="back"
        onClick={() => {
          setPending(null);
          go({ name: 'setup', ex: pending.ex });
        }}
      >
        <Icon.back /> {' '}{tt('Inne nagranie')}</button>
      <div className="stage trim-stage">
        <div className="screen" style={{ ['--ar' as string]: ar }}>
          <video
            ref={v}
            src={pending.url}
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={onMeta}
            onTimeUpdate={(x) => {
              const el = x.currentTarget;
              setT(el.currentTime);
              if (!el.paused && el.currentTime >= to) el.pause();
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onClick={toggle}
          />
          <div className="hud">
            <span className="badge">{e.name}</span>
          </div>
        </div>
        <div className="side">
          <h1>{tt('Zaznacz serię')}</h1>
          <p className="muted">
            {tt('Analizujemy tylko zaznaczony fragment. Odetnij dojście do sztangi i odkładanie, a analiza skończy się szybciej.')}</p>

          <div className="trim">
            <div className="trim-track" aria-hidden="true">
              {strip.length > 0 && (
                <div className="strip">
                  {strip.map((src, i) => (
                    <img key={i} src={src} alt="" />
                  ))}
                </div>
              )}
              <i className="sel" style={{ left: pct(from), width: pct(len) }} />
              <i className="head" style={{ left: pct(t) }} />
            </div>
            <label className="sr-only" htmlFor="trim-pos">
              {tt('Pozycja w nagraniu')}</label>
            <input
              id="trim-pos"
              type="range"
              min={0}
              max={dur || 1}
              step={0.1}
              value={t}
              onChange={(x) => seekTo(Number(x.target.value))}
              aria-valuetext={clock(t)}
            />
            <div className="trim-times small muted">
              <span>{clock(t)}</span>
              <span>{clock(dur)}</span>
            </div>
          </div>

          <div className="row trim-btns">
            <button className="btn play" onClick={toggle} aria-label={playing ? tt('Pauza') : tt('Odtwórz')}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
                {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5.5v13l10.5-6.5z" />}
              </svg>
            </button>
            <button className="btn" onClick={() => setFrom(Math.min(t, to - 1))}>
              {tt('Początek tutaj')}</button>
            <button className="btn" onClick={() => setTo(Math.max(t, from + 1))}>
              {tt('Koniec tutaj')}</button>
          </div>

          <p>
            {tt('Fragment')}{' '}{clock(from)}–{clock(to)}, {Math.round(len)} s
            {!whole && (
              <>
                {' '}
                z {Math.round(dur)} s.{' '}
                <button
                  className="link"
                  onClick={() => {
                    setFrom(0);
                    setTo(dur);
                  }}
                >
                  {tt('Cały film')}</button>
              </>
            )}
          </p>
          {len > 180 && <p className="err">{tt('Zaznacz najwyżej 3 minuty: jedną serię.')}</p>}

          <div className="actions">
            <button className="btn primary" disabled={!dur || len < 1 || len > 180} onClick={() => start(whole ? undefined : { from, to })}>
              <Icon.video /> {' '}{tt('Analizuj')}{' '}{whole ? tt('nagranie') : tt('fragment')}
            </button>
          </div>
          <p className="fine">{ttf('Plik: {0}', pending.name)}</p>
        </div>
      </div>
    </div>
  );
}
