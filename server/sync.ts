// History on the account: analyses (the summary in D1, the full analysis without video in the file store)
// and small JSON values (workouts, plan, profile). Last write wins; the app merges what needs merging.
//
//   GET    /api/sync                     → {analyses: [{id, updatedAt, deleted}], data: [{k, updatedAt}], now}
//   PUT    /api/sync/analysis/:id        {createdAt, exercise, meta, blob}
//   GET    /api/sync/analysis/:id        → the blob
//   DELETE /api/sync/analysis/:id        marks it deleted (other devices remove it on their next sync)
//   GET    /api/sync/data/:k             → {v, updatedAt}
//   PUT    /api/sync/data/:k             {v}

import { HttpError, jsonBody, str, type D1, type KV } from './http';

export interface SyncEnv {
  DB?: D1;
  FILES?: KV;
}

const KEYS = new Set(['workouts', 'plan', 'profile', 'loads']);
const ID = /^[\w-]{1,40}$/;

export async function syncRoute(req: Request, env: SyncEnv, p: string, uid: string | null): Promise<unknown> {
  if (!p.startsWith('/api/sync')) return undefined;
  if (!uid) throw new HttpError(401, 'Zaloguj się.');
  if (!env.DB || !env.FILES) throw new HttpError(503, 'Konta nie są skonfigurowane.');
  const d = env.DB;
  const files = env.FILES;

  if (p === '/api/sync' && req.method === 'GET') {
    const a = (await d.prepare('SELECT id, updated_at, deleted FROM analyses WHERE user_id = ?').bind(uid).all<{ id: string; updated_at: number; deleted: number }>()).results;
    const k = (await d.prepare('SELECT k, updated_at FROM user_data WHERE user_id = ?').bind(uid).all<{ k: string; updated_at: number }>()).results;
    return { analyses: a.map((r) => ({ id: r.id, updatedAt: r.updated_at, deleted: !!r.deleted })), data: k.map((r) => ({ k: r.k, updatedAt: r.updated_at })), now: Date.now() };
  }

  const am = p.match(/^\/api\/sync\/analysis\/([^/]+)$/);
  if (am) {
    const id = am[1];
    if (!ID.test(id)) throw new HttpError(400, 'id');
    const key = `u/${uid}/s/${id}`;
    if (req.method === 'PUT') {
      const b = await jsonBody<{ createdAt?: number; exercise?: string; meta?: unknown; blob?: string }>(req, 12 * 1024 * 1024);
      const exercise = str(b.exercise, 30);
      if (!/^[a-z]+$/.test(exercise) || typeof b.blob !== 'string' || !Number.isFinite(b.createdAt)) throw new HttpError(400, 'analysis');
      const gone = await d.prepare('SELECT deleted FROM analyses WHERE user_id = ? AND id = ?').bind(uid, id).first<{ deleted: number }>();
      if (gone?.deleted) return { ok: true, deleted: true };
      await files.put(key, b.blob);
      await d
        .prepare('INSERT INTO analyses (user_id, id, created_at, exercise, data, deleted, updated_at) VALUES (?,?,?,?,?,0,?) ON CONFLICT(user_id, id) DO UPDATE SET data = excluded.data, exercise = excluded.exercise, updated_at = excluded.updated_at')
        .bind(uid, id, b.createdAt, exercise, JSON.stringify(b.meta ?? {}).slice(0, 100000), Date.now())
        .run();
      return { ok: true };
    }
    if (req.method === 'GET') {
      const v = await files.get(key, 'text');
      if (v === null) throw new HttpError(404, 'not found');
      return new Response(v, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    }
    if (req.method === 'DELETE') {
      await files.delete(key);
      await d
        .prepare("INSERT INTO analyses (user_id, id, created_at, exercise, data, deleted, updated_at) VALUES (?,?,?,'',?,1,?) ON CONFLICT(user_id, id) DO UPDATE SET deleted = 1, data = '{}', updated_at = excluded.updated_at")
        .bind(uid, id, Date.now(), '{}', Date.now())
        .run();
      return { ok: true };
    }
  }

  const dm = p.match(/^\/api\/sync\/data\/([a-z]+)$/);
  if (dm) {
    if (!KEYS.has(dm[1])) throw new HttpError(400, 'key');
    if (req.method === 'GET') {
      const r = await d.prepare('SELECT v, updated_at FROM user_data WHERE user_id = ? AND k = ?').bind(uid, dm[1]).first<{ v: string; updated_at: number }>();
      return r ? { v: JSON.parse(r.v), updatedAt: r.updated_at } : { v: null, updatedAt: 0 };
    }
    if (req.method === 'PUT') {
      const b = await jsonBody<{ v?: unknown }>(req, 1024 * 1024);
      const now = Date.now();
      await d
        .prepare('INSERT INTO user_data (user_id, k, v, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id, k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at')
        .bind(uid, dm[1], JSON.stringify(b.v ?? null), now)
        .run();
      return { ok: true, updatedAt: now };
    }
  }
  throw new HttpError(404, 'not found');
}
