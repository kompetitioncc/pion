// Pion API: a Cloudflare Worker. Subscriptions: Stripe is the source of truth, the app holds a signed licence
// token that only names the Stripe customer. Accounts and synced history: server/auth.ts and server/sync.ts
// (D1 + KV). Beta bug reports and sent analyses: server/data.ts.
//
// Routes
//   GET  /api/price                   formatted monthly price
//   POST /api/checkout {returnUrl}    Stripe Checkout session (7-day trial) → {url}
//   GET  /api/claim?session_id=…      after checkout: licence token
//   GET  /api/claim?restore=…         from the e-mailed restore link: licence token
//   GET  /api/entitlement             (Bearer licence) → {active, trial, renews, willRenew}
//   POST /api/portal {returnUrl}      (Bearer licence) Stripe customer portal → {url}
//   POST /api/restore {email, returnUrl}  e-mails a restore link if that address has a subscription
//
// Strava (optional, needs STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET). The worker keeps no tokens:
// after OAuth it hands the app a sealed blob (AES-GCM) holding the Strava tokens, and the app
// sends that blob back with each call. Refreshed tokens come back as a new blob.
//   GET  /api/strava/connect?returnUrl=…   → redirect to Strava's consent page
//   GET  /api/strava/callback              ← Strava; → redirect to returnUrl#strava=<sealed> (or #strava-error=…)
//   GET  /api/strava/activities?after=…    (Bearer sealed) cardio activities since `after` (unix s) → {activities, token?}
//   POST /api/strava/upload {…}            (Bearer sealed) creates a manual WeightTraining activity → {id, token?}
//   POST /api/strava/disconnect            (Bearer sealed) revokes access at Strava

import { gate, noindex, testerOf, type BetaEnv } from './beta';
import { authRoute, userOf, type AuthEnv } from './auth';
import { dataRoute, type DataEnv, type Who } from './data';
import { syncRoute, type SyncEnv } from './sync';
import { coachRoute, type CoachEnv } from './coach';
import { HttpError } from './http';

export interface Env extends BetaEnv, DataEnv, AuthEnv, SyncEnv, CoachEnv {
  STRIPE_SECRET_KEY: string;
  STRIPE_PRICE_ID: string;
  LICENSE_SECRET: string;
  /** Comma-separated origins allowed to call the API and to be used as return URLs. */
  APP_ORIGINS: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  TRIAL_DAYS?: string;
  STRAVA_CLIENT_ID?: string;
  STRAVA_CLIENT_SECRET?: string;
  /** Custom URL scheme of the native apps, allowed as a Strava return target (e.g. app.pion.technika). */
  APP_SCHEME?: string;
}

const enc = new TextEncoder();
const b64u = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function key(secret: string) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export interface Claims {
  c: string; // Stripe customer id
  k: 'lic' | 'restore';
  iat: number;
  exp?: number;
}

export async function sign(claims: Claims, secret: string): Promise<string> {
  const body = b64u(enc.encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign('HMAC', await key(secret), enc.encode(body));
  return `${body}.${b64u(sig)}`;
}

export async function verify(token: string, secret: string, kind: Claims['k'], now = Date.now()): Promise<Claims | null> {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await key(secret), unb64u(sig), enc.encode(body));
    if (!ok) return null;
    const c = JSON.parse(new TextDecoder().decode(unb64u(body))) as Claims;
    if (c.k !== kind || (c.exp && c.exp < now) || !/^cus_[A-Za-z0-9]+$/.test(c.c)) return null;
    return c;
  } catch {
    return null;
  }
}

async function stripe<T>(env: Env, method: 'GET' | 'POST', path: string, form?: Record<string, string>): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const json = (await res.json()) as T & { error?: { message: string } };
  if (!res.ok) throw new HttpError(502, json.error?.message ?? 'Stripe error');
  return json;
}


/** APP_ORIGINS, plus the worker's own origin (the beta serves the app from it). */
let selfOrigin = '';
function origins(env: Env) {
  return [...(env.APP_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean), ...(selfOrigin ? [selfOrigin] : [])];
}

