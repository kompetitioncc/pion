import { FEATURES, FREE_EDITION } from '../../edition';
import { clearChat, coachConsent, setCoachConsent } from '../../coach/chat';
import { useEffect, useState } from 'react';
import { COPYRIGHT } from '../../legal/docs';
import { useApp } from '../../App';
import { PRICE_FALLBACK } from '../../billing/billing';
import { PLAN_ROWS } from '../../billing/plans';
import { clearSessions } from '../../store/db';
import { clearPrefs, FREE_PER_WEEK, getKeepVideo, getProfile, getVoice, setKeepVideo, setProfile, setVoice, usesThisWeek } from '../../store/prefs';
import { clearTraining } from '../../store/training';
import { clearWorkouts } from '../../store/workout';
import { Mark } from '../icons';
import { StravaPanel } from './StravaPanel';
import { BugSheet } from './Feedback';
import { AccountPanel } from './SignIn';
import { accountsAvailable } from '../../auth/account';
import { tt, ttf, LOCALE, lang, setLang } from '../../i18n';

const LEGAL = { terms: '#regulamin', privacy: '#prywatnosc' };

const ROWS = PLAN_ROWS;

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
        toast(tt('Pion Pro aktywny'));
        onClose();
      }
    } catch (e) {
      const m = (e as { code?: string; message?: string });
      if (m.code !== 'PURCHASE_CANCELLED' && !/cancel/i.test(m.message ?? '')) toast(m.message || tt('Zakup nie powiódł się'));
    } finally {
      setBusy(false);
    }
  };
  const restore = async () => {
    if (billing.kind === 'stripe' && !restoring) return setRestoring(true);
    setBusy(true);
    try {
      const r = await billing.restore(email.trim());
      if (r === 'email-sent') toast(tt('Wysłaliśmy link na podany adres'));
      else {
        setPlan(r);
        toast(r.active ? tt('Przywrócono Pion Pro') : tt('Nie znaleziono aktywnej subskrypcji'));
        if (r.active) onClose();
      }
    } catch (e) {
      toast((e as Error).message || tt('Nie udało się przywrócić zakupu'));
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
          <button className="btn ghost" onClick={onClose} aria-label={tt('Zamknij')}>
            {tt('Zamknij')}</button>
        </div>
        <h2 id="pw-t" style={{ marginTop: 8 }}>{tt('Pion Pro')}</h2>
        {reason && <p className="muted" style={{ marginTop: 6 }}>{reason}</p>}
        <div style={{ margin: '18px 0' }}>
          <span className="price">{price}</span> <span className="muted">{tt('/ miesiąc')}</span>
          <p className="small muted" style={{ marginTop: 6 }}>
            {ttf('7 dni za darmo, potem {0} co miesiąc. Subskrypcja odnawia się automatycznie; anulujesz ją w dowolnym momencie{1}, najpóźniej 24 godziny przed końcem okresu.', price, billing.kind === 'native' ? tt(' w ustawieniach konta App Store lub Google Play') : tt(' w panelu płatności'))}</p>
        </div>
        <div className="tablewrap compare">
          <table>
            <thead>
              <tr>
                <th>{tt('Funkcja')}</th>
                <th>{tt('Darmowy')}</th>
                <th>{tt('Pro')}</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([f, a, b]) => (
                <tr key={f}>
                  <td className="l">{f}</td>
                  <td className={a === 'nie' ? 'no' : ''}>{tt(a)}</td>
                  <td className="yes">{tt(b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="actions" style={{ marginTop: 18 }}>
          <button className="btn primary" disabled={busy} onClick={buy}>
            {busy ? tt('Chwileczkę…') : tt('Wypróbuj 7 dni za darmo')}
          </button>
        </div>
        {restoring && (
          <label className="f" htmlFor="pw-mail" style={{ marginTop: 14 }}>
            {tt('E-mail użyty przy zakupie')}<span className="unit">
              <input id="pw-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </span>
          </label>
        )}
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
          <button className="btn ghost" disabled={busy} onClick={restore}>
            {restoring ? tt('Wyślij link') : tt('Przywróć zakup')}
          </button>
          <span className="small">
            <a href={LEGAL.terms}>{tt('Regulamin')}</a> i <a href={LEGAL.privacy}>{tt('prywatność')}</a>
          </span>
        </div>
        {billing.kind === 'demo' && <p className="fine" style={{ marginTop: 10 }}>{tt('Wersja podglądowa: płatności nie są podłączone, przycisk włącza Pro lokalnie na 7 dni.')}</p>}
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
  const [bug, setBug] = useState(false);
  const save = () => {
    const hv = Number(h.replace(',', '.')), mv = Number(m.replace(',', '.'));
    if (hv >= 120 && hv <= 230 && mv >= 30 && mv <= 250) {
      setProfile({ heightCm: hv, massKg: mv });
      toast(tt('Zapisano'));
    } else toast(tt('Wzrost 120–230 cm, masa 30–250 kg'));
  };
  const renew = plan.renews ? new Date(plan.renews).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  return (
    <div className="wrap">
      <div className="top">
        <div>
          <h1>{tt('Konto')}</h1>
          <p className="lede">{FREE_EDITION ? tt('Dane do obliczeń i prywatność.') : tt('Plan, dane do obliczeń i prywatność.')}</p>
        </div>
      </div>
      <div className="two" style={{ alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 16 }}>
          {accountsAvailable() && <AccountPanel />}
          {billing.kind === 'free' ? (
            <div className="plan">
              <div>
                <h2>{tt('Wszystko za darmo')}</h2>
                <p style={{ opacity: 0.9 }}>{tt('Cała analiza bez opłat i limitów.')}</p>
              </div>
              <button className="btn" onClick={() => setBug(true)}>
                {tt('Zgłoś błąd lub pomysł')}</button>
            </div>
          ) : billing.kind === 'beta' ? (
            <div className="plan">
              <div>
                <h2>{tt('Zamknięta beta')}</h2>
                <p style={{ opacity: 0.9 }}>{tt('Masz wszystkie funkcje Pro za darmo na czas testów. Płatności są wyłączone.')}</p>
              </div>
              <button className="btn" onClick={() => setBug(true)}>
                {tt('Zgłoś błąd')}</button>
            </div>
          ) : plan.active ? (
            <div className="plan">
              <div>
                <h2>{tt('Pion Pro')}</h2>
                <p style={{ opacity: 0.9 }}>
                  {plan.trial ? tt('Okres próbny') : tt('Aktywny')}
                  {renew ? (plan.willRenew ? `, odnowienie ${renew}` : ttf(', ważny do {0}', renew)) : ''}
                </p>
              </div>
              <button
                className="btn"
                onClick={async () => {
                  await billing.manage();
                  setPlan(await billing.status());
                }}
              >
                {tt('Zarządzaj')}</button>
            </div>
          ) : (
            <div className="plan">
              <div>
                <h2>{tt('Plan darmowy')}</h2>
                <p style={{ opacity: 0.9 }}>
                  {ttf('{0} z {1} analiz w tym tygodniu. Pro: {2} miesięcznie.', Math.max(0, FREE_PER_WEEK - usesThisWeek()), FREE_PER_WEEK, price)}</p>
              </div>
              <button className="btn" onClick={() => paywall()}>
                {tt('Przejdź na Pro')}</button>
            </div>
          )}
          <div className="panel form">
            <h2>{tt('Dane do obliczeń')}</h2>
            <div className="fields">
              <label className="f" htmlFor="a-h">
                {tt('Wzrost')}<span className="unit">
                  <input id="a-h" inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} />
                  <em>cm</em>
                </span>
              </label>
              <label className="f" htmlFor="a-m">
                {tt('Masa ciała')}<span className="unit">
                  <input id="a-m" inputMode="decimal" value={m} onChange={(e) => setM(e.target.value)} />
                  <em>kg</em>
                </span>
              </label>
            </div>
            <div>
              <button className="btn" onClick={save}>
                {tt('Zapisz')}</button>
            </div>
            <label className="switch" htmlFor="a-v">
              <span>{tt('Liczenie powtórzeń głosem w trybie kamery')}</span>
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
              <span>{tt('Zachowuj nagrania na urządzeniu (linie na wideo w raporcie, eksport filmu)')}</span>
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
            <div className="field">
              <span className="lab" id="a-lang">Język · Language</span>
              <div className="seg" role="group" aria-labelledby="a-lang">
                <button lang="pl" aria-pressed={lang === 'pl'} onClick={() => lang !== 'pl' && setLang('pl')}>
                  Polski
                </button>
                <button lang="en" aria-pressed={lang === 'en'} onClick={() => lang !== 'en' && setLang('en')}>
                  English
                </button>
              </div>
            </div>
          </div>
        </div>
        {FEATURES.strava && <StravaPanel />}
        <div className="panel" style={{ display: 'grid', gap: 14 }}>
          <h2>{tt('Prywatność')}</h2>
          <p>
            {FEATURES.strava
              ? tt('Model sylwetki działa na Twoim urządzeniu. Nagrania nie opuszczają telefonu ani komputera: zostają tylko w pamięci aplikacji (30 ostatnich, możesz to wyłączyć), razem ze szkieletem ruchu, wynikami i kadrami powtórzeń. Do Stravy trafia tylko to, co sam wyślesz: nazwa ćwiczenia, serie, ciężar i wynik, bez wideo.')
              : tt('Model sylwetki działa na Twoim urządzeniu. Nagrania nie opuszczają telefonu: zostają tylko w pamięci aplikacji (30 ostatnich, możesz to wyłączyć), razem ze szkieletem ruchu, wynikami i kadrami powtórzeń.')}</p>
          {billing.kind === 'beta' && (
            <p className="small">{tt('W becie możesz sam wysłać zespołowi wybraną analizę (szkielet ruchu, wyniki i Twoje poprawki, opcjonalnie nagranie), żeby pomóc dopracować model. Bez Twojego kliknięcia nic nie jest wysyłane, a wysłaną analizę wycofasz z jej raportu.')}</p>
          )}
          {FEATURES.coach && <CoachConsentRow />}
          <p className="muted small">
            {FREE_EDITION
              ? tt('Konto jest dobrowolne: zalogowanie zapisuje historię analiz (bez nagrań wideo) na serwerze Pion, żeby nie zginęła przy zmianie telefonu. Nie używamy analityki ani reklam.')
              : tt('Konto jest dobrowolne: zalogowanie zapisuje historię analiz (bez nagrań wideo), treningi i plan na serwerze Pion, żeby nie zginęły przy zmianie telefonu. Nie używamy analityki ani reklam. Płatności obsługuje App Store, Google Play lub Stripe; nie widzimy danych karty.')}</p>
          {!confirm ? (
            <div>
              <button className="btn danger" onClick={() => setConfirm(true)}>
                {tt('Usuń wszystkie dane z urządzenia')}</button>
            </div>
          ) : (
            <div className="err">
              <p>{FREE_EDITION ? tt('Usunąć całą historię analiz i ustawienia?') : tt('Usunąć całą historię analiz i ustawienia? Subskrypcja pozostanie aktywna.')}</p>
              <div className="row" style={{ marginTop: 12 }}>
                <button
                  className="btn danger"
                  onClick={async () => {
                    await clearSessions();
                    clearPrefs();
                    clearTraining();
                    clearWorkouts();
                    clearChat();
                    try {
                      localStorage.setItem('pion.sample', '1');
                    } catch {
                      /* ignore */
                    }
                    window.dispatchEvent(new Event('pion:sessions'));
                    setConfirm(false);
                    toast(tt('Dane usunięte'));
                  }}
                >
                  {tt('Usuń')}</button>
                <button className="btn" onClick={() => setConfirm(false)}>
                  {tt('Anuluj')}</button>
              </div>
            </div>
          )}
          <p className="fine">
            {tt('Pion to narzędzie treningowe, nie wyrób medyczny.')}{' '}<a href={LEGAL.terms}>{tt('Regulamin')}</a>,{' '}
            <a href={LEGAL.privacy}>{tt('polityka prywatności')}</a>.
          </p>
          <p className="fine">{COPYRIGHT}</p>
        </div>
      </div>
      {bug && <BugSheet onClose={() => setBug(false)} screen="account" />}
    </div>
  );
}

function CoachConsentRow() {
  const [on, setOn] = useState(coachConsent);
  if (!on) return <p className="small">{tt('Trener AI wysyła pytanie i podsumowanie Twoich danych do Anthropic dopiero po Twojej zgodzie, udzielanej przy pierwszym otwarciu.')}</p>;
  return (
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <p className="small" style={{ flex: '1 1 260px' }}>{tt('Zgoda na trenera AI: pytania i podsumowanie Twoich danych trafiają do Anthropic, PBC.')}</p>
      <button className="btn" onClick={() => { setCoachConsent(false); clearChat(); setOn(false); }}>{tt('Wycofaj zgodę')}</button>
    </div>
  );
}
