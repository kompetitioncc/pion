// Standing posture from two photos, front and side. The photos stay on the device: MediaPipe runs here,
// nothing is uploaded or saved. A screening with clear limits, not a diagnosis.
import { FEATURES } from '../../edition';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../App';
import { analyzePosture, POSTURE_SOURCES, type PostureResult, type PostureView } from '../../engine/posture';
import { loadImageDetector } from '../../pose/detector';
import { Icon } from '../icons';
import { tt, ttf, DS } from '../../i18n';

const VIEW_NAME: Record<PostureView, string> = { front: tt('Przodem lub tyłem'), side: tt('Bokiem') };
const HOW: Record<PostureView, string> = {
  front: tt('Stań przodem albo tyłem do aparatu, stopy na szerokość bioder, ręce luźno wzdłuż ciała, wzrok przed siebie. Tyłem lepiej widać barki i biodra.'),
  side: tt('Stań bokiem do aparatu, swobodnie, tak jak zwykle stoisz. Ręce luźno, nie prostuj się na siłę.'),
};

interface Shot { url: string; w: number; h: number; res?: PostureResult; error?: string }

async function readImage(file: Blob): Promise<{ canvas: HTMLCanvasElement; url: string }> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { canvas, url };
}

function Overlay({ shot }: { shot: Shot }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const img = new Image();
    img.src = shot.url;
    img.onload = () => {
      c.width = shot.w;
      c.height = shot.h;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0, shot.w, shot.h);
      const lw = Math.max(2, shot.w / 300);
      for (const l of shot.res?.lines ?? []) {
        g.beginPath();
        g.setLineDash(l.kind === 'plumb' ? [lw * 4, lw * 3] : []);
        g.strokeStyle = l.kind === 'plumb' ? '#ffffff' : l.kind === 'level' ? '#ffb020' : '#2f6bff';
        g.lineWidth = l.kind === 'seg' ? lw * 1.5 : lw;
        g.moveTo(l.a.x, l.a.y);
        g.lineTo(l.b.x, l.b.y);
        g.shadowColor = 'rgba(0,0,0,.6)';
        g.shadowBlur = lw;
        g.stroke();
      }
    };
  }, [shot]);
  const warn = shot.res?.findings.filter((f) => f.status === 'warn').length ?? 0;
  return (
    <canvas
      ref={ref}
      className="posture-img"
      role="img"
      aria-label={ttf('Zdjęcie z naniesioną linią pionu{0}', shot.res ? `, ${warn ? ttf('{0} odchylenia do sprawdzenia', warn) : tt('bez wyraźnych odchyleń')}` : '')}
    />
  );
}

