// Small preferences in localStorage, each read wrapped so a blocked storage never breaks the app.
import type { ExerciseId, Profile } from '../engine/types';

const K = { profile: 'pion.profile', loads: 'pion.loads', uses: 'pion.uses', onboarded: 'pion.onboarded', voice: 'pion.voice', keepVideo: 'pion.keepVideo' };

function read<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
}
function write(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
  if (k === K.profile || k === K.loads) window.dispatchEvent(new Event('pion:prefs'));
}

export const getProfile = (): Omit<Profile, 'loadKg'> => read(K.profile, { heightCm: 175, massKg: 75 });
export const setProfile = (p: Omit<Profile, 'loadKg'>) => write(K.profile, p);

export const getLoad = (ex: ExerciseId): number => read<Record<string, number>>(K.loads, {})[ex] ?? 0;
export const setLoad = (ex: ExerciseId, kg: number) => write(K.loads, { ...read<Record<string, number>>(K.loads, {}), [ex]: kg });

export const getVoice = () => read(K.voice, true);
/** Keep the original recording on the device, so the report can draw its lines on it later. */
export const getKeepVideo = () => read(K.keepVideo, true);
export const setKeepVideo = (on: boolean) => write(K.keepVideo, on);
export const setVoice = (on: boolean) => write(K.voice, on);

/** Free plan: analyses used in the last 7 days. */
export const FREE_PER_WEEK = 3;
export function usesThisWeek(now = Date.now()): number {
  return read<number[]>(K.uses, []).filter((t) => now - t < 7 * 864e5).length;
}
export function recordUse(now = Date.now()) {
  write(K.uses, [...read<number[]>(K.uses, []).filter((t) => now - t < 7 * 864e5), now]);
}
export function nextFreeAt(now = Date.now()): number | null {
  const u = read<number[]>(K.uses, []).filter((t) => now - t < 7 * 864e5).sort((a, b) => a - b);
  return u.length >= FREE_PER_WEEK ? u[0] + 7 * 864e5 : null;
}

export const isOnboarded = () => read(K.onboarded, false);
export const setOnboarded = () => write(K.onboarded, true);

export function clearPrefs() {
  try {
    Object.values(K).forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}
