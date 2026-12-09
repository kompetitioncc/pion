// An in-memory D1 and KV for tests: node:sqlite behind the D1 calls the worker uses.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { D1, D1Stmt, KV } from '../server/http';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

export function fakeD1(): D1 {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
  const stmt = (sql: string, args: unknown[] = []): D1Stmt => ({
    bind: (...v) => stmt(sql, v),
    first: async <T>() => (db.prepare(sql).get(...(args as never[])) ?? null) as T | null,
    all: async <T>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
    run: async () => db.prepare(sql).run(...(args as never[])),
  });
  return { prepare: (sql) => stmt(sql), batch: async (s) => Promise.all(s.map((x) => x.run())) };
}

export function fakeKV(): KV & { data: Map<string, { v: unknown; m: unknown }> } {
  const data = new Map<string, { v: unknown; m: unknown }>();
  return {
    data,
    async get(key: string) {
      const e = data.get(key);
      return e ? (e.v as never) : null;
    },
    async getWithMetadata<M>(key: string) {
      const e = data.get(key);
      return { value: e ? (new Response(e.v as BodyInit).body as ReadableStream) : null, metadata: (e?.m ?? null) as M };
    },
    async put(key, value, opts) {
      data.set(key, { v: value, m: opts?.metadata ?? null });
    },
    async delete(key) {
      data.delete(key);
    },
  } as KV & { data: Map<string, { v: unknown; m: unknown }> };
}
