import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../../App';
import { Analyzer, type LiveState } from '../../engine/analyzer';
import { EXERCISES } from '../../engine/exercises';
import type { Analysis, ExerciseId, Pose, Profile } from '../../engine/types';
import { loadDetector } from '../../pose/detector';
import { newId, saveSession } from '../../store/db';
import { getVoice, recordUse, setVoice } from '../../store/prefs';
import { Icon } from '../icons';
import { beep, say } from '../sound';
import { bodyOf, pick, StartGate, type Body, type GateState } from '../../engine/startgate';
import { drawPose } from '../overlay';
import { tt, ttf } from '../../i18n';

const PHASE = { rest: tt('Gotowy'), down: tt('Opuszczanie'), up: tt('Podnoszenie') };

type StartMode = 'auto' | 'timer';
type Stage = { kind: 'wait' } | { kind: 'countdown'; until: number } | { kind: 'on' };
const CAM_KEY = 'pion.camera';
const START_KEY = 'pion.liveStart';
const TIMER_KEY = 'pion.liveTimer';
const readLs = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const writeLs = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
};
const isFront = (label: string, facing?: string) => facing === 'user' || /front|przedni|facetime|user/i.test(label);

/** The camera with the live skeleton, rep counter and the last rep's checks; calls onDone with the set.
 *  Counting starts when the athlete is set (still in the start position) or after a countdown, never while
 *  walking up to the bar, and follows that one person even when others are in the picture. */
