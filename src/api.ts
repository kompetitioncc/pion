// The app's server: VITE_API_URL in the web and native builds; in the closed beta the app is served by the
// worker itself, so the API is on the same origin and the invite cookie goes along.
import { tt } from './i18n';

export const API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { credentials: API ? 'omit' : 'same-origin', ...init });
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
