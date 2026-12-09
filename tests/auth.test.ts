// Accounts: e-mail codes, a provider sign-in round trip, sessions, sync and account deletion.
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../server/worker';
import { fakeD1, fakeKV } from './d1fake';

function setup(extra: Record<string, string> = {}) {
  const env = { APP_ORIGINS: 'https://app.test', DB: fakeD1(), FILES: fakeKV(), RESEND_API_KEY: 're_x', MAIL_FROM: 'Pion <a@b.c>', GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: 'gs', ...extra } as never as Parameters<typeof worker.fetch>[1] & {
    FILES: ReturnType<typeof fakeKV>;
  };
  const call = (path: string, init: RequestInit = {}, token?: string) =>
    worker.fetch(new Request(`https://api.test${path}`, { ...init, headers: { 'content-type': 'application/json', ...(token ? { 'x-pion-session': token } : {}), ...(init.headers as object) } }), env);
  return { env, call };
}

const mails: { to: string; text: string }[] = [];
const realFetch = globalThis.fetch;
function mockFetch(extra?: (url: string, init?: RequestInit) => Response | undefined) {
  globalThis.fetch = vi.fn(async (u: RequestInfo | URL, init?: RequestInit) => {
    const url = String(u);
    if (url.startsWith('https://api.resend.com')) {
      const b = JSON.parse(String(init?.body));
      mails.push({ to: b.to, text: b.text });
      return new Response('{}');
    }
    return extra?.(url, init) ?? new Response('nf', { status: 404 });
  }) as typeof fetch;
}
afterEach(() => {
  globalThis.fetch = realFetch;
  mails.length = 0;
});

async function signIn(call: ReturnType<typeof setup>['call'], email = 'Ala@Example.com') {
  expect((await call('/api/auth/email/start', { method: 'POST', body: JSON.stringify({ email }) })).status).toBe(200);
  const code = mails.slice(-1)[0].text.match(/\d{6}/)![0];
  const r = await call('/api/auth/email/verify', { method: 'POST', body: JSON.stringify({ email, code }) });
  expect(r.status).toBe(200);
  return (await r.json()) as { token: string; user: { id: string; email: string } };
}

describe('accounts', () => {
  it('signs in with an e-mail code, once, and limits guesses and resends', async () => {
    mockFetch();
    const { call } = setup();
    expect((await call('/api/auth/email/start', { method: 'POST', body: '{"email":"nope"}' })).status).toBe(400);
    const { token, user } = await signIn(call);
    expect(user.email).toBe('ala@example.com');
    expect(mails[0].to).toBe('ala@example.com');
    const me = await call('/api/me', {}, token);
    expect(((await me.json()) as { providers: string[] }).providers).toEqual(['email']);
    // the same address again: same account
    globalThis.fetch = realFetch;
    mockFetch();
    const again = await signIn(call, 'ala@example.com');
    expect(again.user.id).toBe(user.id);
    // resend within a minute, and wrong codes
    await call('/api/auth/email/start', { method: 'POST', body: '{"email":"ola@example.com"}' });
    expect((await call('/api/auth/email/start', { method: 'POST', body: '{"email":"ola@example.com"}' })).status).toBe(429);
    for (let i = 0; i < 5; i++) expect((await call('/api/auth/email/verify', { method: 'POST', body: '{"email":"ola@example.com","code":"000000"}' })).status).toBeGreaterThanOrEqual(400);
    const code = mails.slice(-1)[0].text.match(/\d{6}/)![0];
    expect((await call('/api/auth/email/verify', { method: 'POST', body: JSON.stringify({ email: 'ola@example.com', code }) })).status).toBe(429);
  });

  it('signs in with Google through the server and joins the account with the same verified e-mail', async () => {
    mockFetch();
    const { call } = setup();
    const first = await signIn(call, 'jan@example.com');
    let nonce = '';
    const start = await call(`/api/auth/google/start?returnUrl=${encodeURIComponent('https://app.test/app/')}`, { redirect: 'manual' });
    expect(start.status).toBe(302);
    const auth = new URL(start.headers.get('location')!);
    expect(auth.host).toBe('accounts.google.com');
    nonce = auth.searchParams.get('nonce')!;
    const payload = btoa(JSON.stringify({ sub: 'g-123', email: 'Jan@example.com', email_verified: true, name: 'Jan', nonce })).replace(/=+$/, '');
    mockFetch((url) => (url.startsWith('https://oauth2.googleapis.com/token') ? new Response(JSON.stringify({ id_token: `x.${payload}.y` })) : undefined));
    const cb = await call(`/api/auth/google/callback?state=${auth.searchParams.get('state')}&code=abc`);
    expect(cb.status).toBe(303);
    const back = cb.headers.get('location')!;
    expect(back.startsWith('https://app.test/app/#auth=')).toBe(true);
    const one = back.split('#auth=')[1];
    const ex = await call('/api/auth/exchange', { method: 'POST', body: JSON.stringify({ code: one }) });
    const { user } = (await ex.json()) as { user: { id: string; providers: string[] } };
    expect(user.id).toBe(first.user.id);
    expect(user.providers.sort()).toEqual(['email', 'google']);
    // the one-time code and the state cannot be used again
    expect((await call('/api/auth/exchange', { method: 'POST', body: JSON.stringify({ code: one }) })).status).toBe(400);
    expect((await call(`/api/auth/google/callback?state=${auth.searchParams.get('state')}&code=abc`)).status).toBe(400);
  });

  it('refuses a return URL outside the app', async () => {
    const { call } = setup();
    expect((await call(`/api/auth/google/start?returnUrl=${encodeURIComponent('https://evil.test/')}`, { redirect: 'manual' })).status).toBe(400);
    expect((await call('/api/auth/facebook/start?returnUrl=x')).status).toBe(503);
  });

  it('syncs analyses and data per account, and deletes everything with the account', async () => {
    mockFetch();
    const { call, env } = setup();
    const a = await signIn(call, 'a@example.com');
    const b = await signIn(call, 'b@example.com');
    expect((await call('/api/sync')).status).toBe(401);
    const put = await call('/api/sync/analysis/s-1', { method: 'PUT', body: JSON.stringify({ createdAt: 1, exercise: 'squat', meta: { score: 80 }, blob: '{"x":1}' }) }, a.token);
    expect(put.status).toBe(200);
    await call('/api/sync/data/workouts', { method: 'PUT', body: JSON.stringify({ v: [{ id: 'w1' }] }) }, a.token);
    const st = (await (await call('/api/sync', {}, a.token)).json()) as { analyses: { id: string; deleted: boolean }[]; data: { k: string }[] };
    expect(st.analyses.map((x) => x.id)).toEqual(['s-1']);
    expect(st.data.map((x) => x.k)).toEqual(['workouts']);
    expect(await (await call('/api/sync/analysis/s-1', {}, a.token)).text()).toBe('{"x":1}');
    expect((await call('/api/sync/analysis/s-1', {}, b.token)).status).toBe(404);
    expect(((await (await call('/api/sync', {}, b.token)).json()) as { analyses: unknown[] }).analyses).toEqual([]);
    // deleted on one device: a later upload from another does not bring it back
    await call('/api/sync/analysis/s-1', { method: 'DELETE' }, a.token);
    await call('/api/sync/analysis/s-1', { method: 'PUT', body: JSON.stringify({ createdAt: 1, exercise: 'squat', blob: '{}' }) }, a.token);
    expect(env.FILES.data.has(`u/${a.user.id}/s/s-1`)).toBe(false);
    // account deletion
    await call('/api/sync/analysis/s-2', { method: 'PUT', body: JSON.stringify({ createdAt: 1, exercise: 'squat', blob: '{}' }) }, a.token);
    expect((await call('/api/me', { method: 'DELETE' }, a.token)).status).toBe(200);
    expect((await call('/api/me', {}, a.token)).status).toBe(401);
    expect([...env.FILES.data.keys()].filter((k) => k.includes(a.user.id))).toEqual([]);
    expect((await call('/api/me', {}, b.token)).status).toBe(200);
  });

  it('lets a signed-in app past the closed-beta gate', async () => {
    mockFetch();
    const { call, env } = setup();
    const { token } = await signIn(call, 'c@example.com');
    Object.assign(env, { BETA: '1', BETA_CODES: 'X' });
    expect((await call('/api/me', {}, token)).status).toBe(200);
    expect((await call('/api/me')).status).toBe(401);
    expect(await (await call('/api/me')).text()).toContain('beta');
  });
});

