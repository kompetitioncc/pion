// The account on this device: sign-in (e-mail code, Apple, Google, Facebook), the session token, sign-out
// and deletion. Signed in, the history is kept on the account and synced between devices (./sync.ts).
import { Capacitor } from '@capacitor/core';
import { API, inviteHeader, withInvite } from '../api';
import { BETA } from '../billing/billing';
import { lang, tt } from '../i18n';

const SCHEME = 'app.pion.technika';
const K = 'pion.account';

export interface User {
  id: string;
  email: string | null;
  name: string | null;
  createdAt: number;
  providers: string[];
}
export interface Providers {
  email: boolean;
  apple: boolean;
  google: boolean;
  facebook: boolean;
}

interface Stored {
  token: string;
  user: User;
}

function read(): Stored | null {
  try {
    return JSON.parse(localStorage.getItem(K) ?? 'null') as Stored | null;
  } catch {
    return null;
  }
}
function write(v: Stored | null) {
  try {
    if (v) localStorage.setItem(K, JSON.stringify(v));
    else localStorage.removeItem(K);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event('pion:account'));
}

/** Accounts need the Pion server: the beta (same origin) or a build with VITE_API_URL. */
export const accountsAvailable = () => BETA || !!API;
export const currentUser = (): User | null => read()?.user ?? null;
export const sessionToken = (): string | null => read()?.token ?? null;

const device = () => `${Capacitor.getPlatform()} ${navigator.userAgent.slice(0, 120)}`;

/** Calls the Pion server as the signed-in user. A 401 signs this device out. */
export async function authed<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = sessionToken();
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { credentials: API ? 'omit' : 'same-origin', ...init, headers: { ...inviteHeader(), ...(init.headers as object), ...(token ? { 'x-pion-session': token } : {}) } });
  } catch {
    throw new Error(tt('Brak połączenia z serwerem. Spróbuj ponownie.'));
  }
  if (res.status === 401 && token) {
    write(null);
    throw new Error(tt('Sesja wygasła. Zaloguj się ponownie.'));
  }
  if (!res.ok) {
    const m = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(m && !m.startsWith('<') ? tt(m) : tt('Serwer nie odpowiedział poprawnie. Spróbuj później.'));
  }
  return (res.headers.get('content-type') ?? '').includes('json') ? ((await res.json()) as T) : ((await res.text()) as T);
}
const post = <T>(path: string, body: unknown) => authed<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

let providersP: Promise<Providers> | null = null;
export function providers(): Promise<Providers> {
  if (!accountsAvailable()) return Promise.resolve({ email: false, apple: false, google: false, facebook: false });
  providersP ??= authed<Providers>('/api/auth/providers').catch(() => {
    providersP = null;
    return { email: false, apple: false, google: false, facebook: false };
  });
  return providersP;
}

export const sendCode = (email: string) => post<{ ok: true }>('/api/auth/email/start', { email, lang });

export async function verifyCode(email: string, code: string): Promise<User> {
  const r = await post<Stored>('/api/auth/email/verify', { email, code, device: device() });
  write(r);
  return r.user;
}

/** Opens the provider's sign-in page; the server brings the user back with a one-time code. */
export async function signInWith(p: 'apple' | 'google' | 'facebook') {
  if (Capacitor.isNativePlatform()) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: withInvite(`${API}/api/auth/${p}/start?returnUrl=${encodeURIComponent(`${SCHEME}://auth`)}`) });
    return;
  }
  const back = location.origin + location.pathname;
  location.href = `${API}/api/auth/${p}/start?returnUrl=${encodeURIComponent(back)}`;
}

/** Finishes a provider sign-in from "#auth=<code>" (or "#auth-error=…"). Returns a message, or null if not ours. */
export async function takeAuthReturn(hash: string): Promise<string | null> {
  const h = new URLSearchParams(hash.replace(/^#/, ''));
  const code = h.get('auth');
  if (h.get('auth-error')) return h.get('auth-error') === 'denied' ? tt('Logowanie anulowane.') : tt('Nie udało się zalogować. Spróbuj jeszcze raz.');
  if (!code) return null;
  try {
    const r = await post<Stored>('/api/auth/exchange', { code, device: device() });
    write(r);
    return tt('Zalogowano');
  } catch (e) {
    return (e as Error).message;
  }
}

/** Native: app.pion.technika://auth#auth=… */
export async function listenNativeAuth(onMessage: (m: string) => void) {
  if (!Capacitor.isNativePlatform()) return;
  const [{ App }, { Browser }] = await Promise.all([import('@capacitor/app'), import('@capacitor/browser')]);
  await App.addListener('appUrlOpen', async ({ url }) => {
    if (!url.startsWith(`${SCHEME}://auth`)) return;
    Browser.close().catch(() => {});
    const m = await takeAuthReturn(url.slice(url.indexOf('#')));
    if (m) onMessage(m);
  });
}

export async function refreshUser() {
  const s = read();
  if (!s) return;
  const user = await authed<User>('/api/me');
  write({ ...s, user });
}

export async function signOut() {
  await post('/api/auth/logout', {}).catch(() => {});
  write(null);
}

/** Deletes the account and everything stored for it on the server. Data on this device stays. */
export async function deleteAccount() {
  await authed('/api/me', { method: 'DELETE' });
  write(null);
}
