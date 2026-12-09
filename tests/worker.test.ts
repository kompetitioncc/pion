import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { sign, verify, type Env } from '../server/worker';

const env: Env = {
  STRIPE_SECRET_KEY: 'sk_test_x',
  STRIPE_PRICE_ID: 'price_123',
  LICENSE_SECRET: 'a-long-random-secret',
  APP_ORIGINS: 'https://app.pion.example',
};

afterEach(() => vi.unstubAllGlobals());

describe('licence tokens', () => {
  it('round-trips and rejects tampering, wrong kind and expiry', async () => {
    const t = await sign({ c: 'cus_ABC', k: 'lic', iat: 1 }, env.LICENSE_SECRET);
    expect((await verify(t, env.LICENSE_SECRET, 'lic'))?.c).toBe('cus_ABC');
    expect(await verify(t, 'other', 'lic')).toBeNull();
    expect(await verify(t, env.LICENSE_SECRET, 'restore')).toBeNull();
    const [b, s] = t.split('.');
    expect(await verify(`${b}x.${s}`, env.LICENSE_SECRET, 'lic')).toBeNull();
    const r = await sign({ c: 'cus_ABC', k: 'restore', iat: 1, exp: 10 }, env.LICENSE_SECRET);
    expect(await verify(r, env.LICENSE_SECRET, 'restore', 5)).not.toBeNull();
    expect(await verify(r, env.LICENSE_SECRET, 'restore', 11)).toBeNull();
  });
});

describe('api', () => {
  it('creates a trial checkout that returns to the app only', async () => {
    const calls: { url: string; body: string }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/c/abc' }));
    });
    const ok = await worker.fetch(
      new Request('https://api/api/checkout', { method: 'POST', body: JSON.stringify({ returnUrl: 'https://app.pion.example/?x=1#konto' }), headers: { origin: 'https://app.pion.example' } }),
      env,
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://app.pion.example');
    const form = new URLSearchParams(calls[0].body);
    expect(form.get('mode')).toBe('subscription');
    expect(form.get('subscription_data[trial_period_days]')).toBe('7');
    expect(form.get('success_url')).toBe('https://app.pion.example/?session_id={CHECKOUT_SESSION_ID}');
    const bad = await worker.fetch(new Request('https://api/api/checkout', { method: 'POST', body: JSON.stringify({ returnUrl: 'https://evil.example/' }) }), env);
    expect(bad.status).toBe(400);
  });

  it('reports a trialing subscription as active', async () => {
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify({ data: [{ status: 'trialing', current_period_end: 1800000000, cancel_at_period_end: false, trial_end: 1800000000 }] })),
    );
    const tok = await sign({ c: 'cus_ABC', k: 'lic', iat: 1 }, env.LICENSE_SECRET);
    const r = await worker.fetch(new Request('https://api/api/entitlement', { headers: { authorization: `Bearer ${tok}` } }), env);
    expect(await r.json()).toEqual({ active: true, trial: true, renews: 1800000000000, willRenew: true });
    const no = await worker.fetch(new Request('https://api/api/entitlement', { headers: { authorization: 'Bearer junk' } }), env);
    expect(no.status).toBe(401);
  });

  it('does not reveal whether an e-mail is a customer', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      new Response(JSON.stringify(String(url).includes('customers') ? { data: [] } : {})),
    );
    const r = await worker.fetch(
      new Request('https://api/api/restore', { method: 'POST', body: JSON.stringify({ email: 'a@b.pl', returnUrl: 'https://app.pion.example/' }) }),
      { ...env, RESEND_API_KEY: 're_x', MAIL_FROM: 'Pion <no-reply@pion.example>' },
    );
    expect(await r.json()).toEqual({ ok: true });
  });
});
