// Talking to the coach: gathers the data summary, sends the conversation, reads the streamed answer.
// The last conversation is kept on this device only (localStorage), so it survives leaving the screen.
import { API, inviteHeader } from '../api';
import { sessionToken } from '../auth/account';
import { lang, tt } from '../i18n';
import { getSession, listSessions } from '../store/db';
import { getProfile } from '../store/prefs';
import { getPlan } from '../store/training';
import { finished } from '../store/workout';
import { buildContext } from './context';

export interface Msg {
  role: 'user' | 'assistant';
  content: string;
}

const KEY = 'pion.coach';
export const MAX_QUESTION = 2000;

export function savedChat(): { msgs: Msg[]; focus?: string } {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '') as { msgs: Msg[]; focus?: string };
  } catch {
    return { msgs: [] };
  }
}
export const saveChat = (msgs: Msg[], focus?: string) => localStorage.setItem(KEY, JSON.stringify({ msgs: msgs.slice(-40), focus }));
export const clearChat = () => localStorage.removeItem(KEY);

// Consent to send questions and the data summary to Anthropic (App Store 5.1.2(i): explicit permission before
// personal data goes to a third-party AI). Asked once per device; withdrawn in Account.
const OK = 'pion.coachOk';
export const coachConsent = () => localStorage.getItem(OK) === '1';
export const setCoachConsent = (on: boolean) => (on ? localStorage.setItem(OK, '1') : localStorage.removeItem(OK));

const headers = (): Record<string, string> => {
  const t = sessionToken();
  return { ...inviteHeader(), ...(t ? { 'x-pion-session': t } : {}) };
};

export interface Status {
  available: boolean;
  signedIn: boolean;
  left: number;
  limit: number;
}

export async function coachStatus(): Promise<Status | null> {
  try {
    const r = await fetch(`${API}/api/coach/status`, { credentials: API ? 'omit' : 'same-origin', headers: headers() });
    return r.ok ? ((await r.json()) as Status) : null;
  } catch {
    return null;
  }
}

export async function gatherContext(focus?: string): Promise<string> {
  const sessions = await listSessions();
  const ids = [...new Set([focus, ...sessions.filter((s) => !s.sample).slice(0, 4).map((s) => s.id)].filter(Boolean) as string[])];
  const details: Parameters<typeof buildContext>[0]['details'] = {};
  for (const id of ids) {
    const s = await getSession(id).catch(() => null);
    if (s) details[id] = { findings: s.analysis.findings, warnings: s.analysis.warnings, unreliable: s.analysis.unreliable };
  }
  return buildContext({ profile: getProfile(), plan: getPlan(), sessions, details, workouts: finished(), focus });
}

export interface Answer {
  left?: number;
  refusal?: boolean;
  truncated?: boolean;
}

/** Sends the conversation (ending with the user's question) and calls onText with each piece of the answer. */
export async function ask(msgs: Msg[], context: string, onText: (t: string) => void, signal?: AbortSignal): Promise<Answer> {
  let res: Response;
  try {
    res = await fetch(`${API}/api/coach`, {
      method: 'POST',
      credentials: API ? 'omit' : 'same-origin',
      headers: { 'content-type': 'application/json', ...headers() },
      body: JSON.stringify({ messages: msgs, context, lang }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') return {};
    throw new Error(tt('Brak połączenia z serwerem. Spróbuj ponownie.'));
  }
  if (!res.ok || !res.body) {
    const m = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(m && !m.startsWith('<') ? tt(m) : tt('Serwer nie odpowiedział poprawnie. Spróbuj później.'));
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const out: Answer = {};
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const ev = JSON.parse(line) as { t?: string; done?: boolean; left?: number; refusal?: boolean; truncated?: boolean; error?: string };
      if (ev.t) onText(ev.t);
      if (ev.error) throw new Error(tt(ev.error));
      if (ev.refusal) out.refusal = true;
      if (ev.done) Object.assign(out, { left: ev.left, truncated: ev.truncated });
    }
    if (done) break;
  }
  return out;
}
