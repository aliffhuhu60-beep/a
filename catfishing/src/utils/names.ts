import type { Gender, Participant } from '../types';

export const MAX_NAME = 60;
export const MAX_PEOPLE = 200;
let n = 0;
export const newId = () => `p-${Date.now().toString(36)}-${(++n).toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
export const cleanName = (s: string) => s.normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();

const GENDER: Record<string, Gender> = { m: 'male', male: 'male', man: 'male', boy: 'male', lelaki: 'male', l: 'male', f: 'female', female: 'female', woman: 'female', girl: 'female', perempuan: 'female', p: 'female', w: 'female', u: 'unspecified', unspecified: 'unspecified' };

/**
 * One person per line, or a single comma/semicolon separated line. List numbers and bullets are
 * dropped. An optional gender may follow a comma, tab or bar, or stand in brackets: "Aina, F", "Ben (M)".
 */
export function parseNames(text: string): { name: string; gender: Gender }[] {
  const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim());
  const isGender = (s: string) => Object.hasOwn(GENDER, s.trim().toLowerCase());
  let rows = lines;
  if (lines.length === 1) {
    const cells = lines[0].split(/[,;\t]/).filter((c) => c.trim());
    if (cells.length > 2 || (cells.length === 2 && !isGender(cells[1]))) {
      rows = [];
      for (const c of cells) if (isGender(c) && rows.length && !/,/.test(rows.at(-1)!)) rows[rows.length - 1] += `,${c}`; else rows.push(c);
    }
  }
  return rows.flatMap((row) => {
    let s = row.replace(/^\s*(?:\d{1,3}[.)\]]\s*|[-*•–]\s+)/, ''), gender: Gender = 'unspecified';
    const m = s.match(/^(.*?)\s*(?:[,;\t|]\s*([\p{L}]+)|[([]\s*([\p{L}]+)\s*[)\]])\s*$/u), tag = m && (m[2] ?? m[3]);
    if (m && tag && isGender(tag) && m[1].trim()) { s = m[1]; gender = GENDER[tag.toLowerCase()]; }
    const name = cleanName(s.replace(/[,;|]+\s*$/, ''));
    return /[^\s,;|.\-*•–]/u.test(name) ? [{ name, gender }] : [];
  });
}

/** "Aina", "Aina (2)": only for display and export when two people share a name. */
export function displayNames(people: readonly Participant[]): Map<string, string> {
  const count = new Map<string, number>(), seen = new Map<string, number>(), out = new Map<string, string>();
  const key = (s: string) => s.toLocaleLowerCase();
  for (const p of people) count.set(key(p.name), (count.get(key(p.name)) ?? 0) + 1);
  for (const p of people) {
    const k = key(p.name), i = (seen.get(k) ?? 0) + 1;
    seen.set(k, i);
    out.set(p.id, count.get(k)! > 1 ? `${p.name} (${i})` : p.name);
  }
  return out;
}
