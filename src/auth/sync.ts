// Keeps the history on the account: analyses (skeleton, results and stills; videos stay on the device),
// finished workouts, the plan, the profile and the last loads. Runs after sign-in, at start-up and shortly
// after anything changes. Analyses are immutable, so they only need adding and deleting; workouts are merged
// by id; the other values take the newest write.
import { deleteSession, exportSession, importSession, listSessions, setTombstones, tombstones } from '../store/db';
import { authed, currentUser } from './account';

const SEEN = 'pion.sync.seen';
const DIRTY = 'pion.sync.dirty';
const LAST = 'pion.sync.last';

type DataKey = 'workouts' | 'plan' | 'profile' | 'loads';
const LOCAL: Record<DataKey, string> = { workouts: 'pion.workouts', plan: 'pion.plan', profile: 'pion.profile', loads: 'pion.loads' };
const EVENT: Record<DataKey, string> = { workouts: 'pion:workout', plan: 'pion:training', profile: 'pion:prefs', loads: 'pion:prefs' };

const json = <T>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const put = (k: string, v: unknown) => {
  try {
    if (v === null || v === undefined) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* ignore */
  }
};

let applying = false;
/** Called on local changes: marks the value to be sent at the next sync. */
function markDirty(keys: DataKey[]) {
  if (applying || !currentUser()) return;
  put(DIRTY, [...new Set([...json<DataKey[]>(DIRTY, []), ...keys])]);
  schedule();
}

export const lastSynced = (): number | null => json<number | null>(LAST, null);

type Wk = { id: string; endedAt?: number };
/** Workouts from both sides, by id, newest first. */
export function mergeWorkouts(a: Wk[] | null, b: Wk[] | null): Wk[] {
  const m = new Map<string, Wk>();
  for (const w of [...(a ?? []), ...(b ?? [])]) m.set(w.id, w);
  return [...m.values()].sort((x, y) => (y.endedAt ?? 0) - (x.endedAt ?? 0)).slice(0, 100);
}

async function syncData(remote: { k: string; updatedAt: number }[]) {
  const seen = json<Record<string, number>>(SEEN, {});
  const dirty = new Set(json<DataKey[]>(DIRTY, []));
  for (const k of Object.keys(LOCAL) as DataKey[]) {
    const r = remote.find((x) => x.k === k);
    const local = json<unknown>(LOCAL[k], null);
    const newer = r && r.updatedAt > (seen[k] ?? 0);
    let send: unknown = undefined;
    if (k === 'workouts' && (newer || dirty.has(k))) {
      const server = newer ? (await authed<{ v: Wk[] | null }>(`/api/sync/data/${k}`)).v : null;
      const merged = mergeWorkouts(local as Wk[] | null, server);
      apply(k, merged);
      if (dirty.has(k) || merged.length !== (server?.length ?? 0)) send = merged;
    } else if (dirty.has(k) || (!r && local !== null)) send = local;
    else if (newer) apply(k, (await authed<{ v: unknown }>(`/api/sync/data/${k}`)).v);
    if (send !== undefined) {
      const res = await authed<{ updatedAt: number }>(`/api/sync/data/${k}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ v: send }) });
      seen[k] = res.updatedAt;
    } else if (r) seen[k] = Math.max(seen[k] ?? 0, r.updatedAt);
    dirty.delete(k);
  }
  put(SEEN, seen);
  put(DIRTY, [...dirty]);
}

function apply(k: DataKey, v: unknown) {
  applying = true;
  try {
    put(LOCAL[k], v);
    window.dispatchEvent(new Event(EVENT[k]));
  } finally {
    applying = false;
  }
}

async function syncAnalyses(remote: { id: string; deleted: boolean }[]) {
  const gone = tombstones();
  for (const id of gone) await authed(`/api/sync/analysis/${encodeURIComponent(id)}`, { method: 'DELETE' });
  setTombstones([]);
  const local = (await listSessions()).filter((s) => !s.sample);
  const have = new Set(local.map((s) => s.id));
  const there = new Map(remote.map((r) => [r.id, r]));
  let changed = false;
  for (const r of remote) {
    if (r.deleted && have.has(r.id)) {
      await deleteSession(r.id, false);
      changed = true;
    } else if (!r.deleted && !have.has(r.id) && !gone.includes(r.id)) {
      await importSession(await authed<string | object>(`/api/sync/analysis/${encodeURIComponent(r.id)}`));
      changed = true;
    }
  }
  for (const s of local) {
    if (there.has(s.id)) continue;
    const e = await exportSession(s.id);
    if (e) await authed(`/api/sync/analysis/${encodeURIComponent(s.id)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e) });
  }
  if (changed) window.dispatchEvent(new Event('pion:sessions'));
}

let running: Promise<void> | null = null;
let again = false;
/** One full sync. Concurrent calls wait for the running one and then run once more. */
export function syncNow(): Promise<void> {
  if (!currentUser()) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      const st = await authed<{ analyses: { id: string; deleted: boolean }[]; data: { k: string; updatedAt: number }[] }>('/api/sync');
      await syncAnalyses(st.analyses);
      await syncData(st.data);
      put(LAST, Date.now());
      window.dispatchEvent(new Event('pion:synced'));
    } finally {
      running = null;
      if (again) {
        again = false;
        schedule();
      }
    }
  })();
  return running;
}

let timer: ReturnType<typeof setTimeout> | undefined;
function schedule(ms = 3000) {
  clearTimeout(timer);
  timer = setTimeout(() => syncNow().catch(() => {}), ms);
}

/** Starts syncing in the background: now, after local changes, and when the app comes back to the front. */
export function startSync() {
  window.addEventListener('pion:sessions', () => currentUser() && !applying && schedule());
  window.addEventListener('pion:workout', () => markDirty(['workouts']));
  window.addEventListener('pion:training', () => markDirty(['plan']));
  window.addEventListener('pion:prefs', () => markDirty(['profile', 'loads']));
  window.addEventListener('pion:account', () => currentUser() && schedule(100));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && currentUser() && schedule(500));
  if (currentUser()) schedule(500);
}

/** After signing out: forget what was synced, so another account starts clean. */
export function forgetSync() {
  put(SEEN, null);
  put(DIRTY, null);
  put(LAST, null);
}
