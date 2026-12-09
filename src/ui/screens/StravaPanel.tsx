import { useEffect, useState } from 'react';
import { useApp } from '../../App';
import { connectStrava, disconnectStrava, lastSync, stravaAvailable, stravaConnected, syncCardio } from '../../integrations/strava';

export function useStrava() {
  const [on, setOn] = useState(stravaConnected);
  useEffect(() => {
    const f = () => setOn(stravaConnected());
    window.addEventListener('pion:strava', f);
    return () => window.removeEventListener('pion:strava', f);
  }, []);
  return on;
}

export function StravaPanel() {
  const { toast } = useApp();
  const on = useStrava();
  const [busy, setBusy] = useState(false);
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
  const synced = lastSync();
  return (
    <div className="panel" style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
      <h2>Strava</h2>
      <p>
        Wysyłaj serie z Pion jako trening siłowy i pobieraj z powrotem bieganie, rower i inne cardio do dziennika. Pion widzi tylko Twoje aktywności, a połączenie możesz w każdej chwili cofnąć.
      </p>
      {!stravaAvailable() ? (
        <p className="muted small">W tej wersji podglądowej Strava jest wyłączona: wymaga serwera Pion.</p>
      ) : on ? (
        <>
          <p className="small muted">
            Połączono. {synced ? `Ostatni import: ${new Date(synced).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.` : 'Cardio nie było jeszcze pobierane.'}
          </p>
          <div className="row">
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => run(async () => toast(`Pobrano ${await syncCardio()} aktywności cardio`))}
            >
              Pobierz cardio
            </button>
            <button className="btn ghost danger" disabled={busy} onClick={() => run(async () => (await disconnectStrava(), toast('Rozłączono ze Stravą')))}>
              Rozłącz
            </button>
          </div>
        </>
      ) : (
        <div>
          <button className="btn strava-btn" disabled={busy} onClick={() => run(connectStrava)}>
            Połącz ze Stravą
          </button>
        </div>
      )}
      <p className="fine">Dane ze Stravy są widoczne tylko dla Ciebie, na tym urządzeniu.</p>
    </div>
  );
}
