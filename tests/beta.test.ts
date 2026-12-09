// The closed-beta gate in front of the worker.
import { describe, expect, it } from 'vitest';
import worker from '../server/worker';

const env = {
  BETA_CODES: 'ALFA-123, beta-456',
  ASSETS: { fetch: async (r: Request) => new Response(`file ${new URL(r.url).pathname}`) },
} as never;
const html = { accept: 'text/html' };
const get = (path: string, headers: Record<string, string> = {}) => worker.fetch(new Request(`https://pion.test${path}`, { headers }), env);

describe('beta gate', () => {
  it('shows the gate without a cookie and hides everything from search engines', async () => {
    const r = await get('/app/', html);
    expect(r.status).toBe(401);
    expect(await r.text()).toMatch(/Kod zaproszenia/);
    expect(r.headers.get('x-robots-tag')).toMatch(/noindex/);
    expect((await get('/app/models/pose_landmarker_full.task')).status).toBe(401);
    expect(await (await get('/robots.txt')).text()).toMatch(/Disallow: \//);
    expect(await (await get('/regulamin.html', html)).text()).toBe('file /regulamin.html');
  });

  it('speaks English to non-Polish browsers and on English pages', async () => {
    expect(await (await get('/app/', { ...html, 'accept-language': 'en-GB,en;q=0.9' })).text()).toMatch(/Invite code/);
    expect(await (await get('/en/', html)).text()).toMatch(/lang="en"/);
    expect(await (await get('/app/?lang=pl', { ...html, 'accept-language': 'de' })).text()).toMatch(/Kod zaproszenia/);
    expect(await (await get('/en/terms.html', html)).text()).toBe('file /en/terms.html');
  });

  it('an invite link sets the cookie and opens the app; a wrong code does not', async () => {
    const r = await get('/app/?kod=alfa-123');
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe('/app/');
    const cookie = r.headers.get('set-cookie')!.split(';')[0];
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly; Secure/);
    const ok = await get('/app/', { ...html, cookie });
    expect(await ok.text()).toBe('file /app/');
    expect(ok.headers.get('x-robots-tag')).toMatch(/noindex/);
    expect((await get('/?kod=nope', html)).status).toBe(403);
  });

  it('the form accepts a code and only redirects within the site', async () => {
    const post = (kod: string, next: string) =>
      worker.fetch(new Request('https://pion.test/beta', { method: 'POST', body: new URLSearchParams({ kod, next }) }), env);
    const r = await post('BETA-456', '//evil.example/');
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe('/');
    expect((await post('x', '/app/')).status).toBe(403);
  });

  it('a removed code locks the cookie out', async () => {
    const r = await get('/?kod=ALFA-123');
    const cookie = r.headers.get('set-cookie')!.split(';')[0];
    const after = await worker.fetch(new Request('https://pion.test/', { headers: { cookie, ...html } }), { ...(env as object), BETA_CODES: 'BETA-456' } as never);
    expect(after.status).toBe(401);
  });

  it('with the beta flag and no codes yet, nobody gets in', async () => {
    const e = { BETA: '1', ASSETS: { fetch: async () => new Response('file') } } as never;
    const r = await worker.fetch(new Request('https://pion.test/app/?kod=anything', { headers: html }), e);
    expect(r.status).toBe(403);
    expect((await worker.fetch(new Request('https://pion.test/app/', { headers: html }), e)).status).toBe(401);
  });
});
