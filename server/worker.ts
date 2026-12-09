// Pion web subscription API: a Cloudflare Worker in front of Stripe.
// Stateless: Stripe is the source of truth, the app holds a signed licence token
// that only names the Stripe customer. No database, no user accounts.
//
// Routes
//   GET  /api/price                   formatted monthly price
//   POST /api/checkout {returnUrl}    Stripe Checkout session (7-day trial) → {url}
//   GET  /api/claim?session_id=…      after checkout: licence token
//   GET  /api/claim?restore=…         from the e-mailed restore link: licence token
//   GET  /api/entitlement             (Bearer licence) → {active, trial, renews, willRenew}
//   POST /api/portal {returnUrl}      (Bearer licence) Stripe customer portal → {url}
//   POST /api/restore {email, returnUrl}  e-mails a restore link if that address has a subscription

export interface Env {
  STRIPE_SECRET_KEY: string;
  STRIPE_PRICE_ID: string;
  LICENSE_SECRET: string;
  /** Comma-separated origins allowed to call the API and to be used as return URLs. */
  APP_ORIGINS: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  TRIAL_DAYS?: string;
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

class HttpError extends Error {
  constructor(public status: number, msg: string) {
    super(msg);
  }
}

function origins(env: Env) {
  return env.APP_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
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

async function route(req: Request, env: Env): Promise<unknown> {
  const url = new URL(req.url);
  const p = url.pathname;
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

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('origin') ?? '';
    const cors: Record<string, string> = origins(env).includes(origin)
      ? {
          'access-control-allow-origin': origin,
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          vary: 'origin',
        }
      : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const out = await route(req, env);
      return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors } });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      const msg = e instanceof HttpError ? e.message : 'Błąd serwera';
      return new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...cors } });
    }
  },
};
