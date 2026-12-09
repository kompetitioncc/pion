// Shared bits of the worker: errors with an HTTP status, and the minimal Cloudflare binding types
// this code uses (so the worker needs no extra type packages).

export class HttpError extends Error {
  constructor(public status: number, msg: string) {
    super(msg);
  }
}

export interface D1Result<T> {
  results: T[];
}
export interface D1Stmt {
  bind(...v: unknown[]): D1Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}
export interface D1 {
  prepare(sql: string): D1Stmt;
  batch(s: D1Stmt[]): Promise<unknown[]>;
}
export interface KV {
  get(key: string, type: 'stream'): Promise<ReadableStream | null>;
  get(key: string, type: 'text'): Promise<string | null>;
  getWithMetadata<M>(key: string, type: 'stream'): Promise<{ value: ReadableStream | null; metadata: M | null }>;
  put(key: string, value: string | ArrayBuffer | ReadableStream, opts?: { metadata?: unknown; expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export const newId = () => `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;

export async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Reads a JSON body of at most `max` bytes. */
export async function jsonBody<T>(req: Request, max: number): Promise<T> {
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > max) throw new HttpError(413, 'too large');
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, 'too large');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(400, 'bad json');
  }
}

export const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
export const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
