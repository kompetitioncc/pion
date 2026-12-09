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
