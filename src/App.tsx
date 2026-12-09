import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createBilling, FREE, type Plan } from './billing/billing';
import { EXERCISES } from './engine/exercises';
import type { ExerciseId, Profile } from './engine/types';
import { ensureSample } from './demo';
import { listenNativeReturn, takeStravaReturn } from './integrations/strava';
import { FREE_PER_WEEK, usesThisWeek } from './store/prefs';
import { Icon, Mark } from './ui/icons';
import { Account, Paywall } from './ui/screens/Account';
import { History } from './ui/screens/History';
import { Home } from './ui/screens/Home';
import { Legal } from './ui/screens/Legal';
import { Live } from './ui/screens/Live';
import { Plan as PlanScreen } from './ui/screens/Plan';
import { Posture } from './ui/screens/Posture';
import { Process } from './ui/screens/Process';
import { Report } from './ui/screens/Report';
import { Setup } from './ui/screens/Setup';
import { Trim } from './ui/screens/Trim';
import { Workout } from './ui/screens/Workout';
import { Coach } from './ui/screens/Coach';
import { Invite } from './ui/screens/Invite';
import { invite } from './api';
import { BETA } from './beta/contrib';
import { FEATURES } from './edition';
import { Capacitor } from '@capacitor/core';
import { tt, ttf } from './i18n';
import { listenNativeAuth, takeAuthReturn } from './auth/account';
import { startSync } from './auth/sync';

export type Route =
  | { name: 'home' }
  | { name: 'setup'; ex: ExerciseId }
  | { name: 'trim' }
  | { name: 'process' }
  | { name: 'live'; ex: ExerciseId; profile: Profile }
  | { name: 'report'; id: string }
  | { name: 'workout'; from?: { week: number; day: number }; ex?: ExerciseId }
  | { name: 'coach'; about?: string }
  | { name: 'history' }
  | { name: 'plan' }
  | { name: 'posture' }
  | { name: 'account' }
  | { name: 'terms' }
  | { name: 'privacy' };

export interface Pending {
  url: string;
  file: Blob;
  ex: ExerciseId;
  profile: Profile;
  name: string;
  /** Part of the clip to analyse, in seconds; the whole clip when absent. */
  range?: { from: number; to: number };
}

interface AppCtx {
  route: Route;
  go: (r: Route) => void;
  plan: Plan;
  setPlan: (p: Plan) => void;
  billing: ReturnType<typeof createBilling>;
  paywall: (reason?: string) => void;
  toast: (m: string) => void;
  pending: Pending | null;
  setPending: (p: Pending | null) => void;
  /** Video kept in memory for the report right after analysis (never stored). */
  videoFor: Record<string, string>;
  /** Returns a reason when the free plan blocks this analysis. */
  blocked: (ex: ExerciseId) => string | null;
}

const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

// top-level tabs are reflected in the URL hash as plain names
const TAB_HASH: Record<string, Route['name']> = { start: 'home', trening: 'workout', trener: 'coach', plan: 'plan', postawa: 'posture', historia: 'history', konto: 'account', regulamin: 'terms', prywatnosc: 'privacy' };
const HASH_OF: Partial<Record<Route['name'], string>> = { home: 'start', workout: 'trening', coach: 'trener', plan: 'plan', posture: 'postawa', history: 'historia', account: 'konto', terms: 'regulamin', privacy: 'prywatnosc' };

function initialRoute(): Route {
  const h = location.hash.replace('#', '');
  const n = TAB_HASH[h];
  return n ? ({ name: n } as Route) : { name: 'home' };
}

