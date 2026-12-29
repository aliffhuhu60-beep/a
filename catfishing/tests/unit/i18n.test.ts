import { describe, expect, it } from 'vitest';
import { groupLabel } from '../../src/i18n';
import { en } from '../../src/i18n/en';
import { ms } from '../../src/i18n/ms';
import { groupsCsv, groupsText, picksCsv } from '../../src/utils/export';

type Node = string | string[] | ((...a: never[]) => string) | { [k: string]: Node };
/** Calls every text function with sample values so an empty or broken line cannot hide. */
const flat = (o: Node, path = ''): [string, string][] =>
  typeof o === 'string' ? [[path, o]] : Array.isArray(o) ? o.map((s, i) => [`${path}.${i}`, s]) : typeof o === 'function' ? [[path, (o as (...a: unknown[]) => string)(...(path === '.setup.sizes' ? [5, 2, [3, 2]] : [3, 2, 1]).map((x) => (/On$|settings\.(volume|on|off)/.test(path) ? 'X' : x)))]] : Object.entries(o).flatMap(([k, v]) => flat(v, `${path}.${k}`));

describe('two languages', () => {
  const a = flat(en as unknown as Node), b = new Map(flat(ms as unknown as Node));
  it('has every text in both', () => { expect([...b.keys()].sort()).toEqual(a.map(([k]) => k).sort()); for (const [k, v] of [...a, ...b]) expect(v.trim(), k).not.toBe(''); });
  it('leaves nothing untranslated by accident', () => {
    const same = a.filter(([k, v]) => b.get(k) === v).map(([k]) => k);
    expect(same).toEqual(['.results.menu']);
  });
  it('names groups in either language but keeps custom names', () => { expect(groupLabel('Group 3', ms)).toBe('Kumpulan 3'); expect(groupLabel('Group 3', en)).toBe('Group 3'); expect(groupLabel('Memerang', en)).toBe('Memerang'); });
  it('exports in Malay', () => {
    const P = [{ id: 'a', name: 'Aina', gender: 'female' as const }], g = [{ id: 'g', name: 'Group 1', memberIds: ['a'] }];
    expect(groupsCsv(g, P, ms)).toBe('\uFEFFKumpulan,Nama,Jantina\r\nKumpulan 1,Aina,Perempuan\r\n');
    expect(groupsText(g, P, ms)).toContain('Kumpulan 1 (1)\n- Aina');
    expect(picksCsv([{ order: 1, participantId: 'a' }], P, ms)).toContain('Turutan,Nama,Jantina\r\n1,Aina,Perempuan');
  });
});
