// Sign-in (e-mail code, Apple, Google, Facebook) and the account panel.
import { useEffect, useState } from 'react';
import { useApp } from '../../App';
import { currentUser, deleteAccount, providers, sendCode, signInWith, signOut, verifyCode, type Providers, type User } from '../../auth/account';
import { forgetSync, lastSynced, syncNow } from '../../auth/sync';
import { clearChat } from '../../coach/chat';
import { clearSessions } from '../../store/db';
import { fmtDate } from './History';
import { tt, ttf } from '../../i18n';

export function useUser(): User | null {
  const [u, setU] = useState(currentUser);
  useEffect(() => {
    const on = () => setU(currentUser());
    window.addEventListener('pion:account', on);
    return () => window.removeEventListener('pion:account', on);
  }, []);
  return u;
}

export function useProviders(): Providers | null {
  const [p, setP] = useState<Providers | null>(null);
  useEffect(() => {
    providers().then(setP);
  }, []);
  return p;
}
export const anyProvider = (p: Providers | null) => !!p && (p.email || p.apple || p.google || p.facebook);

const Apple = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
    <path d="M16.37 12.6c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.77-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-2.99-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.89 1.15 9.14.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.77.74 2.98.72 1.24-.02 2.02-1.12 2.77-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.4-.92-2.41-3.66ZM14.1 5.86c.63-.77 1.06-1.83.94-2.9-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.27Z" />
  </svg>
);
const Google = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.5 5.5 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.17 3.57-8.81Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.95h-4v3.1A12 12 0 0 0 12 24Z" />
    <path fill="#FBBC05" d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58v-3.1h-4a12 12 0 0 0 0 10.78l4-3.1Z" />
    <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.43-3.43A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.27 6.61l4 3.1C6.22 6.86 8.87 4.75 12 4.75Z" />
  </svg>
);
const Facebook = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
    <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07Z" />
  </svg>
);

/** The sign-in panel: provider buttons and the e-mail code. */
export function SignIn({ title, lede }: { title?: string; lede?: string }) {
  const { toast } = useApp();
  const p = useProviders();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!p) return <div className="panel muted">{tt('Wczytywanie…')}</div>;
  if (!anyProvider(p))
    return (
      <div className="panel">
        <p className="muted">{tt('Logowanie nie jest jeszcze włączone na tym serwerze.')}</p>
      </div>
    );
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="panel form signin" style={{ display: 'grid', gap: 14 }}>
      <div>
        <h2>{title ?? tt('Zaloguj się')}</h2>
        <p className="muted small" style={{ marginTop: 4 }}>{lede ?? tt('Konto zachowuje historię analiz, treningi i plan, także po zmianie telefonu.')}</p>
      </div>
      <div className="signin-btns">
        {p.apple && (
          <button className="btn sso apple" disabled={busy} onClick={() => run(() => signInWith('apple'))}>
            <Apple /> {tt('Zaloguj się przez Apple')}
          </button>
        )}
        {p.google && (
          <button className="btn sso google" disabled={busy} onClick={() => run(() => signInWith('google'))}>
            <Google /> {tt('Zaloguj się przez Google')}
          </button>
        )}
        {p.facebook && (
          <button className="btn sso facebook" disabled={busy} onClick={() => run(() => signInWith('facebook'))}>
            <Facebook /> {tt('Zaloguj się przez Facebooka')}
          </button>
        )}
      </div>
      {p.email && (
        <form
          style={{ display: 'grid', gap: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!sent)
              run(async () => {
                await sendCode(email.trim());
                setSent(true);
                toast(tt('Wysłaliśmy kod na podany adres'));
              });
            else run(() => verifyCode(email.trim(), code));
          }}
        >
          {(p.apple || p.google || p.facebook) && <div className="or">{tt('albo kodem z e-maila')}</div>}
          <label className="f" htmlFor="si-e">
            {tt('E-mail')}
            <span className="unit">
              <input id="si-e" type="email" autoComplete="email" required value={email} readOnly={sent} onChange={(e) => setEmail(e.target.value)} />
            </span>
          </label>
          {sent && (
            <label className="f" htmlFor="si-c">
              {tt('Kod z e-maila')}
              <span className="unit">
                <input id="si-c" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
              </span>
            </label>
          )}
          <div className="row">
            <button className="btn primary" type="submit" disabled={busy}>
              {sent ? tt('Zaloguj') : tt('Wyślij kod')}
            </button>
            {sent && (
              <button
                className="btn ghost"
                type="button"
                onClick={() => {
                  setSent(false);
                  setCode('');
                }}
              >
                {tt('Inny adres')}</button>
            )}
          </div>
        </form>
      )}
      <p className="fine">
        {tt('Logując się, akceptujesz')}{' '}<a href="#regulamin">{tt('regulamin')}</a>{' '}{tt('i')}{' '}<a href="#prywatnosc">{tt('politykę prywatności')}</a>.
      </p>
    </div>
  );
}