describe('App Review and the beta in the native app', () => {
  it('signs the review account in with its fixed code, sending no e-mail', async () => {
    mockFetch();
    const { call } = setup({ REVIEW_EMAIL: 'review@pion.test', REVIEW_CODE: '246810' });
    expect((await call('/api/auth/email/start', { method: 'POST', body: JSON.stringify({ email: 'Review@pion.test' }) })).status).toBe(200);
    expect(mails).toHaveLength(0);
    expect((await call('/api/auth/email/verify', { method: 'POST', body: JSON.stringify({ email: 'review@pion.test', code: '111111' }) })).status).toBe(400);
    const r = await call('/api/auth/email/verify', { method: 'POST', body: JSON.stringify({ email: 'review@pion.test', code: '246810' }) });
    expect(r.status).toBe(200);
    // anyone else still gets a real code by e-mail
    await signIn(call, 'other@pion.test');
    expect(mails).toHaveLength(1);
  });

  it('lets the app through the beta gate with the invite hash in a header', async () => {
    mockFetch();
    const { call } = setup({ BETA: '1', BETA_CODES: 'ALPHA' });
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pion-beta:ALPHA'));
    const h = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect((await call('/api/auth/providers')).status).toBe(401);
    expect((await call('/api/auth/providers', { headers: { 'x-pion-invite': 'f'.repeat(64) } })).status).toBe(401);
    const ok = await call('/api/auth/providers', { headers: { 'x-pion-invite': h, origin: 'https://app.test' } });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-headers')).toContain('x-pion-invite');
  });
});

describe('beta switched off', () => {
  it('serves the app and the API without an invite, still not indexed', async () => {
    mockFetch();
    const ASSETS = { fetch: async () => new Response('<html>app</html>', { headers: { 'content-type': 'text/html' } }) };
    const { call } = setup({ BETA: '0', BETA_CODES: 'ALPHA', ASSETS } as never);
    const page = await call('/app/', { headers: { accept: 'text/html' } });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('app');
    expect(page.headers.get('x-robots-tag')).toContain('noindex');
    expect(await (await call('/robots.txt')).text()).toContain('Disallow: /');
    expect((await call('/api/auth/providers')).status).toBe(200);
    // without an account or invite, sending still needs a sign-in
    expect((await call('/api/feedback', { method: 'POST', body: '{"text":"x"}' })).status).toBe(401);
  });
});
