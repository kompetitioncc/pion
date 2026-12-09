import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../App';
import { EXERCISES } from '../../engine/exercises';
import { processVideo, type Progress } from '../../pose/processVideo';
import { newId, saveSession } from '../../store/db';
import { recordUse } from '../../store/prefs';
import { Icon } from '../icons';
import { OV } from '../overlay';

const mb = (b: number) => (b / 1048576).toFixed(1).replace('.', ',');

export function Process() {
  const { pending, go, setPending, videoFor, toast } = useApp();
  const [prog, setProg] = useState<Progress | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ar, setAr] = useState('9/16');
  const [eta, setEta] = useState<number | null>(null);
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
    processVideo(
      pending.url,
      pending.ex,
      pending.profile,
      (p, v) => {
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
        const now = performance.now();
        if (now - lastDraw < 80 && p.done !== p.total) return;
        lastDraw = now;
        if (c.width !== v.videoWidth) {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          setAr(`${v.videoWidth}/${v.videoHeight}`);
        }
        const g = c.getContext('2d')!;
        g.drawImage(v, 0, 0);
        if (p.pose) {
          const u = Math.max(3, c.width / 160);
          g.fillStyle = OV.neutral;
          for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
            g.beginPath();
            g.arc(p.pose[i].x, p.pose[i].y, u * 1.4, 0, 7);
            g.fill();
          }
        }
      },
      ac.signal,
    )
      .then(async ({ analysis, thumbs }) => {
        const id = newId();
        recordUse();
        await saveSession({ id, createdAt: Date.now(), analysis, thumbs });
        videoFor[id] = pending.url;
        window.dispatchEvent(new Event('pion:sessions'));
        console.info(`analysis took ${Math.round(performance.now() - started)} ms`);
        go({ name: 'report', id });
        setPending(null);
      })
      .catch((e: Error) => {
        if (e.name === 'AbortError') return;
        setErr(e.message || 'Nie udało się przeanalizować nagrania.');
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!pending) return null;
  const e = EXERCISES[pending.ex];
  const pct = prog ? (prog.total ? prog.done / prog.total : 0) : 0;
  const label =
    !prog
      ? 'Przygotowanie nagrania'
      : prog.stage === 'model'
        ? `Wczytywanie modelu ruchu: ${mb(prog.done)}${prog.total ? ` z ${mb(prog.total)}` : ''} MB`
        : prog.stage === 'frames'
          ? `Analiza klatek: ${prog.done} z ${prog.total}${eta !== null ? `, zostało około ${eta < 60 ? `${eta} s` : `${Math.ceil(eta / 60)} min`}` : ''}`
          : `Kadry powtórzeń: ${prog.done} z ${prog.total}`;

  return (
    <div className="wrap">
      <button
        className="back"
        onClick={() => {
          setPending(null);
          go({ name: 'setup', ex: pending.ex });
          toast('Analiza przerwana');
        }}
      >
        <Icon.back /> Przerwij
      </button>
      <div className="stage">
        <div className="screen" style={{ ['--ar' as string]: ar }}>
          <canvas ref={canvas} />
          <div className="hud">
            <span className="badge">{e.name}</span>
          </div>
        </div>
        <div className="side">
          <h1>Analizuję serię</h1>
          <p className="muted">Każda klatka przechodzi przez model sylwetki na tym urządzeniu. Wideo nie jest nigdzie wysyłane.</p>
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
                  Wybierz inne nagranie
                </button>
              </div>
            </div>
          )}
          <p className="fine">Plik: {pending.name}</p>
        </div>
      </div>
    </div>
  );
}
