import { describe, expect, it } from 'vitest';
import EN from '../src/i18n/en';

describe('English dictionary', () => {
  it('keeps every placeholder of the Polish string', () => {
    for (const [pl, en] of Object.entries(EN)) {
      const ph = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join();
      expect(ph(en), pl).toBe(ph(pl));
    }
  });
  it('keeps leading and trailing spaces, which join sentence fragments', () => {
    for (const [pl, en] of Object.entries(EN)) {
      expect(/^\s/.test(en), pl).toBe(/^\s/.test(pl));
      expect(/\s$/.test(en), pl).toBe(/\s$/.test(pl));
    }
  });
});

describe('English coverage', () => {
  it('has a translation for every literal passed to tt() or ttf()', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const files: string[] = [];
    const walk = (d: string) =>
      readdirSync(d).forEach((f) => {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f) && !p.includes('i18n')) files.push(p);
      });
    walk('src');
    const missing = new Set<string>();
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\btt[f]?\(\s*'((?:[^'\\]|\\.)*)'/g)) {
        const k = m[1].replace(/\\'/g, "'").replace(/\\n/g, '\n');
        if (!(k in EN)) missing.add(k);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
