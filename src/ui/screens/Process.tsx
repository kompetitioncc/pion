import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../App';
import { EXERCISES } from '../../engine/exercises';
import { processVideo, type Progress } from '../../pose/processVideo';
import { newId, saveSession, saveVideo } from '../../store/db';
import { getKeepVideo, recordUse } from '../../store/prefs';
import { Icon } from '../icons';
import { drawPose } from '../overlay';
import { tt, ttf, DS } from '../../i18n';

const mb = (b: number) => (b / 1048576).toFixed(1).replace('.', DS);

export function Process() {
  const { pending, go, setPending, videoFor, toast } = useApp();
  const [prog, setProg] = useState<Progress | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ar, setAr] = useState('9/16');
  const [eta, setEta] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const framesStart = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!pending) {
      go({ name: 'home' });
      return;
    }
    const ac = new AbortController();
    let lastDraw = 0;
    const started = performance.now();
    const ex = EXERCISES[pending.ex];
    processVideo(
      pending.file,
      pending.url,
      pending.ex,
      pending.profile,
      (p, frame) => {
        setProg(p);
        if (p.stage === 'frames') {
          if (p.done === 1) framesStart.current = performance.now();
          else if (p.done % 10 === 0) {
            const per = (performance.now() - framesStart.current) / (p.done - 1);
            setEta(Math.ceil((per * (p.total - p.done)) / 1000));
          }
        }
        const c = canvas.current;
        if (!c || p.stage !== 'frames') return;
        if (p.live) setCount(p.live.count);
        const now = performance.now();
        if (now - lastDraw < 50 && p.done !== p.total) return;
        lastDraw = now;
        // the live state is in the original video's pixels; the frame canvas is a scaled copy
        if (c.width !== frame.width * 2) {
          c.width = frame.width * 2;
          c.height = frame.height * 2;
          setAr(`${frame.width}/${frame.height}`);
        }
        const g = c.getContext('2d')!;
        g.drawImage(frame, 0, 0, c.width, c.height);
        const L = p.live;
        if (L?.pose && p.vw) drawPose(g, L.pose, ex, L.ctx, L.segs, L.ghost, { scale: c.width / p.vw });
      },
      ac.signal,
      pending.range,
    )
      .then(async ({ analysis, thumbs }) => {
        const id = newId();
        recordUse();
        await saveSession({ id, createdAt: Date.now(), analysis, thumbs });
        if (getKeepVideo()) await saveVideo(id, pending.file).catch(() => toast(tt('Brak miejsca na zapis nagrania')));
        videoFor[id] = pending.url;
        window.dispatchEvent(new Event('pion:sessions'));
        console.info(`analysis took ${Math.round(performance.now() - started)} ms`);
        go({ name: 'report', id });
        setPending(null);
      })
      .catch((e: Error) => {
        if (e.name === 'AbortError') return;
        setErr(e.message || tt('Nie udało się przeanalizować nagrania.'));
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!pending) return null;
  const e = EXERCISES[pending.ex];
  const pct = prog ? (prog.total ? prog.done / prog.total : 0) : 0;
  const label =
    !prog
      ? tt('Przygotowanie nagrania')
      : prog.stage === 'model'
        ? ttf('Wczytywanie modelu ruchu: {0}{1} MB', mb(prog.done), prog.total ? ttf(' z {0}', mb(prog.total)) : '')
        : prog.stage === 'frames'
          ? ttf('Analiza klatek: {0} z {1}{2}', prog.done, prog.total, eta !== null ? ttf(', zostało około {0}', eta < 60 ? `${eta} s` : `${Math.ceil(eta / 60)} min`) : '')
          : ttf('Kadry powtórzeń: {0} z {1}', prog.done, prog.total);

  return (
    <div className="wrap">
      <button
        className="back"
        onClick={() => {
          setPending(null);
          go({ name: 'setup', ex: pending.ex });
          toast(tt('Analiza przerwana'));
        }}
      >
        <Icon.back /> {' '}{tt('Przerwij')}</button>
      <div className="stage">
        <div className="screen" style={{ ['--ar' as string]: ar }}>
          <canvas ref={canvas} />
          <div className="hud">
            <span className="badge">{e.name}</span>
            {prog?.stage === 'frames' && <span className="badge count">{ttf('{0} powt.', count)}</span>}
          </div>
        </div>
        <div className="side">
          <h1>{tt('Analizuję serię')}</h1>
          <p className="muted">{tt('Każda klatka przechodzi przez model sylwetki na tym urządzeniu. Wideo nie jest nigdzie wysyłane.')}</p>
          <div>
            <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)}>
              <i style={{ width: `${pct * 100}%` }} />
            </div>
            <p className="small muted" style={{ marginTop: 8 }}>{label}</p>
          </div>
          {err && (
            <div className="err">
              <p>{err}</p>
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn" onClick={() => go({ name: 'setup', ex: pending.ex })}>
                  {tt('Wybierz inne nagranie')}</button>
              </div>
            </div>
          )}
          <p className="fine">{ttf('Plik: {0}', pending.name)}</p>
        </div>
      </div>
    </div>
  );
}
