import { useState } from 'react';
import { api, setInvite } from '../../api';
import { Mark } from '../icons';
import { tt } from '../../i18n';

/** Closed beta in the iOS and Android apps: the invite code, checked against the server, once. */
export function Invite({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setErr(null);
    await setInvite(code);
    try {
      await api('/api/auth/providers');
      onDone();
    } catch (x) {
      await setInvite(null);
      const m = (x as Error).message;
      setErr(m.includes('kod') || m.includes('code') ? tt('Ten kod nie działa. Sprawdź, czy jest przepisany dokładnie.') : m);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="wrap invite">
      <div style={{ maxWidth: 420, margin: '12vh auto 0' }}>
        <div style={{ color: 'var(--plate)' }}><Mark size={48} /></div>
        <h1 style={{ marginTop: 16 }}>{tt('Pion: zamknięta beta')}</h1>
        <p className="lede">{tt('Analiza techniki ćwiczeń z nagrania telefonem. Na razie tylko dla zaproszonych osób.')}</p>
        <form onSubmit={go} className="panel" style={{ display: 'grid', gap: 12, marginTop: 20 }}>
          <label htmlFor="inv">{tt('Kod zaproszenia')}</label>
          <input id="inv" value={code} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn primary" disabled={busy || !code.trim()}>{tt('Wejdź')}</button>
          <p className="small muted">
            {tt('Wchodząc, akceptujesz regulamin, w tym poufność zamkniętej bety i zakaz kopiowania aplikacji (punkt 9).')}{' '}
            <a href="#regulamin">{tt('Regulamin')}</a>
          </p>
        </form>
      </div>
    </div>
  );
}
