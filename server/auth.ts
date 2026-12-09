// Accounts: sign in with a one-time e-mail code, or with Apple, Google or Facebook (each switched on by its
// client credentials). A signed-in device holds a random token sent as `x-pion-session`; only its hash is stored.
//
//   GET    /api/auth/providers                 which sign-in methods are configured
//   POST   /api/auth/email/start  {email, lang} e-mails a 6-digit code (valid 10 min, 5 tries, 1 per minute)
//   POST   /api/auth/email/verify {email, code} → {token, user}
//   GET    /api/auth/<p>/start?returnUrl=…     → provider's consent page (p: apple | google | facebook)
//   GET|POST /api/auth/<p>/callback            ← provider; → returnUrl#auth=<one-time code> (or #auth-error=…)
//   POST   /api/auth/exchange {code}           one-time code → {token, user}
//   GET    /api/me                             (session) → user
//   POST   /api/auth/logout                    (session) ends this device's session
//   DELETE /api/me                             (session) deletes the account and everything stored for it

import { HttpError, jsonBody, newId, sha256hex, str, type D1, type KV } from './http';

export interface AuthEnv {
  DB?: D1;
  FILES?: KV;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  FACEBOOK_APP_ID?: string;
  FACEBOOK_APP_SECRET?: string;
  /** Sign in with Apple: the Services ID, the team, and the key (.p8) made for it. */
  APPLE_CLIENT_ID?: string;
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  APPLE_PRIVATE_KEY?: string;
  /** App Review: this address signs in with REVIEW_CODE, no e-mail is sent (both secrets; leave unset otherwise). */
  REVIEW_EMAIL?: string;
  REVIEW_CODE?: string;
}

export interface User {
  id: string;
  email: string | null;
  name: string | null;
  createdAt: number;
  providers: string[];
}

type Provider = 'apple' | 'google' | 'facebook';
const HEADER = 'x-pion-session';
const OTP_TTL = 10 * 60e3;

function db(env: AuthEnv): D1 {
  if (!env.DB) throw new HttpError(503, 'Konta nie są skonfigurowane.');
  return env.DB;
}

const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const normEmail = (e: unknown) => str(e, 200).trim().toLowerCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function configured(env: AuthEnv) {
  return {
    email: !!(env.RESEND_API_KEY && env.MAIL_FROM),
    apple: !!(env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY),
    google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    facebook: !!(env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET),
  };
}

/** The signed-in user behind a request, or null. */
export async function userOf(req: Request, env: AuthEnv): Promise<string | null> {
  const t = req.headers.get(HEADER);
  if (!t || !env.DB || t.length < 20 || t.length > 100) return null;
  const h = await sha256hex(t);
  const row = await env.DB.prepare('SELECT user_id, last_seen FROM auth_sessions WHERE token_hash = ?').bind(h).first<{ user_id: string; last_seen: number }>();
  if (!row) return null;
  if (Date.now() - row.last_seen > 864e5) await env.DB.prepare('UPDATE auth_sessions SET last_seen = ? WHERE token_hash = ?').bind(Date.now(), h).run();
  return row.user_id;
}

async function userView(d: D1, id: string): Promise<User> {
  const u = await d.prepare('SELECT id, email, name, created_at FROM users WHERE id = ?').bind(id).first<{ id: string; email: string | null; name: string | null; created_at: number }>();
  if (!u) throw new HttpError(401, 'Zaloguj się ponownie.');
  const ids = (await d.prepare('SELECT provider FROM identities WHERE user_id = ?').bind(id).all<{ provider: string }>()).results;
  return { id: u.id, email: u.email, name: u.name, createdAt: u.created_at, providers: ids.map((i) => i.provider) };
}

async function newSession(d: D1, uid: string, device: string): Promise<{ token: string; user: User }> {
  const token = rand();
  await d.prepare('INSERT INTO auth_sessions (token_hash, user_id, created_at, last_seen, device) VALUES (?,?,?,?,?)').bind(await sha256hex(token), uid, Date.now(), Date.now(), device.slice(0, 200)).run();
  return { token, user: await userView(d, uid) };
}

/**
 * The user for an identity: the one already linked; else, when the provider vouches for the e-mail,
 * the account with that e-mail; else a new account.
 */