/** Only return to our own app: prevents the API being used as an open redirect. */
function safeReturn(env: Env, url: unknown): string {
  if (typeof url !== 'string') throw new HttpError(400, 'returnUrl required');
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new HttpError(400, 'bad returnUrl');
  }
  if (!origins(env).includes(u.origin)) throw new HttpError(400, 'returnUrl not allowed');
  u.hash = '';
  u.search = '';
  return u.toString();
}

async function licence(env: Env, req: Request): Promise<Claims> {
  const tok = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const c = await verify(tok, env.LICENSE_SECRET, 'lic');
  if (!c) throw new HttpError(401, 'invalid licence');
  return c;
}

interface Sub {
  status: string;
  current_period_end: number;
  cancel_at_period_end: boolean;
  trial_end: number | null;
}

async function entitlement(env: Env, customer: string) {
  const subs = await stripe<{ data: Sub[] }>(env, 'GET', `subscriptions?customer=${encodeURIComponent(customer)}&status=all&limit=10`);
  const live = subs.data.find((s) => s.status === 'active' || s.status === 'trialing' || s.status === 'past_due');
  if (!live) return { active: false, trial: false, renews: null, willRenew: false };
  return {
    active: true,
    trial: live.status === 'trialing',
    renews: live.current_period_end * 1000,
    willRenew: !live.cancel_at_period_end,
  };
}

// ---------- Strava ----------

/** Signed, short-lived value (the OAuth state). */
async function signData(data: unknown, secret: string): Promise<string> {
  const body = b64u(enc.encode(JSON.stringify(data)));
  const sig = await crypto.subtle.sign('HMAC', await key('state:' + secret), enc.encode(body));
  return `${body}.${b64u(sig)}`;
}
async function verifyData<T>(token: string, secret: string): Promise<T | null> {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  try {
    if (!(await crypto.subtle.verify('HMAC', await key('state:' + secret), unb64u(sig), enc.encode(body)))) return null;
    return JSON.parse(new TextDecoder().decode(unb64u(body))) as T;
  } catch {
    return null;
  }
}

async function sealKey(secret: string) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('strava-seal:' + secret));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export interface StravaTokens {
  access: string;
  refresh: string;
  exp: number; // unix seconds
  athlete: number;
}

export async function seal(t: StravaTokens, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealKey(secret), enc.encode(JSON.stringify(t)));
  return `${b64u(iv)}.${b64u(ct)}`;
}

export async function unseal(s: string, secret: string): Promise<StravaTokens | null> {
  const [iv, ct] = s.split('.');
  if (!iv || !ct) return null;
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv) }, await sealKey(secret), unb64u(ct));
    return JSON.parse(new TextDecoder().decode(pt)) as StravaTokens;
  } catch {
    return null;
  }
}

/** Web origins from APP_ORIGINS, or the native app's own URL scheme. */
function stravaReturn(env: Env, url: unknown): string {
  if (typeof url === 'string' && env.APP_SCHEME && url.startsWith(`${env.APP_SCHEME}://`)) return url.split('#')[0];
  return safeReturn(env, url);
}

function needStrava(env: Env) {
  if (!env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET) throw new HttpError(503, 'Strava nie jest skonfigurowana.');
}

async function stravaToken(env: Env, form: Record<string, string>): Promise<StravaTokens> {
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID!, client_secret: env.STRAVA_CLIENT_SECRET!, ...form }).toString(),
  });
  const j = (await res.json()) as { access_token?: string; refresh_token?: string; expires_at?: number; athlete?: { id: number } };
  if (!res.ok || !j.access_token || !j.refresh_token) throw new HttpError(401, 'Strava odrzuciła autoryzację.');
  return { access: j.access_token, refresh: j.refresh_token, exp: j.expires_at ?? 0, athlete: j.athlete?.id ?? 0 };
}

/** Tokens from the request, refreshed when they expire within a minute. `fresh` is set when they changed. */
async function stravaAuth(env: Env, req: Request): Promise<{ t: StravaTokens; fresh?: string }> {
  needStrava(env);
  const blob = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const t = await unseal(blob, env.LICENSE_SECRET);
  if (!t) throw new HttpError(401, 'Połącz ponownie ze Stravą.');
  if (t.exp - 60 > Date.now() / 1000) return { t };
  const n = await stravaToken(env, { grant_type: 'refresh_token', refresh_token: t.refresh });
  n.athlete = n.athlete || t.athlete;
  return { t: n, fresh: await seal(n, env.LICENSE_SECRET) };
}

