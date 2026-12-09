// Two languages: Polish (source) and English. Strings in the code are written in Polish and passed
// through t() / tf(); the English dictionary (en.ts) maps each Polish string to its translation.
// A string with no entry is shown as written. The language is fixed for the page's lifetime:
// switching saves the choice and reloads, so module-level constants are always in one language.
import EN from './en';

export type Lang = 'pl' | 'en';
const KEY = 'pion.lang';

function detect(): Lang {
  if (typeof window === 'undefined') {
    const p = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
    return p?.env?.SITE_LANG === 'en' ? 'en' : 'pl';
  }
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'pl') {
      localStorage.setItem(KEY, q);
      return q;
    }
    const s = localStorage.getItem(KEY);
    if (s === 'en' || s === 'pl') return s;
  } catch {
    /* storage blocked */
  }
  const nav = (typeof navigator !== 'undefined' && (navigator.languages?.[0] || navigator.language)) || 'pl';
  return nav.toLowerCase().startsWith('pl') ? 'pl' : 'en';
}

export const lang: Lang = detect();
export const LOCALE = lang === 'en' ? 'en-GB' : 'pl-PL';
if (typeof document !== 'undefined') document.documentElement.lang = lang;

export function setLang(l: Lang) {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* ignore */
  }
  location.reload();
}

const dict: Record<string, string> = lang === 'en' ? EN : {};

/** Translate a fixed string. */
export function t(s: string): string {
  return dict[s] ?? s;
}

/** Translate a string with placeholders {0}, {1}… filled with the values, in any order. */
export function tf(s: string, ...v: unknown[]): string {
  return (dict[s] ?? s).replace(/\{(\d+)\}/g, (_, i) => String(v[Number(i)] ?? ''));
}

/** Decimal separator of the current language: "0,52" in Polish, "0.52" in English. */
export function dec(s: string | number): string {
  const x = String(s);
  return lang === 'en' ? x.replace(',', '.') : x.replace('.', ',');
}

/** Short names used at call sites (t is a common local variable name for time). */
export { t as tt, tf as ttf };

/** The decimal separator itself, for `.replace('.', DS)` on a number written with toFixed. */
export const DS = lang === 'en' ? '.' : ',';