/** In Account: who is signed in, sync, sign-out and account deletion. */
export function AccountPanel() {
  const { toast } = useApp();
  const user = useUser();
  const [last, setLast] = useState(lastSynced);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | 'out' | 'delete'>(null);
  useEffect(() => {
    const on = () => setLast(lastSynced());
    window.addEventListener('pion:synced', on);
    return () => window.removeEventListener('pion:synced', on);
  }, []);
  if (!user) return <SignIn />;
  const who = user.email ?? user.name ?? tt('Konto bez adresu e-mail');
  return (
    <div className="panel" style={{ display: 'grid', gap: 12 }}>
      <h2>{tt('Konto')}</h2>
      <p>
        <b>{who}</b>
        <br />
        <span className="small muted">
          {ttf('Logowanie: {0}', user.providers.map((x) => ({ email: tt('kod e-mail'), apple: 'Apple', google: 'Google', facebook: 'Facebook' })[x] ?? x).join(', '))}
        </span>
      </p>
      <p className="small muted">
        {last ? ttf('Historia zsynchronizowana: {0}.', fmtDate(last)) : tt('Historia jeszcze nie została zsynchronizowana.')} {tt('Nagrania wideo zostają na urządzeniu.')}
      </p>
      <div className="row">
        <button
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await syncNow();
              toast(tt('Zsynchronizowano'));
            } catch (e) {
              toast((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? tt('Synchronizacja…') : tt('Synchronizuj teraz')}
        </button>
        <button className="btn ghost" onClick={() => setConfirm('out')}>
          {tt('Wyloguj')}</button>
        <button className="btn ghost danger" onClick={() => setConfirm('delete')}>
          {tt('Usuń konto')}</button>
      </div>
      {confirm === 'out' && (
        <div className="err">
          <p>{tt('Wylogować? Historia zostaje na koncie. Możesz też usunąć ją z tego urządzenia, np. gdy to nie Twój telefon.')}</p>
          <div className="row" style={{ marginTop: 12 }}>
            <button
              className="btn"
              onClick={async () => {
                await syncNow().catch(() => {});
                await signOut();
                forgetSync();
                clearChat();
                setConfirm(null);
              }}
            >
              {tt('Wyloguj')}</button>
            <button
              className="btn danger"
              onClick={async () => {
                await syncNow().catch(() => {});
                await signOut();
                forgetSync();
                await clearSessions();
                for (const k of ['pion.workouts', 'pion.plan', 'pion.workout', 'pion.coach']) localStorage.removeItem(k);
                window.dispatchEvent(new Event('pion:sessions'));
                window.dispatchEvent(new Event('pion:workout'));
                window.dispatchEvent(new Event('pion:training'));
                setConfirm(null);
              }}
            >
              {tt('Wyloguj i usuń z urządzenia')}</button>
            <button className="btn ghost" onClick={() => setConfirm(null)}>
              {tt('Anuluj')}</button>
          </div>
        </div>
      )}
      {confirm === 'delete' && (
        <div className="err">
          <p>{tt('Usunąć konto? Usuniemy z serwera konto, zsynchronizowaną historię, treningi i plan oraz analizy wysłane w czasie testów. Tego nie da się cofnąć. Dane na tym urządzeniu zostaną, a subskrypcję anulujesz osobno w App Store, Google Play lub panelu płatności.')}</p>
          <div className="row" style={{ marginTop: 12 }}>
            <button
              className="btn danger"
              onClick={async () => {
                try {
                  await deleteAccount();
                  forgetSync();
                  toast(tt('Konto usunięte'));
                } catch (e) {
                  toast((e as Error).message);
                }
                setConfirm(null);
              }}
            >
              {tt('Usuń konto na zawsze')}</button>
            <button className="btn ghost" onClick={() => setConfirm(null)}>
              {tt('Anuluj')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