async function strava<T>(t: StravaTokens, method: 'GET' | 'POST', path: string, form?: Record<string, string>): Promise<T> {
  const res = await fetch(`https://www.strava.com/api/v3/${path}`, {
    method,
    headers: { authorization: `Bearer ${t.access}`, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  if (res.status === 401) throw new HttpError(401, 'Połącz ponownie ze Stravą.');
  if (res.status === 429) throw new HttpError(429, 'Strava ogranicza liczbę zapytań. Spróbuj za kilka minut.');
  if (!res.ok) throw new HttpError(502, 'Strava nie odpowiada poprawnie.');
  return (await res.json()) as T;
}

/** Sport types imported as cardio. Strength sessions (including Pion's own uploads) stay out. */
export const CARDIO_TYPES = new Set([
  'Run', 'TrailRun', 'VirtualRun', 'Ride', 'GravelRide', 'MountainBikeRide', 'EBikeRide', 'VirtualRide', 'Walk', 'Hike',
  'Swim', 'Rowing', 'VirtualRow', 'Elliptical', 'StairStepper', 'NordicSki', 'InlineSkate', 'Kayaking',
]);

interface StravaActivity {
  id: number;
  name: string;
  sport_type: string;
  start_date: string;
  moving_time: number;
  distance: number;
  kilojoules?: number;
  average_heartrate?: number;
}

async function stravaRoute(req: Request, env: Env, url: URL, p: string): Promise<unknown | Response> {
  if (req.method === 'GET' && p === '/api/strava/connect') {
    needStrava(env);
    const back = stravaReturn(env, url.searchParams.get('returnUrl'));
    const state = await signData({ r: back, exp: Date.now() + 10 * 60e3 }, env.LICENSE_SECRET);
    const auth = new URL(url.searchParams.get('mobile') ? 'https://www.strava.com/oauth/mobile/authorize' : 'https://www.strava.com/oauth/authorize');
    auth.search = new URLSearchParams({
      client_id: env.STRAVA_CLIENT_ID!,
      redirect_uri: `${url.origin}/api/strava/callback`,
      response_type: 'code',
      approval_prompt: 'auto',
      scope: 'read,activity:read_all,activity:write',
      state,
    }).toString();
    return Response.redirect(auth.toString(), 302);
  }
  if (req.method === 'GET' && p === '/api/strava/callback') {
    needStrava(env);
    const st = await verifyData<{ r: string; exp: number }>(url.searchParams.get('state') ?? '', env.LICENSE_SECRET);
    if (!st || st.exp < Date.now()) throw new HttpError(400, 'Link wygasł. Połącz ze Stravą jeszcze raz.');
    const back = stravaReturn(env, st.r);
    const scope = url.searchParams.get('scope') ?? '';
    const code = url.searchParams.get('code');
    if (url.searchParams.get('error') || !code) return Response.redirect(`${back}#strava-error=denied`, 302);
    if (!scope.includes('activity:write') || !scope.includes('activity:read'))
      return Response.redirect(`${back}#strava-error=scope`, 302);
    const t = await stravaToken(env, { grant_type: 'authorization_code', code });
    return Response.redirect(`${back}#strava=${encodeURIComponent(await seal(t, env.LICENSE_SECRET))}`, 302);
  }
  if (req.method === 'GET' && p === '/api/strava/activities') {
    const { t, fresh } = await stravaAuth(env, req);
    const after = Math.max(0, Number(url.searchParams.get('after')) || Math.floor(Date.now() / 1000) - 60 * 864e2);
    const list = await strava<StravaActivity[]>(t, 'GET', `athlete/activities?after=${after}&per_page=100`);
    const activities = list
      .filter((a) => CARDIO_TYPES.has(a.sport_type))
      .map((a) => ({
        id: String(a.id),
        type: a.sport_type,
        name: a.name,
        start: Date.parse(a.start_date),
        movingS: a.moving_time,
        distanceM: a.distance,
        // on rides Strava reports work in kJ; at ~22% efficiency that is about the same number of kcal burned
        kcal: a.kilojoules ? Math.round(a.kilojoules) : null,
        avgHr: a.average_heartrate ?? null,
      }));
    return { activities, ...(fresh ? { token: fresh } : {}) };
  }
  if (req.method === 'POST' && p === '/api/strava/upload') {
    const { t, fresh } = await stravaAuth(env, req);
    const b = (await req.json().catch(() => ({}))) as { name?: string; description?: string; startLocal?: string; elapsedS?: number };
    const name = String(b.name ?? '').slice(0, 120);
    const startLocal = String(b.startLocal ?? '');
    const elapsed = Math.round(Number(b.elapsedS));
    if (!name || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(startLocal) || !(elapsed > 0 && elapsed < 6 * 3600))
      throw new HttpError(400, 'Niepełne dane treningu.');
    const a = await strava<{ id: number }>(t, 'POST', 'activities', {
      name,
      sport_type: 'WeightTraining',
      type: 'WeightTraining',
      start_date_local: startLocal,
      elapsed_time: String(elapsed),
      description: String(b.description ?? '').slice(0, 2000),
    });
    return { id: String(a.id), ...(fresh ? { token: fresh } : {}) };
  }
  if (req.method === 'POST' && p === '/api/strava/disconnect') {
    const { t } = await stravaAuth(env, req);
    await fetch('https://www.strava.com/oauth/deauthorize', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ access_token: t.access }).toString(),
    });
    return { ok: true };
  }
  throw new HttpError(404, 'not found');
}