export async function userFor(d: D1, provider: string, subject: string, email: string | null, verified: boolean, name: string | null, tester: string | null): Promise<string> {
  const id = await d.prepare('SELECT user_id FROM identities WHERE provider = ? AND subject = ?').bind(provider, subject).first<{ user_id: string }>();
  if (id) return id.user_id;
  let uid: string | null = null;
  if (email && verified) uid = (await d.prepare('SELECT id FROM users WHERE email = ?').bind(email).first<{ id: string }>())?.id ?? null;
  if (!uid) {
    uid = newId();
    const mail = email && verified ? email : null;
    await d.prepare('INSERT INTO users (id, email, name, created_at, tester) VALUES (?,?,?,?,?)').bind(uid, mail, name, Date.now(), tester).run();
  } else if (name) await d.prepare('UPDATE users SET name = COALESCE(name, ?) WHERE id = ?').bind(name, uid).run();
  await d.prepare('INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?,?,?,?)').bind(provider, subject, uid, Date.now()).run();
  return uid;
}

async function flowPut(d: D1, k: string, v: unknown, ttl: number) {
  await d.prepare('DELETE FROM auth_flow WHERE expires_at < ?').bind(Date.now()).run();
  await d.prepare('INSERT INTO auth_flow (k, v, expires_at) VALUES (?,?,?)').bind(k, JSON.stringify(v), Date.now() + ttl).run();
}
/** Reads and deletes a one-time value. */
async function flowTake<T>(d: D1, k: string): Promise<T | null> {
  const row = await d.prepare('SELECT v, expires_at FROM auth_flow WHERE k = ?').bind(k).first<{ v: string; expires_at: number }>();
  if (!row) return null;
  await d.prepare('DELETE FROM auth_flow WHERE k = ?').bind(k).run();
  return row.expires_at < Date.now() ? null : (JSON.parse(row.v) as T);
}

// ---------- e-mail codes ----------

const MAIL = {
  pl: { subject: (c: string) => `${c} to Twój kod do Pion`, text: (c: string) => `Twój kod logowania do Pion: ${c}\n\nKod jest ważny 10 minut. Jeśli to nie Ty, zignoruj tę wiadomość.` },
  en: { subject: (c: string) => `${c} is your Pion code`, text: (c: string) => `Your Pion sign-in code: ${c}\n\nThe code is valid for 10 minutes. If this wasn't you, ignore this message.` },
};

async function emailStart(req: Request, env: AuthEnv) {
  const d = db(env);
  if (!configured(env).email) throw new HttpError(503, 'Logowanie e-mailem nie jest jeszcze włączone.');
  const b = await jsonBody<{ email?: string; lang?: string }>(req, 2048);
  const email = normEmail(b.email);
  if (!EMAIL.test(email)) throw new HttpError(400, 'Podaj poprawny adres e-mail.');
  if (env.REVIEW_EMAIL && env.REVIEW_CODE && /^\d{6}$/.test(env.REVIEW_CODE) && email === normEmail(env.REVIEW_EMAIL)) {
    const salt = rand(12);
    await d
      .prepare('INSERT INTO otp (email, code_hash, expires_at, attempts, sent_at) VALUES (?,?,?,0,?) ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = excluded.sent_at')
      .bind(email, `${salt}:${await sha256hex(`${salt}:${env.REVIEW_CODE}`)}`, Date.now() + OTP_TTL, Date.now())
      .run();
    return { ok: true };
  }
  const prev = await d.prepare('SELECT sent_at FROM otp WHERE email = ?').bind(email).first<{ sent_at: number }>();
  if (prev && Date.now() - prev.sent_at < 60e3) throw new HttpError(429, 'Kod został już wysłany. Nowy możesz wysłać za minutę.');
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
  const salt = rand(12);
  await d
    .prepare('INSERT INTO otp (email, code_hash, expires_at, attempts, sent_at) VALUES (?,?,?,0,?) ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = excluded.sent_at')
    .bind(email, `${salt}:${await sha256hex(`${salt}:${code}`)}`, Date.now() + OTP_TTL, Date.now())
    .run();
  const m = b.lang === 'en' ? MAIL.en : MAIL.pl;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: email, subject: m.subject(code), text: m.text(code) }),
  });
  if (!res.ok) throw new HttpError(502, 'Nie udało się wysłać e-maila. Spróbuj za chwilę.');
  return { ok: true };
}

async function emailVerify(req: Request, env: AuthEnv, tester: string | null) {
  const d = db(env);
  const b = await jsonBody<{ email?: string; code?: string; device?: string }>(req, 2048);
  const email = normEmail(b.email);
  const code = str(b.code, 10).replace(/\D/g, '');
  const row = await d.prepare('SELECT code_hash, expires_at, attempts FROM otp WHERE email = ?').bind(email).first<{ code_hash: string; expires_at: number; attempts: number }>();
  if (!row || row.expires_at < Date.now()) throw new HttpError(400, 'Kod wygasł. Wyślij nowy.');
  if (row.attempts >= 5) throw new HttpError(429, 'Za dużo prób. Wyślij nowy kod.');
  const [salt, h] = row.code_hash.split(':');
  if ((await sha256hex(`${salt}:${code}`)) !== h) {
    await d.prepare('UPDATE otp SET attempts = attempts + 1 WHERE email = ?').bind(email).run();
    throw new HttpError(400, 'Nieprawidłowy kod.');
  }
  await d.prepare('DELETE FROM otp WHERE email = ?').bind(email).run();
  const uid = await userFor(d, 'email', email, email, true, null, tester);
  return newSession(d, uid, str(b.device, 200));
}

