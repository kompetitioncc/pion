import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../../App';
import { Analyzer, type LiveState } from '../../engine/analyzer';
import { EXERCISES } from '../../engine/exercises';
import type { Analysis, ExerciseId, Profile } from '../../engine/types';
import { loadDetector } from '../../pose/detector';
import { newId, saveSession } from '../../store/db';
import { getVoice, recordUse, setVoice } from '../../store/prefs';
import { Icon } from '../icons';
import { drawPose } from '../overlay';
import { tt, ttf, LOCALE } from '../../i18n';

const PHASE = { rest: tt('Gotowy'), down: tt('Opuszczanie'), up: tt('Podnoszenie') };

/** The camera with the live skeleton, rep counter and the last rep's checks; calls onDone with the set. */
export function LiveCam({ ex, profile, onDone, doneLabel, children }: { ex: ExerciseId; profile: Profile; onDone: (a: Analysis, thumbs: string[]) => void; doneLabel?: string; children?: ReactNode }) {
  const { toast } = useApp();
  const e = EXERCISES[ex];
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const an = useRef<Analyzer | null>(null);
  const thumbs = useRef<string[]>([]);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [st, setSt] = useState<LiveState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(tt('Uruchamianie kamery'));
  const [voice, setV] = useState(getVoice());
  const [ar, setAr] = useState('9/16');
  const voiceRef = useRef(voice);
  voiceRef.current = voice;

  useEffect(() => {
    let stop = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    an.current = new Analyzer(ex, { profile });
    thumbs.current = [];
    const best = document.createElement('canvas');
    let bestP = -1;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error(tt('Ta przeglądarka nie daje dostępu do kamery. Nagraj wideo i wgraj je z galerii.'));
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        setLoading(tt('Wczytywanie modelu ruchu'));
        const det = await loadDetector('lite');
        setLoading('');
        const c = canvas.current!;
        const g = c.getContext('2d')!;
        let count = 0;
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
            const mirror = facing === 'user';
            g.save();
            if (mirror) {
              g.translate(w, 0);
              g.scale(-1, 1);
            }
            g.drawImage(v, 0, 0, w, h);
            g.restore();
            const t = performance.now();
            let pose = det.detect(v, t, w, h);
            if (pose && mirror) pose = pose.map((q) => ({ ...q, x: w - q.x }));
            const s = an.current!.push(t / 1000, pose, w, h);
            if (s.pose) drawPose(g, s.pose, e, s.ctx, s.segs, s.ghost, {});
            // keep the frame at the deepest point of the rep as its still
            if (s.phase !== 'rest' && s.p !== null && s.p > bestP) {
              bestP = s.p;
              best.getContext('2d')!.drawImage(c, 0, 0, best.width, best.height);
            }
            if (s.count > count) {
              count = s.count;
              thumbs.current.push(best.toDataURL('image/jpeg', 0.72));
              bestP = -1;
              if (voiceRef.current && 'speechSynthesis' in window) {
                const u = new SpeechSynthesisUtterance(String(count));
                u.lang = LOCALE;
                speechSynthesis.cancel();
                speechSynthesis.speak(u);
              }
            }
            setSt(s);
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
  }, [facing]);

  const finish = () => {
    const a = an.current?.finish();
    if (!a || !a.reps.length) {
      toast(tt('Nie zarejestrowano żadnego powtórzenia'));
      return;
    }
    onDone(a, thumbs.current);
  };

  const rules = st?.lastRep?.rules ?? [];
  return (
      <div className="stage">
        <div className="screen" style={{ ['--ar' as string]: ar }}>
          <video ref={video} playsInline muted style={{ opacity: 0 }} />
          <canvas ref={canvas} />
          <div className="hud">
            <span className="badge">{loading || (st?.pose ? tt('Sylwetka wykryta') : tt('Wejdź całym ciałem w kadr'))}</span>
          </div>
        </div>
        <div className="side">
          <div className="counter" aria-live="polite">
            <span className="n num">{st?.count ?? 0}</span>
            <div>
              <div className="phase">{st ? PHASE[st.phase] : '…'}</div>
              <div className="lab">{ttf('powtórzeń, ostatnie: {0}', st?.lastRep ? `${st.lastRep.score}/100` : tt('brak'))}</div>
            </div>
          </div>
          {err && <div className="err">{err}</div>}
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
          <div className="row">
            <button className="btn primary" onClick={finish}>
              {doneLabel ?? tt('Zakończ serię')}</button>
            <button className="btn" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} aria-label={tt('Przełącz kamerę')}>
              <Icon.flip />
            </button>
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
