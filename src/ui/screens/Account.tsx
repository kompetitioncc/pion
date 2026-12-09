import { useEffect, useState } from 'react';
import { useApp } from '../../App';
import { PRICE_FALLBACK } from '../../billing/billing';
import { clearSessions } from '../../store/db';
import { clearPrefs, FREE_PER_WEEK, getKeepVideo, getProfile, getVoice, setKeepVideo, setProfile, setVoice, usesThisWeek } from '../../store/prefs';
import { clearTraining } from '../../store/training';
import { Mark } from '../icons';
import { StravaPanel } from './StravaPanel';

const LEGAL = { terms: 'https://pion.app/regulamin', privacy: 'https://pion.app/prywatnosc' };

const ROWS: [string, string, string][] = [
  ['Przysiad i pompka', 'tak', 'tak'],
  ['Martwy ciąg, martwy ciąg rumuński, wyciskanie nad głowę, wykrok', 'nie', 'tak'],
  ['Analizy', `${FREE_PER_WEEK} na tydzień`, 'bez limitu'],
  ['Szkielet, kąty i wzorzec ruchu na Twoim wideo', 'tak', 'tak'],
  ['Wideo z liniami do udostępnienia', 'tak', 'tak'],
  ['Prędkość (m/s), moc (W), tor ruchu w cm', 'nie', 'tak'],
  ['Strefy prędkości, spadek prędkości, szacowane maksimum', 'nie', 'tak'],
  ['Plan treningowy', '1. tydzień', '4 tygodnie'],
  ['Strava: wysyłanie treningów, import cardio', 'tak', 'tak'],
  ['Raport PDF', 'nie', 'tak'],
  ['Historia', '5 ostatnich', 'pełna'],
];

function usePrice() {
  const { billing } = useApp();
  const [price, setPrice] = useState(PRICE_FALLBACK);
  useEffect(() => {
    billing.price().then(setPrice).catch(() => {});
  }, [billing]);
  return price;
}

export function Paywall({ reason, onClose }: { reason: string; onClose: () => void }) {
  const { billing, setPlan, toast } = useApp();
  const price = usePrice();
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [restoring, setRestoring] = useState(false);
  const buy = async () => {
    setBusy(true);
    try {
      const p = await billing.purchase();
      setPlan(p);
      if (p.active) {
        toast('Pion Pro aktywny');
        onClose();
      }
    } catch (e) {
      const m = (e as { code?: string; message?: string });
      if (m.code !== 'PURCHASE_CANCELLED' && !/cancel/i.test(m.message ?? '')) toast(m.message || 'Zakup nie powiódł się');
    } finally {
      setBusy(false);
    }
  };
  const restore = async () => {
    if (billing.kind === 'stripe' && !restoring) return setRestoring(true);
    setBusy(true);
    try {
      const r = await billing.restore(email.trim());
      if (r === 'email-sent') toast('Wysłaliśmy link na podany adres');
      else {
        setPlan(r);
        toast(r.active ? 'Przywrócono Pion Pro' : 'Nie znaleziono aktywnej subskrypcji');
        if (r.active) onClose();
      }
    } catch (e) {
      toast((e as Error).message || 'Nie udało się przywrócić zakupu');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="pw-t" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ color: 'var(--plate)' }}>
            <Mark size={40} />
          </div>
          <button className="btn ghost" onClick={onClose} aria-label="Zamknij">
            Zamknij
          </button>
        </div>
        <h2 id="pw-t" style={{ marginTop: 8 }}>Pion Pro</h2>
        {reason && <p className="muted" style={{ marginTop: 6 }}>{reason}</p>}
        <div style={{ margin: '18px 0' }}>
          <span className="price">{price}</span> <span className="muted">/ miesiąc</span>
          <p className="small muted" style={{ marginTop: 6 }}>
            7 dni za darmo, potem {price} co miesiąc. Subskrypcja odnawia się automatycznie; anulujesz ją w dowolnym momencie
            {billing.kind === 'native' ? ' w ustawieniach konta App Store lub Google Play' : ' w panelu płatności'}, najpóźniej 24 godziny przed końcem okresu.
          </p>
        </div>
        <div className="tablewrap compare">
          <table>
            <thead>
              <tr>
                <th>Funkcja</th>
                <th>Darmowy</th>
                <th>Pro</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([f, a, b]) => (
                <tr key={f}>
                  <td className="l">{f}</td>
                  <td className={a === 'nie' ? 'no' : ''}>{a}</td>
                  <td className="yes">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="actions" style={{ marginTop: 18 }}>
          <button className="btn primary" disabled={busy} onClick={buy}>
            {busy ? 'Chwileczkę…' : 'Wypróbuj 7 dni za darmo'}
          </button>
        </div>
        {restoring && (
          <label className="f" htmlFor="pw-mail" style={{ marginTop: 14 }}>
            E-mail użyty przy zakupie
            <span className="unit">
              <input id="pw-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </span>
          </label>
        )}
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
          <button className="btn ghost" disabled={busy} onClick={restore}>
            {restoring ? 'Wyślij link' : 'Przywróć zakup'}
          </button>
          <span className="small">
            <a href={LEGAL.terms} target="_blank" rel="noreferrer">Regulamin</a> i <a href={LEGAL.privacy} target="_blank" rel="noreferrer">prywatność</a>
          </span>
        </div>
        {billing.kind === 'demo' && <p className="fine" style={{ marginTop: 10 }}>Wersja podglądowa: płatności nie są podłączone, przycisk włącza Pro lokalnie na 7 dni.</p>}
      </div>
    </div>
  );
}

