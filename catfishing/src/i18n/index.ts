import { useSettings, type Language } from '../store/settings';
import { en, type Text } from './en';
import { ms } from './ms';

export const LANGUAGES: readonly (readonly [Language, string])[] = [['en', 'English'], ['ms', 'Bahasa Melayu']];
const TEXT: Record<Language, Text> = { en, ms };
export type { Text };
/** Text in the player's language; components using it redraw when the language changes. */
export const useT = (): Text => TEXT[useSettings((s) => s.language)];
export const text = (): Text => TEXT[useSettings.getState().language];

/** Groups keep a neutral "Group 3" until someone renames them, so the number reads right in either language. */
export const groupLabel = (name: string, t: Text) => { const m = /^Group (\d+)$/.exec(name); return m ? t.results.group(m[1]) : name; };