// ---------- Apple, Google, Facebook ----------

function jwtPayload<T>(jwt: string): T {
  const part = jwt.split('.')[1] ?? '';
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))) as T;
}

/** Apple's client secret: a short-lived ES256 JWT signed with the team's key. */
export async function appleSecret(env: AuthEnv, now = Date.now()): Promise<string> {
  const pem = env.APPLE_PRIVATE_KEY!.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = (o: unknown) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const iat = Math.floor(now / 1000);
  const body = `${enc({ alg: 'ES256', kid: env.APPLE_KEY_ID })}.${enc({ iss: env.APPLE_TEAM_ID, iat, exp: iat + 300, aud: 'https://appleid.apple.com', sub: env.APPLE_CLIENT_ID })}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body));
  return `${body}.${b64u(sig)}`;
}

function authorizeUrl(p: Provider, env: AuthEnv, redirect: string, state: string, nonce: string): string {
  if (p === 'google')
    return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: redirect, response_type: 'code', scope: 'openid email profile', state, nonce, prompt: 'select_account' })}`;
  if (p === 'apple')
    return `https://appleid.apple.com/auth/authorize?${new URLSearchParams({ client_id: env.APPLE_CLIENT_ID!, redirect_uri: redirect, response_type: 'code', response_mode: 'form_post', scope: 'name email', state, nonce })}`;
  return `https://www.facebook.com/v19.0/dialog/oauth?${new URLSearchParams({ client_id: env.FACEBOOK_APP_ID!, redirect_uri: redirect, response_type: 'code', scope: 'email', state })}`;
}

interface Ident {
  subject: string;
  email: string | null;
  verified: boolean;
  name: string | null;
}

async function identify(p: Provider, env: AuthEnv, code: string, redirect: string, nonce: string, appleUser?: string | null): Promise<Ident> {
  const form = (o: Record<string, string>) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
  if (p === 'facebook') {
    const t = (await (await fetch(`https://graph.facebook.com/v19.0/oauth/access_token?${new URLSearchParams({ client_id: env.FACEBOOK_APP_ID!, client_secret: env.FACEBOOK_APP_SECRET!, redirect_uri: redirect, code })}`)).json()) as { access_token?: string };
    if (!t.access_token) throw new HttpError(401, 'facebook');
    const me = (await (await fetch(`https://graph.facebook.com/me?fields=id,name,email&access_token=${encodeURIComponent(t.access_token)}`)).json()) as { id?: string; name?: string; email?: string };
    if (!me.id) throw new HttpError(401, 'facebook');
    // Facebook does not say whether the address was confirmed: it is kept, but never used to join accounts
    return { subject: me.id, email: me.email?.toLowerCase() ?? null, verified: false, name: me.name ?? null };
  }
  const res =
    p === 'google'
      ? await fetch('https://oauth2.googleapis.com/token', form({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, code, grant_type: 'authorization_code', redirect_uri: redirect }))
      : await fetch('https://appleid.apple.com/auth/token', form({ client_id: env.APPLE_CLIENT_ID!, client_secret: await appleSecret(env), code, grant_type: 'authorization_code', redirect_uri: redirect }));
  const j = (await res.json()) as { id_token?: string };
  if (!res.ok || !j.id_token) throw new HttpError(401, p);
  // the ID token came straight from the provider over TLS in exchange for our secret, so its claims are trusted
  const c = jwtPayload<{ sub: string; email?: string; email_verified?: boolean | string; name?: string; nonce?: string; aud?: string }>(j.id_token);
  if (c.nonce !== nonce) throw new HttpError(401, 'nonce');
  let name = c.name ?? null;
  if (p === 'apple' && appleUser) {
    try {
      const u = JSON.parse(appleUser) as { name?: { firstName?: string; lastName?: string } };
      name = [u.name?.firstName, u.name?.lastName].filter(Boolean).join(' ') || null;
    } catch {
      /* Apple sends the name only the first time */
    }
  }
  return { subject: c.sub, email: c.email?.toLowerCase() ?? null, verified: c.email_verified === true || c.email_verified === 'true', name };
}