export function Account() {
  const { plan, paywall, billing, setPlan, toast } = useApp();
  const price = usePrice();
  const p0 = getProfile();
  const [h, setH] = useState(String(p0.heightCm));
  const [m, setM] = useState(String(p0.massKg));
  const [voice, setV] = useState(getVoice());
  const [keep, setK] = useState(getKeepVideo());
  const [confirm, setConfirm] = useState(false);
  const save = () => {
    const hv = Number(h.replace(',', '.')), mv = Number(m.replace(',', '.'));
    if (hv >= 120 && hv <= 230 && mv >= 30 && mv <= 250) {
      setProfile({ heightCm: hv, massKg: mv });
      toast('Zapisano');
    } else toast('Wzrost 120–230 cm, masa 30–250 kg');
  };
  const renew = plan.renews ? new Date(plan.renews).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  return (
    <div className="wrap">
      <div className="top">
        <div>
          <h1>Konto</h1>
          <p className="lede">Plan, dane do obliczeń i prywatność.</p>
        </div>
      </div>
      <div className="two" style={{ alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 16 }}>
          {plan.active ? (
            <div className="plan">
              <div>
                <h2>Pion Pro</h2>
                <p style={{ opacity: 0.9 }}>
                  {plan.trial ? 'Okres próbny' : 'Aktywny'}
                  {renew ? (plan.willRenew ? `, odnowienie ${renew}` : `, ważny do ${renew}`) : ''}
                </p>
              </div>
              <button
                className="btn"
                onClick={async () => {
                  await billing.manage();
                  setPlan(await billing.status());
                }}
              >
                Zarządzaj
              </button>
            </div>
          ) : (
            <div className="plan">
              <div>
                <h2>Plan darmowy</h2>
                <p style={{ opacity: 0.9 }}>
                  {Math.max(0, FREE_PER_WEEK - usesThisWeek())} z {FREE_PER_WEEK} analiz w tym tygodniu. Pro: {price} miesięcznie.
                </p>
              </div>
              <button className="btn" onClick={() => paywall()}>
                Przejdź na Pro
              </button>
            </div>
          )}
          <div className="panel form">
            <h2>Dane do obliczeń</h2>
            <div className="fields">
              <label className="f" htmlFor="a-h">
                Wzrost
                <span className="unit">
                  <input id="a-h" inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} />
                  <em>cm</em>
                </span>
              </label>
              <label className="f" htmlFor="a-m">
                Masa ciała
                <span className="unit">
                  <input id="a-m" inputMode="decimal" value={m} onChange={(e) => setM(e.target.value)} />
                  <em>kg</em>
                </span>
              </label>
            </div>
            <div>
              <button className="btn" onClick={save}>
                Zapisz
              </button>
            </div>
            <label className="switch" htmlFor="a-v">
              <span>Liczenie powtórzeń głosem w trybie kamery</span>
              <input
                id="a-v"
                type="checkbox"
                checked={voice}
                onChange={(e) => {
                  setV(e.target.checked);
                  setVoice(e.target.checked);
                }}
              />
            </label>
            <label className="switch" htmlFor="a-k">
              <span>Zachowuj nagrania na urządzeniu (linie na wideo w raporcie, eksport filmu)</span>
              <input
                id="a-k"
                type="checkbox"
                checked={keep}
                onChange={(e) => {
                  setK(e.target.checked);
                  setKeepVideo(e.target.checked);
                }}
              />
            </label>
          </div>
        </div>
        <StravaPanel />
        <div className="panel" style={{ display: 'grid', gap: 14 }}>
          <h2>Prywatność</h2>
          <p>
            Model sylwetki działa na Twoim urządzeniu. Nagrania nie opuszczają telefonu ani komputera: zostają tylko w pamięci aplikacji (30 ostatnich, możesz to wyłączyć), razem ze szkieletem ruchu, wynikami i kadrami powtórzeń. Do Stravy trafia tylko to, co sam wyślesz: nazwa ćwiczenia, serie, ciężar i wynik, bez wideo.
          </p>
          <p className="muted small">Nie mamy kont użytkowników ani analityki. Płatności obsługuje App Store, Google Play lub Stripe; nie widzimy danych karty.</p>
          {!confirm ? (
            <div>
              <button className="btn danger" onClick={() => setConfirm(true)}>
                Usuń wszystkie dane z urządzenia
              </button>
            </div>
          ) : (
            <div className="err">
              <p>Usunąć całą historię analiz i ustawienia? Subskrypcja pozostanie aktywna.</p>
              <div className="row" style={{ marginTop: 12 }}>
                <button
                  className="btn danger"
                  onClick={async () => {
                    await clearSessions();
                    clearPrefs();
                    clearTraining();
                    try {
                      localStorage.setItem('pion.sample', '1');
                    } catch {
                      /* ignore */
                    }
                    window.dispatchEvent(new Event('pion:sessions'));
                    setConfirm(false);
                    toast('Dane usunięte');
                  }}
                >
                  Usuń
                </button>
                <button className="btn" onClick={() => setConfirm(false)}>
                  Anuluj
                </button>
              </div>
            </div>
          )}
          <p className="fine">
            Pion to narzędzie treningowe, nie wyrób medyczny. <a href={LEGAL.terms} target="_blank" rel="noreferrer">Regulamin</a>,{' '}
            <a href={LEGAL.privacy} target="_blank" rel="noreferrer">polityka prywatności</a>.
          </p>
        </div>
      </div>
    </div>
  );
}
