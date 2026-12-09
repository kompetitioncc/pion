import { useRef, useState } from 'react';
import { useApp } from '../../App';
import { EXERCISES } from '../../engine/exercises';
import type { ExerciseId } from '../../engine/types';
import { getKeepVideo, getLoad, getProfile, setLoad, setProfile } from '../../store/prefs';
import { CameraPlan, Figure, figAspect, targetOf } from '../Figure';
import { Icon } from '../icons';

const num = (s: string, lo: number, hi: number) => {
  const v = Number(s.replace(',', '.'));
  return Number.isFinite(v) && v >= lo && v <= hi ? v : null;
};

export function Setup({ ex }: { ex: ExerciseId }) {
  const { go, setPending, blocked, paywall } = useApp();
  const e = EXERCISES[ex];
  const p0 = getProfile();
  const [h, setH] = useState(String(p0.heightCm));
  const [m, setM] = useState(String(p0.massKg));
  const [l, setL] = useState(String(getLoad(ex)));
  const file = useRef<HTMLInputElement>(null);

  const hv = num(h, 120, 230), mv = num(m, 30, 250), lv = e.usesLoad ? num(l || '0', 0, 500) : 0;
  const valid = hv !== null && mv !== null && lv !== null;
  const profile = () => {
    setProfile({ heightCm: hv!, massKg: mv! });
    if (e.usesLoad) setLoad(ex, lv!);
    return { heightCm: hv!, massKg: mv!, loadKg: lv! };
  };
  const gate = () => {
    const why = blocked(ex);
    if (why) paywall(why);
    return !why;
  };

  const pick = (f: File | undefined) => {
    if (!f || !valid) return;
    if (!gate()) return;
    setPending({ url: URL.createObjectURL(f), file: f, ex, profile: profile(), name: f.name });
    go({ name: 'trim' });
  };

  const front = e.views[0] === 'front';
  return (
    <div className="wrap">
      <button className="back" onClick={() => go({ name: 'home' })}>
        <Icon.back /> Ćwiczenia
      </button>
      <div className="setup">
        <div>
          <h1>{e.name}</h1>
          <p className="lede muted" style={{ marginTop: 8 }}>{e.short}</p>
          <div className="fig-big" style={{ marginTop: 20, aspectRatio: String(Math.max(1, figAspect(ex) * 0.9)) }}>
            <Figure id={ex} animate />
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>
            Szary: pozycja startowa. Niebieski: ruch do punktu zwrotnego, cel: {targetOf(ex)}. Przerywana linia: pion nad środkiem stopy.
          </p>
          <div className="how">
            <CameraPlan front={front} dist={ex === 'pushup' ? '2 m' : front ? '2,5 m' : '2,5–3 m'} />
            <div>
              <h2 className="as-h3">Ustawienie telefonu</h2>
              <p className="muted" style={{ marginTop: 4 }}>{e.camera}</p>
            </div>
          </div>
        </div>

        <form className="form panel" onSubmit={(ev) => ev.preventDefault()}>
          <h2>Twoje dane</h2>
          <p className="muted small">Wzrost służy do przeliczenia pikseli na centymetry, a masa i obciążenie do szacunku mocy.</p>
          <div className="fields">
            <label className="f" htmlFor="f-h">
              Wzrost
              <span className="unit">
                <input id="f-h" inputMode="decimal" value={h} onChange={(x) => setH(x.target.value)} aria-invalid={hv === null} />
                <em>cm</em>
              </span>
            </label>
            <label className="f" htmlFor="f-m">
              Masa ciała
              <span className="unit">
                <input id="f-m" inputMode="decimal" value={m} onChange={(x) => setM(x.target.value)} aria-invalid={mv === null} />
                <em>kg</em>
              </span>
            </label>
            {e.usesLoad && (
              <label className="f" htmlFor="f-l">
                Obciążenie
                <span className="unit">
                  <input id="f-l" inputMode="decimal" value={l} onChange={(x) => setL(x.target.value)} aria-invalid={lv === null} />
                  <em>kg</em>
                </span>
                <span className="hint">Suma: sztanga z talerzami lub oba hantle. 0 bez obciążenia.</span>
              </label>
            )}
          </div>
          {!valid && <p className="small" style={{ color: 'var(--bad)' }}>Sprawdź wartości: wzrost 120–230 cm, masa 30–250 kg.</p>}
          <div className="actions">
            <button type="button" className="btn primary" disabled={!valid} onClick={() => file.current?.click()}>
              <Icon.video /> Wgraj nagranie
            </button>
            <button
              type="button"
              className="btn"
              disabled={!valid}
              onClick={() => gate() && go({ name: 'live', ex, profile: profile() })}
            >
              <Icon.camera /> Kamera na żywo
            </button>
          </div>
          <input ref={file} type="file" accept="video/*" hidden onChange={(x) => pick(x.target.files?.[0])} />
          <p className="fine">
            Analiza działa w całości na tym urządzeniu, nagranie nie jest nigdzie wysyłane.{' '}
            {getKeepVideo() ? 'Zostaje w pamięci aplikacji, żeby raport mógł pokazać linie na wideo; wyłączysz to w Koncie.' : 'Nie zapisujemy go: w raporcie zostaje szkielet ruchu i kadry powtórzeń.'}{' '}
            Najlepiej sprawdza się nagranie jednej serii, do 3 minut.
          </p>
        </form>
      </div>
    </div>
  );
}