export function LiveCam({ ex, profile, onDone, doneLabel, children }: { ex: ExerciseId; profile: Profile; onDone: (a: Analysis, thumbs: string[]) => void; doneLabel?: string; children?: ReactNode }) {
  const { toast } = useApp();
  const e = EXERCISES[ex];
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const an = useRef<Analyzer | null>(null);
  const thumbs = useRef<string[]>([]);
  // '' = the default back camera; otherwise a deviceId from the list
  const [cam, setCam] = useState<string>(() => readLs(CAM_KEY) ?? '');
  const [cams, setCams] = useState<{ id: string; label: string }[]>([]);
  const [st, setSt] = useState<LiveState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(tt('Uruchamianie kamery'));
  const [voice, setV] = useState(getVoice());
  const [ar, setAr] = useState('9/16');
  const [mode, setModeState] = useState<StartMode>(() => (readLs(START_KEY) === 'timer' ? 'timer' : 'auto'));
  const [secs, setSecsState] = useState<number>(() => Number(readLs(TIMER_KEY)) || 10);
  const [stage, setStageState] = useState<Stage>({ kind: 'wait' });
  const [gateView, setGateView] = useState<GateState>({ inFrame: false, progress: 0, ready: false });
  const [left, setLeft] = useState(0);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const stageRef = useRef<Stage>(stage);
  const setStage = (s: Stage) => {
    stageRef.current = s;
    setStageState(s);
  };
  const gate = useRef(new StartGate());
  const follow = useRef<Body | null>(null);
  const lastPose = useRef<Pose | null>(null);
  const counted = useRef(0);

  const speak = (t: string) => voiceRef.current && say(t);

  /** Counting from now: a fresh analysis whose calibration sees the start position, not the walk-up. */
  const begin = () => {
    an.current = new Analyzer(ex, { profile });
    thumbs.current = [];
    counted.current = 0;
    follow.current = bodyOf(lastPose.current);
    setStage({ kind: 'on' });
    setSt(null);
    beep();
    speak(tt('Start'));
  };
  const restart = () => {
    an.current = null;
    thumbs.current = [];
    counted.current = 0;
    follow.current = null;
    gate.current.reset();
    setSt(null);
    setStage({ kind: 'wait' });
  };

  useEffect(() => {
    let stop = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    restart();
    const preview = new Analyzer(ex, { profile });
    const best = document.createElement('canvas');
    let bestP = -1;
    let lastSec = -1;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error(tt('Ta przeglądarka nie daje dostępu do kamery. Nagraj wideo i wgraj je z galerii.'));
        const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: cam ? { deviceId: { exact: cam }, ...size } : { facingMode: 'environment', ...size }, audio: false });
        } catch (x) {
          if (!cam || (x as Error).name === 'NotAllowedError') throw x;
          // the chosen camera does not open (another phone, unplugged, in use): back to the default one
          writeLs(CAM_KEY, null);
          toast(tt('Ta kamera jest niedostępna. Włączam domyślną.'));
          setCam('');
          return;
        }
        if (stop) return;
        const track = stream.getVideoTracks()[0];
        const mirror = isFront(track?.label ?? '', track?.getSettings?.().facingMode);
        // labels are only readable once the camera is allowed
        navigator.mediaDevices
          .enumerateDevices()
          .then((d) => {
            const list = d.filter((x) => x.kind === 'videoinput' && x.deviceId);
            if (!stop) setCams(list.map((x, i) => ({ id: x.deviceId, label: x.label || ttf('Kamera {0}', i + 1) })));
          })
          .catch(() => undefined);
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        setLoading(tt('Wczytywanie modelu ruchu'));
        const det = await loadDetector('lite', undefined, 3);
        if (stop) return;
        setLoading('');
        const c = canvas.current!;
        const g = c.getContext('2d')!;
        const tick = () => {
          if (stop) return;
          const w = v.videoWidth, h = v.videoHeight;
          if (w && h) {
            if (c.width !== w) {
              c.width = w;
              c.height = h;
              best.width = Math.round(w * 0.4);
              best.height = Math.round(h * 0.4);
              setAr(`${w}/${h}`);
            }
            g.save();
            if (mirror) {
              g.translate(w, 0);
              g.scale(-1, 1);
            }
            g.drawImage(v, 0, 0, w, h);
            g.restore();
            const t = performance.now();
            let poses = det.detectAll(v, t, w, h);
            if (mirror) poses = poses.map((p) => p.map((q) => ({ ...q, x: w - q.x })));
            const sg = stageRef.current;
            const pose = pick(poses, w, h, sg.kind === 'on' ? follow.current : null);
            lastPose.current = pose;
            if (sg.kind !== 'on') {
              // before the start: the skeleton in plain colours, nothing counted
              const s = preview.push(t / 1000, pose, w, h);
              if (s.pose) drawPose(g, s.pose, e, s.ctx, {}, null, {});
              const gs = gate.current.push(t / 1000, pose, w, h);
              setGateView(gs);
              if (sg.kind === 'wait' && modeRef.current === 'auto' && gs.ready) begin();
              if (sg.kind === 'countdown') {
                const rest = Math.ceil((sg.until - t) / 1000);
                if (rest !== lastSec) {
                  lastSec = rest;
                  setLeft(Math.max(0, rest));
                  if (rest > 0 && rest <= 3) speak(String(rest));
                }
                if (t >= sg.until) begin();
              }
            } else {
              const b = bodyOf(pose);
              if (b) follow.current = b;
              const s = an.current!.push(t / 1000, pose, w, h);
              if (s.pose) drawPose(g, s.pose, e, s.ctx, s.segs, s.ghost, {});
              // keep the frame at the deepest point of the rep as its still
              if (s.phase !== 'rest' && s.p !== null && s.p > bestP) {
                bestP = s.p;
                best.getContext('2d')!.drawImage(c, 0, 0, best.width, best.height);
              }
              if (s.count > counted.current) {
                counted.current = s.count;
                thumbs.current.push(best.toDataURL('image/jpeg', 0.72));
                bestP = -1;
                speak(String(s.count));
              }
              setSt(s);
            }
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (x) {
        const m = (x as Error).name === 'NotAllowedError'
          ? tt('Brak zgody na kamerę. Włącz ją w ustawieniach przeglądarki lub telefonu albo wgraj nagranie.')
          : (x as Error).message || tt('Nie udało się uruchomić kamery.');
        setErr(m);
      }
    })();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam]);

  const finish = () => {
    const a = stageRef.current.kind === 'on' ? an.current?.finish() : null;
    if (!a || !a.reps.length) {
      toast(tt('Nie zarejestrowano żadnego powtórzenia'));
      return;
    }
    onDone(a, thumbs.current);
  };

  const setMode = (m: StartMode) => {
    setModeState(m);
    writeLs(START_KEY, m);
    if (stageRef.current.kind === 'countdown') setStage({ kind: 'wait' });
    gate.current.reset();
  };
  const setSecs = (n: number) => {
    setSecsState(n);
    writeLs(TIMER_KEY, String(n));
  };
  const chooseCam = (id: string) => {
    writeLs(CAM_KEY, id || null);
    setCam(id);
  };

  const on = stage.kind === 'on';
  const badge = loading
    ? loading
    : on
      ? st?.pose ? tt('Liczę powtórzenia') : tt('Wróć w kadr')
      : stage.kind === 'countdown'
        ? ttf('Start za {0} s', left)
        : !gateView.inFrame
          ? tt('Wejdź całym ciałem w kadr')
          : mode === 'auto'
            ? tt('Ustaw się w pozycji startowej i nie ruszaj się')
            : tt('Sylwetka wykryta');
  const rules = st?.lastRep?.rules ?? [];
  return (
      <div className="stage">
        <div className="screen" style={{ ['--ar' as string]: ar }}>
          <video ref={video} playsInline muted style={{ opacity: 0 }} />
          <canvas ref={canvas} />
          <div className="hud">
            <span className={`badge${on ? ' on' : ''}`}>{badge}</span>
            {!on && !loading && mode === 'auto' && gateView.inFrame && (
              <span className="hold" role="progressbar" aria-label={tt('Bezruch przed startem')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(gateView.progress * 100)}>
                <i style={{ width: `${Math.round(gateView.progress * 100)}%` }} />
              </span>
            )}
            {stage.kind === 'countdown' && <span className="big-count num" aria-hidden="true">{left}</span>}
          </div>
        </div>
        <div className="side">
          <div className="counter" aria-live="polite">
            <span className="n num">{on ? (st?.count ?? 0) : '–'}</span>
            <div>
              <div className="phase">{on ? (st ? PHASE[st.phase] : PHASE.rest) : tt('Czekam na start')}</div>
              <div className="lab">{on ? ttf('powtórzeń, ostatnie: {0}', st?.lastRep ? `${st.lastRep.score}/100` : tt('brak')) : tt('dojście do sztangi się nie liczy')}</div>
            </div>
          </div>
          {err && <div className="err">{err}</div>}
          {!on ? (
            <div className="panel start-panel">
              <h3 style={{ marginBottom: 8 }}>{tt('Start liczenia')}</h3>
              <div className="seg" role="radiogroup" aria-label={tt('Start liczenia')}>
                <button role="radio" aria-checked={mode === 'auto'} className={mode === 'auto' ? 'on' : ''} onClick={() => setMode('auto')}>{tt('Gdy się ustawię')}</button>
                <button role="radio" aria-checked={mode === 'timer'} className={mode === 'timer' ? 'on' : ''} onClick={() => setMode('timer')}>{tt('Odliczanie')}</button>
              </div>
              {mode === 'auto' ? (
                <p className="small muted" style={{ marginTop: 10 }}>
                  {tt('Wejdź w kadr całym ciałem, ustaw się w pozycji startowej i przez sekundę lub dwie nie ruszaj się. Usłyszysz sygnał i od tego momentu liczę. Osoby w tle są pomijane.')}</p>
              ) : (
                <>
                  <div className="chips" role="radiogroup" aria-label={tt('Czas odliczania')}>
                    {[5, 10, 15].map((n) => (
                      <button key={n} role="radio" aria-checked={secs === n} className={`chip toggle${secs === n ? ' on' : ''}`} onClick={() => setSecs(n)}>{ttf('{0} s', n)}</button>
                    ))}
                  </div>
                  <p className="small muted" style={{ marginTop: 10 }}>{tt('Włącz odliczanie, odłóż telefon i podejdź do sztangi. Po sygnale liczę.')}</p>
                </>
              )}
              <div className="row" style={{ marginTop: 12 }}>
                {mode === 'timer' && stage.kind === 'wait' && (
                  <button className="btn primary" disabled={!!loading} onClick={() => setStage({ kind: 'countdown', until: performance.now() + secs * 1000 })}>{ttf('Start za {0} s', secs)}</button>
                )}
                {stage.kind === 'countdown' && <button className="btn" onClick={() => setStage({ kind: 'wait' })}>{tt('Anuluj')}</button>}
                <button className="btn ghost" disabled={!!loading} onClick={begin}>{tt('Zacznij teraz')}</button>
              </div>
            </div>
          ) : (
            <div className="panel">
              <h3 style={{ marginBottom: 6 }}>{tt('Ostatnie powtórzenie')}</h3>
              {rules.length ? (
                <div className="checks">
                  {rules.map((r) => (
                    <div className="check" key={r.id}>
                      <span className={`dot ${r.status}`} />
                      <span>{r.name}</span>
                      <span className="v">{r.shown}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">{tt('Wykonaj pierwsze powtórzenie. Kolory na sylwetce pokazują ocenę na bieżąco.')}</p>
              )}
            </div>
          )}
          <div className="row">
            <button className="btn primary" onClick={finish} disabled={!on}>
              {doneLabel ?? tt('Zakończ serię')}</button>
            {on && <button className="btn ghost" onClick={restart}>{tt('Od nowa')}</button>}
            <label className="row small" style={{ gap: 8 }}>
              <input
                type="checkbox"
                checked={voice}
                onChange={(x) => {
                  setV(x.target.checked);
                  setVoice(x.target.checked);
                }}
                style={{ width: 20, height: 20, accentColor: 'var(--plate)' }}
              />
              {tt('Liczenie głosem')}</label>
          </div>
          {cams.length > 1 && (
            <div className="cam-pick">
              <label htmlFor="cam" className="small">{tt('Kamera')}</label>
              <select id="cam" className="select" value={cams.some((c) => c.id === cam) ? cam : ''} onChange={(x) => chooseCam(x.target.value)}>
                <option value="">{tt('Tylna (domyślna)')}</option>
                {cams.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <p className="fine">{tt('Przy małej odległości wybierz kamerę szerokokątną (ultra wide), żeby zmieścić całą sylwetkę.')}</p>
            </div>
          )}
          {children}
          <p className="fine">{e.camera}</p>
        </div>
      </div>
  );
}

export function Live({ ex, profile }: { ex: ExerciseId; profile: Profile }) {
  const { go } = useApp();
  const done = async (a: Analysis, thumbs: string[]) => {
    const id = newId();
    recordUse();
    await saveSession({ id, createdAt: Date.now(), analysis: a, thumbs });
    window.dispatchEvent(new Event('pion:sessions'));
    go({ name: 'report', id });
  };
  return (
    <div className="wrap">
      <button className="back" onClick={() => go({ name: 'setup', ex })}>
        <Icon.back /> {EXERCISES[ex].name}
      </button>
      <LiveCam ex={ex} profile={profile} onDone={done} />
    </div>
  );
}
