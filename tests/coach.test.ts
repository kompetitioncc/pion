// The coach endpoint: who may ask, the daily cap, the streamed answer, and that the prompt carries the app data.
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../server/worker';
import { cleanMessages } from '../server/coach';
import { buildContext } from '../src/coach/context';
import { fakeD1, fakeKV } from './d1fake';

const enc = async (s: string) => {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pion-beta:${s}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

function sse(events: [string, unknown][]) {
  const body = events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream', 'request-id': 'req_test' } });
}

const answer = (parts: string[], stop = 'end_turn') =>
  sse([
    ['message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 900, output_tokens: 0 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ...parts.map((t) => ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } }] as [string, unknown]),
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 42 } }],
    ['message_stop', { type: 'message_stop' }],
  ]);

async function setup(extra: Record<string, string> = {}) {
  const env = { BETA: '1', BETA_CODES: 'ALPHA', APP_ORIGINS: '', DB: fakeD1(), FILES: fakeKV(), ANTHROPIC_API_KEY: 'sk-test', ...extra } as never as Parameters<typeof worker.fetch>[1];
  const cookie = `pion_beta=${await enc('ALPHA')}`;
  const waits: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p) };
  const ask = (body: unknown, c = cookie) =>
    worker.fetch(new Request('https://pion.test/api/coach', { method: 'POST', body: JSON.stringify(body), headers: { cookie: c, 'content-type': 'application/json' } }), env, ctx as never);
  const read = async (r: Response) => (await r.text()).trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);
  return { env, cookie, ask, read, waits };
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('coach', () => {
  it('checks the conversation', () => {
    expect(() => cleanMessages([])).toThrow();
    expect(() => cleanMessages([{ role: 'assistant', content: 'hi' }])).toThrow();
    expect(() => cleanMessages([{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }])).toThrow();
    expect(() => cleanMessages([{ role: 'user', content: 'x'.repeat(2001) }])).toThrow();
    expect(cleanMessages([{ role: 'assistant', content: 'witaj' }, { role: 'user', content: ' pytanie ' }])).toEqual([{ role: 'user', content: 'pytanie' }]);
  });

  it('streams the answer, sends the app data, and counts the question', async () => {
    const { ask, read, env, waits } = await setup({ COACH_DAILY: '2' });
    const seen: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      seen.push({ url: req.url, body: (await req.json()) as Record<string, unknown>, headers: req.headers });
      return answer(['Zejdź ', 'niżej.']);
    }) as typeof fetch;
    const r = await ask({ messages: [{ role: 'user', content: 'Jak głęboko?' }], context: 'Recent analyses: squat 72/100', lang: 'pl' });
    expect(r.status).toBe(200);
    const evs = await read(r);
    await Promise.all(waits);
    expect(evs.filter((e) => e.t).map((e) => e.t).join('')).toBe('Zejdź niżej.');
    expect(evs.slice(-1)[0]).toMatchObject({ done: true, left: 1 });
    expect(seen[0].url).toContain('/v1/messages');
    expect(seen[0].body.model).toBe('claude-opus-5-5');
    expect(seen[0].body.output_config).toEqual({ effort: 'low' });
    expect(seen[0].body.fallbacks).toBe('default');
    expect(seen[0].headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(JSON.stringify(seen[0].body.system)).toContain('squat 72/100');
    const row = await env.DB!.prepare('SELECT * FROM coach_usage').first<{ messages: number; input_tokens: number; output_tokens: number }>();
    expect(row).toMatchObject({ messages: 1, input_tokens: 900, output_tokens: 42 });
  });

  it('stops at the daily cap and does not count a failed answer', async () => {
    const { ask, read, env, waits } = await setup({ COACH_DAILY: '1' });
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'x' } }), { status: 400, headers: { 'content-type': 'application/json' } })) as typeof fetch;
    const failed = await read(await ask({ messages: [{ role: 'user', content: 'a' }] }));
    await Promise.all(waits);
    expect(failed.slice(-1)[0].error).toBeTruthy();
    expect((await env.DB!.prepare('SELECT messages FROM coach_usage').first<{ messages: number }>())?.messages).toBe(0);
    globalThis.fetch = vi.fn(async () => answer(['ok'])) as typeof fetch;
    const ok = await ask({ messages: [{ role: 'user', content: 'b' }] });
    expect(ok.status).toBe(200);
    await read(ok);
    await Promise.all(waits);
    const r = await ask({ messages: [{ role: 'user', content: 'c' }] });
    expect(r.status).toBe(429);
  }, 20000);

  it('is closed to strangers and when no key is set', async () => {
    const { ask } = await setup();
    expect((await ask({ messages: [{ role: 'user', content: 'a' }] }, '')).status).toBe(401);
    const off = await setup({ ANTHROPIC_API_KEY: '' });
    expect((await off.ask({ messages: [{ role: 'user', content: 'a' }] })).status).toBe(503);
  });

  it('builds a context from the data on the device', () => {
    const now = Date.UTC(2026, 11, 9);
    const txt = buildContext({
      now,
      profile: { heightCm: 180, massKg: 82 },
      plan: null,
      sessions: [
        { id: 's2', createdAt: now - 1e6, exercise: 'squat', score: 64, reps: 5, view: 'side', loadKg: 100, velocityLoss: 0.25, fresh: 0.52, sets: [5], workS: 20 },
        { id: 'x', createdAt: now - 2e6, sample: true, exercise: 'squat', score: 90, reps: 5, view: 'side', loadKg: 0, velocityLoss: null, fresh: null, sets: [5], workS: 20 },
      ],
      details: { s2: { findings: [{ id: 'depth', name: 'Głębokość', good: 2, warn: 3, bad: 0, worst: 'warn', note: 'Biodro nad kolanem', typical: '' }], warnings: [] } },
      workouts: [],
      focus: 's2',
    });
    expect(txt).toContain('180 cm, 82 kg');
    expect(txt).toContain('THE ANALYSIS THIS QUESTION IS ABOUT');
    expect(txt).toContain('score 64/100');
    expect(txt).toContain('Głębokość: warn');
    expect(txt).not.toContain('[id x]'); // samples are not the user's
  });
});