async function route(req: Request, env: Env, who: Who, ctx?: Ctx): Promise<unknown> {
  const url = new URL(req.url);
  const p = url.pathname;
  if (p.startsWith('/api/strava/')) return stravaRoute(req, env, url, p);
  if (p.startsWith('/api/auth/') || p === '/api/me') {
    const out = await authRoute(req, env, url, who.userId, who.tester, (u) => stravaReturn(env, u));
    if (out !== undefined) return out;
  }
  if (p.startsWith('/api/sync')) return syncRoute(req, env, p, who.userId);
  if (p.startsWith('/api/coach')) {
    const out = await coachRoute(req, env, p, who, ctx);
    if (out !== undefined) return out;
  }
  if (p === '/api/feedback' || p.startsWith('/api/contrib') || p.startsWith('/api/admin')) {
    const out = await dataRoute(req, env, p, who, ctx);
    if (out !== undefined) return out;
  }
  if (req.method === 'GET' && p === '/api/price') {
    const pr = await stripe<{ unit_amount: number; currency: string }>(env, 'GET', `prices/${env.STRIPE_PRICE_ID}`);
    const price = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: pr.currency.toUpperCase() }).format(pr.unit_amount / 100);
    return { price };
  }
  if (req.method === 'POST' && p === '/api/checkout') {
    const body = (await req.json().catch(() => ({}))) as { returnUrl?: string };
    const back = safeReturn(env, body.returnUrl);
    const s = await stripe<{ url: string }>(env, 'POST', 'checkout/sessions', {
      mode: 'subscription',
      'line_items[0][price]': env.STRIPE_PRICE_ID,
      'line_items[0][quantity]': '1',
      'subscription_data[trial_period_days]': env.TRIAL_DAYS ?? '7',
      success_url: `${back}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: back,
      allow_promotion_codes: 'true',
      locale: 'pl',
      'consent_collection[terms_of_service]': 'required',
    });
    return { url: s.url };
  }
  if (req.method === 'GET' && p === '/api/claim') {
    const sid = url.searchParams.get('session_id');
    const rt = url.searchParams.get('restore');
    let customer: string;
    if (sid) {
      const s = await stripe<{ status: string; customer: string | null }>(env, 'GET', `checkout/sessions/${encodeURIComponent(sid)}`);
      if (s.status !== 'complete' || !s.customer) throw new HttpError(402, 'checkout not complete');
      customer = s.customer;
    } else if (rt) {
      const c = await verify(rt, env.LICENSE_SECRET, 'restore');
      if (!c) throw new HttpError(401, 'link expired');
      customer = c.c;
    } else throw new HttpError(400, 'session_id or restore required');
    return { token: await sign({ c: customer, k: 'lic', iat: Date.now() }, env.LICENSE_SECRET) };
  }
  if (req.method === 'GET' && p === '/api/entitlement') {
    const c = await licence(env, req);
    return entitlement(env, c.c);
  }
  if (req.method === 'POST' && p === '/api/portal') {
    const c = await licence(env, req);
    const body = (await req.json().catch(() => ({}))) as { returnUrl?: string };
    const s = await stripe<{ url: string }>(env, 'POST', 'billing_portal/sessions', {
      customer: c.c,
      return_url: safeReturn(env, body.returnUrl),
    });
    return { url: s.url };
  }
  if (req.method === 'POST' && p === '/api/restore') {
    const body = (await req.json().catch(() => ({}))) as { email?: string; returnUrl?: string };
    const back = safeReturn(env, body.returnUrl);
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Podaj poprawny adres e-mail.');
    if (!env.RESEND_API_KEY || !env.MAIL_FROM) throw new HttpError(503, 'Przywracanie e-mailem nie jest skonfigurowane.');
    const list = await stripe<{ data: { id: string }[] }>(env, 'GET', `customers?email=${encodeURIComponent(email)}&limit=5`);
    for (const cu of list.data) {
      const e = await entitlement(env, cu.id);
      if (!e.active) continue;
      const t = await sign({ c: cu.id, k: 'restore', iat: Date.now(), exp: Date.now() + 30 * 60e3 }, env.LICENSE_SECRET);
      const link = `${back}?restore=${encodeURIComponent(t)}`;
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          from: env.MAIL_FROM,
          to: email,
          subject: 'Przywróć Pion Pro',
          text: `Otwórz ten link na urządzeniu, na którym chcesz używać Pion Pro (ważny 30 minut):\n\n${link}\n\nJeśli to nie Ty prosisz o link, zignoruj tę wiadomość.`,
        }),
      });
      break;
    }
    // same answer whether or not the address is a customer
    return { ok: true };
  }
  throw new HttpError(404, 'not found');
}

interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}

export default {
  async fetch(req: Request, env: Env, ctx?: Ctx): Promise<Response> {
    const path = new URL(req.url).pathname;
    selfOrigin = new URL(req.url).origin;
    const uid = path.startsWith('/api/') ? await userOf(req, env).catch(() => null) : null;
    // past the gate without the invite cookie: the admin pages (own password), the sign-in providers coming
    // back (Apple posts cross-site, so the cookie is not sent) and requests from a signed-in app
    const open = path.startsWith('/api/admin') || /^\/api\/auth\/(apple|google|facebook)\/callback$/.test(path) || !!uid;
    // closed beta: the gate first, then the app's files
    // BETA = "0" opens the app to everyone (no invite code), even with BETA_CODES still set
    const gated = env.BETA !== '0' && (env.BETA === '1' || !!env.BETA_CODES);
    if (gated && !open) {
      const g = await gate(req, env);
      if (g) return g;
      if (!path.startsWith('/api/') && env.ASSETS) return noindex(await env.ASSETS.fetch(req));
    }
    // open: the same files, still kept out of search engines until the public launch
    if (!gated && !path.startsWith('/api/') && env.ASSETS) {
      if (path === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain', 'x-robots-tag': 'noindex, nofollow' } });
      return noindex(await env.ASSETS.fetch(req));
    }
    const origin = req.headers.get('origin') ?? '';
    const cors: Record<string, string> = origins(env).includes(origin)
      ? {
          'access-control-allow-origin': origin,
          'access-control-allow-headers': 'authorization, content-type, x-pion-session, x-pion-invite',
          'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
          vary: 'origin',
        }
      : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const out = await route(req, env, { tester: testerOf(req), userId: uid }, ctx);
      if (out instanceof Response) {
        for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
        return out;
      }
      return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors } });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      const msg = e instanceof HttpError ? e.message : 'Błąd serwera';
      const extra = (e as { headers?: Record<string, string> }).headers ?? {};
      if (status === 500) console.error(e);
      return new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...extra, ...cors } });
    }
  },
};