async function deleteAccount(env: AuthEnv, uid: string) {
  const d = db(env);
  if (env.FILES) {
    const a = (await d.prepare('SELECT id FROM analyses WHERE user_id = ?').bind(uid).all<{ id: string }>()).results;
    const c = (await d.prepare('SELECT id FROM contributions WHERE user_id = ?').bind(uid).all<{ id: string }>()).results;
    for (const r of a) await env.FILES.delete(`u/${uid}/s/${r.id}`);
    for (const r of c) {
      await env.FILES.delete(`contrib/${r.id}/landmarks.json`);
      await env.FILES.delete(`contrib/${r.id}/video`);
    }
  }
  await d.batch(
    ['analyses', 'workouts', 'user_data', 'auth_sessions', 'identities', 'contributions'].map((t) => d.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(uid)).concat([
      d.prepare('UPDATE feedback SET user_id = NULL, email = NULL WHERE user_id = ?').bind(uid),
      d.prepare('DELETE FROM coach_usage WHERE who = ?').bind(`u:${uid}`),
      d.prepare('DELETE FROM users WHERE id = ?').bind(uid),
    ]),
  );
}

/**
 * `back` checks a return URL (our own web origins or the app's URL scheme). Returns undefined for paths
 * this module does not handle.
 */
export async function authRoute(req: Request, env: AuthEnv, url: URL, uid: string | null, tester: string | null, back: (u: unknown) => string): Promise<unknown> {
  const p = url.pathname;
  if (req.method === 'GET' && p === '/api/auth/providers') return configured(env);
  if (req.method === 'POST' && p === '/api/auth/email/start') return emailStart(req, env);
  if (req.method === 'POST' && p === '/api/auth/email/verify') return emailVerify(req, env, tester);
  if (req.method === 'POST' && p === '/api/auth/exchange') {
    const d = db(env);
    const b = await jsonBody<{ code?: string; device?: string }>(req, 2048);
    const f = await flowTake<{ uid: string }>(d, `code:${str(b.code, 100)}`);
    if (!f) throw new HttpError(400, 'Logowanie wygasło. Spróbuj jeszcze raz.');
    return newSession(d, f.uid, str(b.device, 200));
  }
  if (p === '/api/me' && req.method === 'GET') {
    if (!uid) throw new HttpError(401, 'Zaloguj się.');
    return userView(db(env), uid);
  }
  if (p === '/api/me' && req.method === 'DELETE') {
    if (!uid) throw new HttpError(401, 'Zaloguj się.');
    await deleteAccount(env, uid);
    return { ok: true };
  }
  if (req.method === 'POST' && p === '/api/auth/logout') {
    const t = req.headers.get(HEADER);
    if (t && env.DB) await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(await sha256hex(t)).run();
    return { ok: true };
  }

  const m = p.match(/^\/api\/auth\/(apple|google|facebook)\/(start|callback)$/);
  if (!m) return undefined;
  const prov = m[1] as Provider;
  if (!configured(env)[prov]) throw new HttpError(503, 'Ten sposób logowania nie jest jeszcze włączony.');
  const d = db(env);
  const redirect = `${url.origin}/api/auth/${prov}/callback`;
  if (m[2] === 'start' && req.method === 'GET') {
    const ret = back(url.searchParams.get('returnUrl'));
    const state = rand(24);
    const nonce = rand(16);
    await flowPut(d, `state:${state}`, { ret, nonce, tester }, 10 * 60e3);
    return Response.redirect(authorizeUrl(prov, env, redirect, state, nonce), 302);
  }
  // callback: GET for Google and Facebook, a form POST for Apple
  const q = req.method === 'POST' ? new URLSearchParams([...(await req.formData()).entries()].map(([k, v]) => [k, String(v)])) : url.searchParams;
  const st = await flowTake<{ ret: string; nonce: string; tester: string | null }>(d, `state:${q.get('state') ?? ''}`);
  if (!st) throw new HttpError(400, 'Logowanie wygasło. Spróbuj jeszcze raz.');
  const code = q.get('code');
  if (!code || q.get('error')) return Response.redirect(`${st.ret}#auth-error=denied`, 303);
  try {
    const id = await identify(prov, env, code, redirect, st.nonce, q.get('user'));
    const uidNew = await userFor(d, prov, id.subject, id.email, id.verified, id.name, st.tester);
    const one = rand(24);
    await flowPut(d, `code:${one}`, { uid: uidNew }, 2 * 60e3);
    return Response.redirect(`${st.ret}#auth=${one}`, 303);
  } catch (e) {
    console.error(e);
    return Response.redirect(`${st.ret}#auth-error=failed`, 303);
  }
}
