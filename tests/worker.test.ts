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

describe('strava', () => {
  const senv: Env = { ...env, STRAVA_CLIENT_ID: '123', STRAVA_CLIENT_SECRET: 'shh', APP_SCHEME: 'app.pion.technika' };
  const tokens = { access: 'acc', refresh: 'ref', exp: Math.floor(Date.now() / 1000) + 3600, athlete: 7 };

  it('seals tokens so only the worker can read them', async () => {
    const { seal, unseal } = await import('../server/worker');
    const s = await seal(tokens, senv.LICENSE_SECRET);
    expect(s).not.toContain('acc');
    expect((await unseal(s, senv.LICENSE_SECRET))?.refresh).toBe('ref');
    expect(await unseal(s, 'other')).toBeNull();
  });

  it('runs OAuth with a signed state and returns a sealed blob to the app', async () => {
    const go = await worker.fetch(new Request('https://api.x/api/strava/connect?returnUrl=https://app.pion.example/%23konto'), senv);
    expect(go.status).toBe(302);
    const auth = new URL(go.headers.get('location')!);
    expect(auth.host).toBe('www.strava.com');
    expect(auth.searchParams.get('scope')).toContain('activity:write');
    const state = auth.searchParams.get('state')!;
    // a foreign return target is refused
    const bad = await worker.fetch(new Request('https://api.x/api/strava/connect?returnUrl=https://evil.example/'), senv);
    expect(bad.status).toBe(400);
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ access_token: 'a1', refresh_token: 'r1', expires_at: 9e9, athlete: { id: 7 } })));
    const cb = await worker.fetch(
      new Request(`https://api.x/api/strava/callback?state=${encodeURIComponent(state)}&code=c&scope=read,activity:write,activity:read_all`),
      senv,
    );
    const back = cb.headers.get('location')!;
    expect(back.startsWith('https://app.pion.example/#strava=')).toBe(true);
    const tampered = await worker.fetch(new Request(`https://api.x/api/strava/callback?state=${encodeURIComponent(state + 'x')}&code=c&scope=activity:write,activity:read`), senv);
    expect(tampered.status).toBe(400);
  });

  it('imports cardio only and uploads a strength session', async () => {
    const { seal } = await import('../server/worker');
    const blob = await seal(tokens, senv.LICENSE_SECRET);
    const sent: { url: string; body: string }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      sent.push({ url, body: String(init.body ?? '') });
      if (url.includes('athlete/activities'))
        return new Response(JSON.stringify([
          { id: 1, name: 'Bieg', sport_type: 'Run', start_date: '2026-12-08T07:00:00Z', moving_time: 1800, distance: 5000, average_heartrate: 150 },
          { id: 2, name: 'Pion', sport_type: 'WeightTraining', start_date: '2026-12-08T17:00:00Z', moving_time: 600, distance: 0 },
        ]));
      return new Response(JSON.stringify({ id: 99 }));
    });
    const auth = { authorization: `Bearer ${blob}` };
    const r = (await (await worker.fetch(new Request('https://api.x/api/strava/activities?after=1', { headers: auth }), senv)).json()) as { activities: { id: string }[] };
    expect(r.activities.map((a) => a.id)).toEqual(['1']);
    const up = await worker.fetch(
      new Request('https://api.x/api/strava/upload', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ name: 'Przysiad 5 × 100 kg', startLocal: '2026-12-09T18:00:00', elapsedS: 900, description: 'x' }),
      }),
      senv,
    );
    expect(((await up.json()) as { id: string }).id).toBe('99');
    const form = new URLSearchParams(sent[sent.length - 1].body);
    expect(form.get('sport_type')).toBe('WeightTraining');
    const missing = await worker.fetch(new Request('https://api.x/api/strava/upload', { method: 'POST', headers: auth, body: '{}' }), senv);
    expect(missing.status).toBe(400);
  });
});
