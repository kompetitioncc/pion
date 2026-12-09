// "Save video": the original clip with the lines, or a 9:16 reel/story with the numbers and a bar-speed chart.
// Shows a still of what the chosen format looks like before spending a minute encoding.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../App';
import { EXERCISES } from '../../engine/exercises';
import type { Session } from '../../store/db';
import { drawOverlayAt } from '../overlay';
import { LOCALE, tt, ttf } from '../../i18n';
import { estimateRIR, rirText, setsOf } from '../../engine/vbt';
import { maxima } from '../../store/training';
import { recordsOf } from '../../store/records';
import { useSessions } from './History';

type Format = 'story' | 'original';
const KEY = 'pion.exportFmt';

export function ExportSheet({ s, url, onClose }: { s: Session; url: string; onClose: () => void }) {
  const { plan, paywall, toast } = useApp();
  const a = s.analysis;
  const ex = EXERCISES[a.exercise];
  const [format, setFormat] = useState<Format>(() => (localStorage.getItem(KEY) === 'original' ? 'original' : 'story'));
  const [labels, setLabels] = useState(true);
  const hasSpeed = !!a.cmPerPx && a.reps.some((r) => r.mcv !== null);
  const [metrics, setMetrics] = useState(hasSpeed && plan.active);
  const [progress, setProgress] = useState<number | null>(null);
  const ac = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const still = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const rows = useSessions();
  // closing-card extras: the estimated max with this set included, and the reps left after the last set
  const extra = useMemo(() => {
    const m = maxima((rows ?? []).filter((r) => r.exercise === a.exercise))[a.exercise] ?? null;
    const share = a.profile.loadKg > 0 && m ? Math.min(100, (a.profile.loadKg / m.kg) * 100) : null;
    const sets = setsOf(a.reps);
    const r = sets.length ? estimateRIR(a.exercise, sets[sets.length - 1], share) : null;
    // speed-based records only when the speed is on the video
    const rec = recordsOf(s.id, rows ?? []).find((x) => metrics || x.kind === 'load' || x.kind === 'score');
    return { e1rm: ex.usesLoad && a.profile.loadKg > 0 ? (m?.kg ?? null) : null, rir: r ? rirText(r) : null, record: rec?.text ?? null };
  }, [rows, a, ex, s.id, metrics]);
  const sub = () => {
    const parts: string[] = [];
    if (ex.usesLoad && a.profile.loadKg) parts.push(`${a.profile.loadKg} kg`);
    parts.push(ttf('{0} powt.', a.reps.length));
    parts.push(new Date(s.createdAt).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' }));
    return parts.join('  ·  ');
  };

  const close = () => {
    ac.current?.abort();
    onClose();
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  useEffect(() => () => ac.current?.abort(), []);

  // one frame of the set (the end of the middle rep, so the panel has numbers in it), grabbed once
  useEffect(() => {
    let gone = false;
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = url;
    const mid = a.reps.length ? a.reps[Math.floor((a.reps.length - 1) / 2)] : null;
    const t = mid ? mid.tEnd + 0.05 : a.frames[Math.floor(a.frames.length / 2)]?.t ?? 0;
    const grab = () => {
      if (gone) return;
      const c = document.createElement('canvas');
      c.width = a.width;
      c.height = a.height;
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
      still.current = c;
      setReady(true);
    };
    v.addEventListener('loadedmetadata', () => (v.currentTime = Math.min(t, (v.duration || t + 1) - 0.05)), { once: true });
    v.addEventListener('seeked', grab, { once: true });
    v.load();
    return () => {
      gone = true;
      v.removeAttribute('src');
      v.load();
    };
  }, [url, a]);

  useEffect(() => {
    const src = still.current;
    const c = preview.current;
    if (!ready || !src || !c) return;
    let gone = false;
    (async () => {
      const { STORY_W, STORY_H, drawStoryFrame, velocitySeries } = await import('../../report/story');
      await Promise.all(['600 40px "Barlow Condensed"', '400 30px "Barlow"'].map((f) => document.fonts?.load(f).catch(() => null)));
      if (gone) return;
      const mid = a.reps.length ? a.reps[Math.floor((a.reps.length - 1) / 2)] : null;
      const t = mid ? mid.tEnd + 0.05 : 0;
      const frame = document.createElement('canvas');
      frame.width = src.width;
      frame.height = src.height;
      const fg = frame.getContext('2d')!;
      fg.drawImage(src, 0, 0);
      drawOverlayAt(fg, a, t, { ghost: true, labels, scale: 1 });
      const g = c.getContext('2d')!;
      if (format === 'story') {
        c.width = STORY_W;
        c.height = STORY_H;
        drawStoryFrame(g, frame, a, t, metrics ? velocitySeries(a) : [], { metrics }, { sub: sub(), ...extra });
      } else {
        c.width = frame.width;
        c.height = frame.height;
        g.drawImage(frame, 0, 0);
      }
    })();
    return () => {
      gone = true;
    };
  }, [ready, format, labels, metrics, a, extra]);

  const pickFormat = (f: Format) => {
    setFormat(f);
    localStorage.setItem(KEY, f);
  };

  const save = async () => {
    if (progress !== null) return;
    setProgress(0);
    const c = (ac.current = new AbortController());
    try {
      const [{ exportVideo }, { shareFile }] = await Promise.all([import('../../report/video'), import('../../report/share')]);
      const blob = await (await fetch(url)).blob();
      const out = await exportVideo(blob, a, { ghost: true, labels, format, metrics: format === 'story' && metrics, sub: sub(), ...extra }, setProgress, c.signal);
      const day = new Date(s.createdAt).toISOString().slice(0, 10);
      await shareFile(out, `pion-${a.exercise}-${day}${format === 'story' ? '-9x16' : ''}.mp4`, ttf('{0}: analiza techniki', ex.name));
      onClose();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast((e as Error).message || tt('Nie udało się zapisać wideo'));
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="sheet-bg" onClick={close}>
      <div className="sheet form export" role="dialog" aria-modal="true" aria-labelledby="ex-t" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 id="ex-t">{tt('Zapisz wideo')}</h2>
          <button className="btn ghost" onClick={close}>
            {tt('Zamknij')}</button>
        </div>
        <div className="export-body">
          <div className={`export-preview ${format}`}>
            <canvas ref={preview} aria-label={tt('Podgląd wideo')} role="img" />
            {!ready && <span className="muted small">{tt('Przygotowuję podgląd…')}</span>}
          </div>
          <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
            <div className="field">
              <span className="lab" id="ex-f">{tt('Format')}</span>
              <div className="seg" role="radiogroup" aria-labelledby="ex-f">
                <button role="radio" aria-checked={format === 'story'} onClick={() => pickFormat('story')}>{tt('Rolka / relacja 9:16')}</button>
                <button role="radio" aria-checked={format === 'original'} onClick={() => pickFormat('original')}>{tt('Oryginalny kadr')}</button>
              </div>
            </div>
            <label className="switch" htmlFor="ex-l">
              <span>{tt('Linie i kąty na nagraniu')}</span>
              <input id="ex-l" type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} />
            </label>
            {format === 'story' && (
              <label className="switch" htmlFor="ex-m">
                <span>
                  {tt('Wykres prędkości i moc')}
                  {!plan.active && <span className="tag">Pro</span>}
                  {!hasSpeed && <span className="small muted" style={{ display: 'block' }}>{tt('Bez prędkości w tej analizie: pokażę ocenę każdego powtórzenia.')}</span>}
                </span>
                <input
                  id="ex-m"
                  type="checkbox"
                  checked={metrics}
                  disabled={!hasSpeed}
                  onChange={(e) => {
                    if (e.target.checked && !plan.active) return paywall(tt('Prędkość, moc i zmęczenie są w planie Pro.'));
                    setMetrics(e.target.checked);
                  }}
                />
              </label>
            )}
            <p className="small muted">{tt('Wideo powstaje na tym urządzeniu i nigdzie nie jest wysyłane. Znak Pion zostaje na nagraniu.')}</p>
            <button className="btn primary" onClick={save} disabled={progress !== null}>
              {progress !== null ? ttf('Zapisywanie wideo {0}%', Math.round(progress * 100)) : format === 'story' ? tt('Zapisz i udostępnij') : tt('Zapisz wideo')}
            </button>
            {progress !== null && (
              <button className="btn ghost" onClick={() => ac.current?.abort()}>
                {tt('Przerwij')}</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