export function App() {
  const billing = useMemo(createBilling, []);
  const [route, setRoute] = useState<Route>(initialRoute);
  // closed beta in the iOS and Android apps: the invite code first (the web app gets it from the gate)
  const [needInvite, setNeedInvite] = useState(() => BETA && Capacitor.isNativePlatform() && !invite());
  const [plan, setPlan] = useState<Plan>(FREE);
  const [why, setWhy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [videoFor] = useState<Record<string, string>>({});

  useEffect(() => {
    billing.status().then(setPlan).catch(() => setPlan(FREE));
    ensureSample().catch(() => {});
  }, [billing]);

  // back from Strava's consent page: "#strava=<sealed>" (web) or the app's URL scheme (native)
  useEffect(() => {
    const m = takeStravaReturn(location.hash);
    if (m) {
      history.replaceState(null, '', location.pathname + '#konto');
      setRoute({ name: 'account' });
      toast(m);
    }
    listenNativeReturn((msg) => {
      setRoute({ name: 'account' });
      toast(msg);
    }).catch(() => {});
    // back from Apple, Google or Facebook: "#auth=<one-time code>"
    if (/[#&]auth(-error)?=/.test(location.hash))
      takeAuthReturn(location.hash).then((msg) => {
        history.replaceState(null, '', location.pathname + '#historia');
        setRoute({ name: 'history' });
        if (msg) toast(msg);
      });
    listenNativeAuth((msg) => {
      setRoute({ name: 'history' });
      toast(msg);
    }).catch(() => {});
    startSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const on = () => {
      const n = TAB_HASH[location.hash.replace('#', '')];
      if (n) {
        setRoute({ name: n } as Route);
        setWhy(null); // a link from the paywall (terms, privacy) closes it
        window.scrollTo(0, 0);
      }
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const go = useCallback((r: Route) => {
    setRoute(r);
    const h = HASH_OF[r.name];
    if (h && location.hash !== '#' + h) history.replaceState(null, '', '#' + h);
    window.scrollTo(0, 0);
  }, []);

  const toast = useCallback((m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg((x) => (x === m ? null : x)), 3200);
  }, []);

  const blocked = useCallback(
    (ex: ExerciseId) => {
      if (plan.active) return null;
      if (!EXERCISES[ex].free) return ttf('{0} jest w planie Pro.', EXERCISES[ex].name);
      if (usesThisWeek() >= FREE_PER_WEEK) return ttf('Plan darmowy obejmuje {0} analizy w tygodniu.', FREE_PER_WEEK);
      return null;
    },
    [plan.active],
  );

  const ctx: AppCtx = {
    route, go, plan, setPlan, billing, toast, pending, setPending, videoFor, blocked,
    paywall: (reason) => setWhy(reason ?? ''),
  };

  if (needInvite && route.name !== 'terms' && route.name !== 'privacy')
    return <Invite onDone={() => setNeedInvite(false)} />;

  const tab =
    route.name === 'terms' || route.name === 'privacy'
      ? 'account'
      : route.name === 'history' || route.name === 'account' || route.name === 'plan'
        ? route.name
        : 'home';
  const tabs = ([
    ['home', tt('Trening'), Icon.train],
    ['plan', tt('Plan'), Icon.plan],
    ['history', tt('Historia'), Icon.history],
    ['account', tt('Konto'), Icon.account],
  ] as [Route['name'], string, () => JSX.Element][]).filter(([n]) => n !== 'plan' || FEATURES.plan);
  // screens this build does not carry fall back to the start screen (old links, saved hashes)
  const off = (route.name === 'plan' && !FEATURES.plan) || (route.name === 'coach' && !FEATURES.coach) || (route.name === 'workout' && !FEATURES.workout);
  const shown: Route['name'] = off ? 'home' : route.name;

  return (
    <Ctx.Provider value={ctx}>
      <div className="shell">
        <nav className="tabs" aria-label={tt('Główne')}>
          <div className="brand" aria-hidden="true">
            <Mark size={36} />
          </div>
          {tabs.map(([n, label, I]) => (
            <button key={n} className="tab" aria-current={tab === n ? 'page' : undefined} onClick={() => go({ name: n } as Route)}>
              <I />
              {label}
            </button>
          ))}
        </nav>
        <main className="main">
          {shown === 'home' && <Home />}
          {route.name === 'setup' && <Setup ex={route.ex} />}
          {route.name === 'trim' && <Trim />}
          {route.name === 'process' && <Process />}
          {route.name === 'live' && <Live ex={route.ex} profile={route.profile} />}
          {route.name === 'report' && <Report id={route.id} />}
          {shown === 'workout' && route.name === 'workout' && <Workout from={route.from} ex={route.ex} />}
          {shown === 'plan' && <PlanScreen />}
          {route.name === 'posture' && <Posture />}
          {shown === 'coach' && route.name === 'coach' && <Coach about={route.about} />}
          {route.name === 'history' && <History />}
          {route.name === 'account' && <Account />}
          {route.name === 'terms' && <Legal doc="terms" />}
          {route.name === 'privacy' && <Legal doc="privacy" />}
        </main>
      </div>
      {why !== null && <Paywall reason={why} onClose={() => setWhy(null)} />}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </Ctx.Provider>
  );
}
