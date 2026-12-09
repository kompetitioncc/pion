// Beta data: bug reports, sent analyses with their video, withdrawal, and the admin view.
import { describe, expect, it } from 'vitest';
import worker from '../server/worker';
import { fakeD1, fakeKV } from './d1fake';

const enc = async (s: string) => {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pion-beta:${s}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

async function setup() {
  const env = { BETA: '1', BETA_CODES: 'ALPHA,BETA', APP_ORIGINS: '', DB: fakeD1(), FILES: fakeKV(), ADMIN_PASSWORD: 'pw' } as never as Parameters<typeof worker.fetch>[1] & {
    FILES: ReturnType<typeof fakeKV>;
  };
  const a = `pion_beta=${await enc('ALPHA')}`;
  const b = `pion_beta=${await enc('BETA')}`;
  const call = (path: string, init: RequestInit & { cookie?: string } = {}) =>
    worker.fetch(new Request(`https://pion.test${path}`, { ...init, headers: { ...(init.cookie ? { cookie: init.cookie } : {}), ...(init.headers as object) } }), env);
  const json = (path: string, body: unknown, cookie = a, method = 'POST') => call(path, { method, body: JSON.stringify(body), cookie, headers: { 'content-type': 'application/json' } });
  return { env, a, b, call, json };
}

describe('beta data', () => {
  it('takes a bug report only from a tester', async () => {
    const { call, json, env } = await setup();
    expect((await call('/api/feedback', { method: 'POST', body: '{"text":"x"}' })).status).toBe(401);
    expect((await json('/api/feedback', { text: '' })).status).toBe(400);
    const r = await json('/api/feedback', { kind: 'bug', text: 'Licznik zgubił powtórzenie', screen: 'report', meta: { ua: 't' } });
    expect(r.status).toBe(200);
    const { id } = (await r.json()) as { id: string };
    const row = await env.DB!.prepare('SELECT * FROM feedback WHERE id = ?').bind(id).first<{ tester: string; status: string }>();
    expect(row?.tester).toHaveLength(12);
    expect(row?.status).toBe('new');
  });

  it('stores a sent analysis, its video, and deletes both when withdrawn', async () => {
    const { call, json, env, a, b } = await setup();
    const r = await json('/api/contrib', { exercise: 'squat', view: 'side', repsDetected: 5, repsActual: 6, score: 82, scoreFeel: 'too_high', loadKg: 80, landmarks: { fps: 15, f: [[1, 2]] } });
    const { id } = (await r.json()) as { id: string };
    expect(env.FILES.data.has(`contrib/${id}/landmarks.json`)).toBe(true);

    const vid = (cookie: string, bytes = 1000, type = 'video/mp4') =>
      call(`/api/contrib/${id}/video`, { method: 'PUT', cookie, body: new Uint8Array(bytes), headers: { 'content-type': type, 'content-length': String(bytes) } });
    expect((await vid(b)).status).toBe(404); // another tester's
    expect((await vid(a, 10, 'text/plain')).status).toBe(415);
    expect((await vid(a, 25 * 1024 * 1024)).status).toBe(413);
    expect((await vid(a)).status).toBe(200);
    expect((await vid(a)).status).toBe(409);
    const row = await env.DB!.prepare('SELECT has_video, video_bytes, reps_actual FROM contributions WHERE id = ?').bind(id).first<Record<string, number>>();
    expect(row).toMatchObject({ has_video: 1, video_bytes: 1000, reps_actual: 6 });

    expect((await call(`/api/contrib/${id}`, { method: 'DELETE', cookie: b })).status).toBe(404);
    expect((await call(`/api/contrib/${id}`, { method: 'DELETE', cookie: a })).status).toBe(200);
    expect(env.FILES.data.size).toBe(0);
    expect(await env.DB!.prepare('SELECT id FROM contributions WHERE id = ?').bind(id).first()).toBeNull();
  });

  it('shows the admin page only with the password, without the beta cookie', async () => {
    const { call, json } = await setup();
    await json('/api/feedback', { text: '<script>alert(1)</script>' });
    expect((await call('/api/admin')).status).toBe(401);
    expect((await call('/api/admin')).headers.get('www-authenticate')).toContain('Basic');
    const bad = await call('/api/admin', { headers: { authorization: `Basic ${btoa('a:nope')}` } });
    expect(bad.status).toBe(401);
    const ok = await call('/api/admin', { headers: { authorization: `Basic ${btoa('admin:pw')}` } });
    expect(ok.status).toBe(200);
    const html = await ok.text();
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>alert');
  });

  it('says plainly when storage is not set up', async () => {
    const { a } = await setup();
    const env = { BETA: '1', BETA_CODES: 'ALPHA', APP_ORIGINS: '' } as never;
    const r = await worker.fetch(new Request('https://pion.test/api/feedback', { method: 'POST', body: '{"text":"abc"}', headers: { cookie: a } }), env);
    expect(r.status).toBe(503);
  });
});
