import { en } from '../../src/i18n/en';
import { ms } from '../../src/i18n/ms';
import { describe, expect, it } from 'vitest';
import { csvCell, groupsCsv, groupsText, picksCsv, picksText } from '../../src/utils/export';
import { displayNames, parseNames } from '../../src/utils/names';
import type { Participant } from '../../src/types';

const names = (t: string) => parseNames(t).map((p) => p.name);
describe('parseNames', () => {
  it('reads lines, numbering, bullets and blank lines', () => expect(names('1. Aina\n\n2) Ben \n- Chong Wei\r\n• Devi')).toEqual(['Aina', 'Ben', 'Chong Wei', 'Devi']));
  it('reads one comma separated line', () => { expect(names('Aina, Ben; Chong')).toEqual(['Aina', 'Ben', 'Chong']); expect(names('Aina, Ben')).toEqual(['Aina', 'Ben']); });
  it('reads genders', () => {
    expect(parseNames('Aina, F\nBen (M)\nChong\tlelaki\nDevi')).toEqual([{ name: 'Aina', gender: 'female' }, { name: 'Ben', gender: 'male' }, { name: 'Chong', gender: 'male' }, { name: 'Devi', gender: 'unspecified' }]);
    expect(parseNames('Aina, F')).toEqual([{ name: 'Aina', gender: 'female' }]);
  });
  it('keeps names that only look like something else', () => { expect(names("O'Brien-Smith Jr.\nM\nNur 'Ain binti Abdullah\n李小龍")).toEqual(["O'Brien-Smith Jr.", 'M', "Nur 'Ain binti Abdullah", '李小龍']); expect(names('constructor, toString, x')).toEqual(['constructor', 'toString', 'x']); });
  it('returns nothing for nothing', () => expect(names(' \n , ; \n')).toEqual([]));
});
const P: Participant[] = [{ id: 'a', name: 'Aina', gender: 'female' }, { id: 'b', name: 'aina', gender: 'unspecified' }, { id: 'c', name: '=1+1, "x"', gender: 'male' }];
describe('display and export', () => {
  it('tells namesakes apart', () => expect([...displayNames(P).values()]).toEqual(['Aina (1)', 'aina (2)', '=1+1, "x"']));
  it('escapes CSV and formulas', () => { expect(csvCell('=1+1, "x"')).toBe('"\'=1+1, ""x"""'); expect(csvCell('Ben')).toBe('Ben'); });
  it('writes picks and groups', () => {
    const picks = [{ order: 1, participantId: 'b' }];
    expect(picksText(picks, P, en)).toContain('1. aina (2)');
    expect(picksCsv(picks, P, en)).toContain('1,aina (2),Unspecified');
    const g = [{ id: 'g', name: 'Group 1', memberIds: ['a', 'c'] }];
    expect(groupsText(g, P, en)).toContain('Group 1 (2)\n- Aina (1)');
    expect(groupsCsv(g, P, en).split('\r\n')).toHaveLength(4);
  });
});
