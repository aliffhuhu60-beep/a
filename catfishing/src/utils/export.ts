import type { Participant } from '../types';
import type { Group } from '../systems/groups/groups';
import type { Pick } from '../systems/selection/selection';
import { groupLabel, type Text } from '../i18n';
import { displayNames } from './names';

/** Quotes a CSV cell and defuses leading characters a spreadsheet would run as a formula. */
export const csvCell = (v: string | number) => {
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: (string | number)[][]) => `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;

export function picksText(picks: readonly Pick[], people: readonly Participant[], t: Text) {
  const names = displayNames(people);
  return [t.file.picks, ...picks.map((p) => `${p.order}. ${names.get(p.participantId) ?? t.file.removed}`)].join('\n');
}
export function picksCsv(picks: readonly Pick[], people: readonly Participant[], t: Text) {
  const names = displayNames(people), by = new Map(people.map((p) => [p.id, p]));
  return csv([[t.file.order, t.file.name, t.file.gender], ...picks.map((p) => [p.order, names.get(p.participantId) ?? t.file.removed, t.gender[by.get(p.participantId)?.gender ?? 'unspecified']])]);
}
export function groupsText(groups: readonly Group[], people: readonly Participant[], t: Text) {
  const names = displayNames(people);
  return [t.file.groups, ...groups.map((g) => `\n${groupLabel(g.name, t)} (${g.memberIds.length})\n${g.memberIds.map((id) => `- ${names.get(id)}`).join('\n')}`)].join('\n');
}
export function groupsCsv(groups: readonly Group[], people: readonly Participant[], t: Text) {
  const names = displayNames(people), by = new Map(people.map((p) => [p.id, p]));
  return csv([[t.file.group, t.file.name, t.file.gender], ...groups.flatMap((g) => g.memberIds.map((id) => [groupLabel(g.name, t), names.get(id) ?? '', t.gender[by.get(id)?.gender ?? 'unspecified']]))]);
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* insecure origin or refused: use the old way */ }
  const t = document.createElement('textarea');
  t.value = text;
  t.style.cssText = 'position:fixed;opacity:0;left:0;top:0';
  document.body.append(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  t.remove();
  return ok;
}
export function download(name: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` })), a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