function Slot({ view, shot, busy, onFile }: { view: PostureView; shot?: Shot; busy: boolean; onFile: (f: File) => void }) {
  const id = `photo-${view}`;
  return (
    <div className="panel posture-slot">
      <h2>{VIEW_NAME[view]}</h2>
      <p className="small muted">{HOW[view]}</p>
      {shot && <Overlay shot={shot} />}
      <label className={`btn${shot ? '' : ' primary'}`} htmlFor={id} aria-disabled={busy}>
        <Icon.camera /> {shot ? tt('Inne zdjęcie') : tt('Zrób lub wybierz zdjęcie')}
      </label>
      <input
        id={id}
        className="sr-only"
        type="file"
        accept="image/*"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
      {shot?.error && <p className="warn-t">{shot.error}</p>}
      {shot?.res?.problem && <p className="warn-t">{shot.res.problem}</p>}
      {shot?.res && !shot.res.problem && (
        <ul className="findings">
          {shot.res.findings.map((f) => (
            <li key={f.id} className={f.status}>
              <span className={`dot ${f.status}`} aria-hidden="true" />
              <div>
                <b>{f.name}</b> <span className="muted">{String(f.value).replace('.', DS)}{f.unit === '%' ? tt('% wzrostu') : '°'}</span>
                <div className="small">{f.text}</div>
                {f.tip && <div className="fine">{f.tip}</div>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Posture() {
  const { go } = useApp();
  const [shots, setShots] = useState<Partial<Record<PostureView, Shot>>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (view: PostureView, file: File) => {
    setBusy(tt('Wczytuję model ruchu…'));
    try {
      const { canvas, url } = await readImage(file);
      const det = await loadImageDetector((got, total) => total && setBusy(ttf('Pobieram model ruchu: {0}%', Math.round((got / total) * 100))));
      setBusy(tt('Szukam sylwetki…'));
      const pose = det.detect(canvas);
      const shot: Shot = { url, w: canvas.width, h: canvas.height };
      if (!pose) shot.error = tt('Nie widać sylwetki. Zrób zdjęcie całej postaci, w dobrym świetle, na jednolitym tle.');
      else shot.res = analyzePosture(pose, view);
      setShots((s) => ({ ...s, [view]: shot }));
    } catch (e) {
      setShots((s) => ({ ...s, [view]: { url: '', w: 0, h: 0, error: (e as Error).message } }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="wrap">
      <button className="back" onClick={() => go({ name: 'home' })}>
        <Icon.back /> {' '}{tt('Trening')}</button>
      <div className="top">
        <div>
          <h1>{tt('Postawa')}</h1>
          <p className="lede">
            {tt('Dwa zdjęcia na stojąco: przodem i bokiem. Pion nanosi linię pionu i sprawdza, czy barki, biodra, kolana i głowa się od niej odchylają.')}</p>
        </div>
      </div>
      <div className="panel posture-how">
        <p className="small">
          {tt('Telefon pionowo, na wysokości bioder, 2–3 m od Ciebie, cała sylwetka w kadrze. Obcisły strój albo bielizna sportowa, boso. Zdjęcia nie opuszczają urządzenia i nie są zapisywane.')}</p>
      </div>
      {busy && <p className="small" role="status">{busy}</p>}
      <div className="section two">
        {(['front', 'side'] as PostureView[]).map((v) => (
          <Slot key={v} view={v} shot={shots[v]} busy={!!busy} onFile={(f) => run(v, f)} />
        ))}
      </div>
      <div className="panel section limits">
        <h2>{tt('Czego to nie mówi')}</h2>
        <ul className="small">
          <li>{tt('To przesiew, nie diagnoza. Jedno zdjęcie pokazuje, jak stoisz w tej sekundzie, a ustawienie aparatu i ubranie zmieniają wynik o kilka stopni.')}</li>
          <li>{tt('Postawa na stojąco słabo przewiduje ból. Ludzie bez bólu mają bardzo różne postawy, a odchylenie nie oznacza, że coś jest źle.')}</li>
          <li>{tt('Skoliozy nie da się ocenić ze zdjęcia. Jeśli jeden bark i jedno biodro są stale wyżej albo w skłonie do przodu jedna strona pleców jest wyższa, zgłoś się do lekarza.')}</li>
          <li>{tt('Ból, drętwienie albo uraz: najpierw fizjoterapeuta lub lekarz, potem trening.')}</li>
        </ul>
        <details className="why">
          <summary>{tt('Źródła')}</summary>
          <ul>
            {POSTURE_SOURCES.map((x) => (
              <li key={x.doi}>
                {x.text}{' '}
                <a href={`https://doi.org/${x.doi}`} target="_blank" rel="noreferrer">
                  {x.ref}
                </a>
              </li>
            ))}
          </ul>
          <p className="fine">{tt('Źródła wyszukane w PubMed.')}</p>
        </details>
      </div>
      {FEATURES.plan && (
        <button className="btn section" onClick={() => go({ name: 'plan' })}>
          <Icon.plan /> {' '}{tt('Plan treningowy z uwzględnieniem zdrowia')}</button>
      )}
    </div>
  );
}
