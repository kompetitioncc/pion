// Strava: send strength sessions as "WeightTraining" activities and bring cardio back into the log.
// The Pion API does the OAuth and keeps nothing; this device holds a sealed blob it cannot read.
import { Capacitor } from '@capacitor/core';
import { EXERCISES } from '../engine/exercises';
import { setsOf } from '../engine/vbt';
import type { Session } from '../store/db';
import { mergeCardio, type Cardio } from '../store/training';
import { tt, ttf, DS } from '../i18n';

const API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const SCHEME = 'app.pion.technika';
const K = { token: 'pion.strava', synced: 'pion.strava.synced', sent: 'pion.strava.sent' };

const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const put = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event('pion:strava'));
};

export const stravaAvailable = () => !!API;
export const stravaConnected = () => !!get(K.token);
export const lastSync = () => Number(get(K.synced) ?? 0) || null;

export function sentId(sessionId: string): string | null {
  try {
    return (JSON.parse(get(K.sent) ?? '{}') as Record<string, string>)[sessionId] ?? null;
  } catch {
    return null;
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const token = get(K.token);
  if (!token) throw new Error(tt('Najpierw połącz konto Strava.'));
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) {
    put(K.token, null);
    throw new Error(tt('Strava wylogowała Pion. Połącz konto ponownie.'));
  }
  if (!res.ok) throw new Error((await res.text()) || tt('Strava nie odpowiada.'));
  const j = (await res.json()) as T & { token?: string };
  if (j.token) put(K.token, j.token);
  return j;
}

/** Opens Strava's consent page; the API brings the user back with the sealed token in the URL fragment. */
export async function connectStrava() {
  if (!API) throw new Error(tt('Strava działa po podłączeniu serwera Pion (VITE_API_URL).'));
  if (Capacitor.isNativePlatform()) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: `${API}/api/strava/connect?mobile=1&returnUrl=${encodeURIComponent(`${SCHEME}://strava`)}` });
    return;
  }
  const back = location.origin + location.pathname;
  location.href = `${API}/api/strava/connect?returnUrl=${encodeURIComponent(back)}`;
}

/** Picks up "#strava=…" (or an error) after the OAuth round trip. Returns a message for the user, if any. */
export function takeStravaReturn(hash: string): string | null {
  const h = new URLSearchParams(hash.replace(/^#/, ''));
  const tok = h.get('strava');
  const err = h.get('strava-error');
  if (tok) {
    put(K.token, tok);
    return tt('Połączono ze Stravą');
  }
  if (err) return err === 'scope' ? tt('Zaznacz w Stravie zgodę na odczyt i dodawanie aktywności.') : tt('Nie połączono ze Stravą.');
  return null;
}

/** Native: listen for app.pion.technika://strava#strava=… */
export async function listenNativeReturn(onMessage: (m: string) => void) {
  if (!Capacitor.isNativePlatform()) return;
  const [{ App }, { Browser }] = await Promise.all([import('@capacitor/app'), import('@capacitor/browser')]);
  await App.addListener('appUrlOpen', ({ url }) => {
    if (!url.startsWith(`${SCHEME}://strava`)) return;
    const m = takeStravaReturn(url.slice(url.indexOf('#')));
    Browser.close().catch(() => {});
    if (m) onMessage(m);
  });
}

export async function disconnectStrava() {
  try {
    await call('POST', '/api/strava/disconnect');
  } finally {
    put(K.token, null);
    put(K.synced, null);
  }
}

/** Cardio since the last sync (first time: 60 days back) into the training log. */
export async function syncCardio(): Promise<number> {
  const since = lastSync();
  const after = Math.floor((since ? since - 864e5 : Date.now() - 60 * 864e5) / 1000);
  const r = await call<{ activities: Omit<Cardio, 'source'>[] }>('GET', `/api/strava/activities?after=${after}`);
  mergeCardio(r.activities.map((a) => ({ ...a, source: 'strava' as const })));
  put(K.synced, String(Date.now()));
  return r.activities.length;
}

const localIso = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

/** Title and description of a session as it appears on Strava. */
export function describe(s: Session): { name: string; description: string; elapsedS: number; startLocal: string } {
  const a = s.analysis;
  const ex = EXERCISES[a.exercise];
  const sets = setsOf(a.reps);
  const load = ex.usesLoad && a.profile.loadKg ? ` @ ${String(a.profile.loadKg).replace('.', DS)} kg` : '';
  const scheme = sets.length > 1 ? sets.map((x) => x.length).join(' + ') : String(a.reps.length);
  const mcv = a.reps.map((r) => r.mcv).filter((v): v is number => v !== null);
  const lines = [
    `${ex.name}: ${ttf('{0} powt.', scheme)}${load}`,
    a.score !== null ? ttf('Technika: {0}/100', a.score) : '',
    mcv.length ? ttf('Śr. prędkość: {0} m/s', (mcv.reduce((x, y) => x + y, 0) / mcv.length).toFixed(2).replace('.', DS)) : '',
    a.velocityLoss !== null ? ttf('Spadek prędkości: {0}%', Math.round(a.velocityLoss * 100)) : '',
    ...a.findings.filter((f) => f.worst !== 'good').slice(0, 2).map((f) => ttf('Do poprawy: {0}', f.name.toLowerCase())),
    tt('Analiza: Pion'),
  ].filter(Boolean);
  const work = a.reps.length ? a.reps[a.reps.length - 1].tEnd - a.reps[0].tStart : a.duration;
  // Strava needs some duration; a set plus the rest around it is a fair minimum
  const elapsedS = Math.max(60, Math.round(work + 90 * sets.length));
  return { name: `${ex.name}: ${scheme}${load}`, description: lines.join('\n'), elapsedS, startLocal: localIso(s.createdAt - elapsedS * 1000) };
}

export async function uploadSession(s: Session): Promise<string> {
  const r = await call<{ id: string }>('POST', '/api/strava/upload', describe(s));
  try {
    const m = JSON.parse(get(K.sent) ?? '{}') as Record<string, string>;
    m[s.id] = r.id;
    put(K.sent, JSON.stringify(m));
  } catch {
    /* ignore */
  }
  return r.id;
}
