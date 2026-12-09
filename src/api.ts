// The app's server: VITE_API_URL in the web and native builds; in the closed beta the app is served by the
// worker itself, so the API is on the same origin and the invite cookie goes along.
import { tt } from './i18n';

export const API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

// Closed beta in the iOS and Android apps: the gate's cookie belongs to the server's site, which the app is not,
// so the tester types the invite code once and the app sends it with every request (as its hash, like the cookie).
const INVITE = 'pion.invite';
type Invite = { code: string; hash: string };
export function invite(): Invite | null {
  try {
    return JSON.parse(localStorage.getItem(INVITE) ?? 'null') as Invite | null;
  } catch {
    return null;
  }
}
export async function setInvite(code: string | null) {
  if (!code) return localStorage.removeItem(INVITE);
  const c = code.trim().toUpperCase();
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pion-beta:${c}`));
  const hash = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(INVITE, JSON.stringify({ code: c, hash }));
}
/** Headers every request to the server carries. */
export function inviteHeader(): Record<string, string> {
  const i = invite();
  return i ? { 'x-pion-invite': i.hash } : {};
}
/** A server page opened in the system browser (sign-in, Strava) passes the gate with the code in the address. */
export function withInvite(url: string): string {
  const i = invite();
  return i ? `${url}${url.includes('?') ? '&' : '?'}kod=${encodeURIComponent(i.code)}` : url;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { credentials: API ? 'omit' : 'same-origin', ...init, headers: { ...inviteHeader(), ...(init.headers as object) } });
  } catch {
    throw new Error(tt('Brak połączenia z serwerem. Spróbuj ponownie.'));
  }
  if (!res.ok) {
    const msg = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(msg && !msg.startsWith('<') ? tt(msg) : ttStatus(res.status));
  }
  return (res.headers.get('content-type') ?? '').includes('json') ? ((await res.json()) as T) : (undefined as T);
}

function ttStatus(s: number) {
  if (s === 401) return tt('Zaloguj się, żeby wysłać.');
  if (s === 413) return tt('Nagranie jest za duże do wysłania (limit 24 MB).');
  return tt('Serwer nie odpowiedział poprawnie. Spróbuj później.');
}
