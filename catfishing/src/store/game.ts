import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Beat } from '../systems/animation/TurnDirector';
import { formGroups, groupCount, isComplete, moveMember, type Group, type GroupRule } from '../systems/groups/groups';
import { confirmCatch, eligible, planRound, type Pick, type RoundPlan } from '../systems/selection/selection';
import { secureRng, shuffle } from '../systems/selection/rng';
import type { CatId, GameMode, Gender, Participant, SpeciesId } from '../types';
import { cleanName, MAX_PEOPLE, newId, parseNames } from '../utils/names';

export type Screen = 'menu' | 'setup' | 'cats' | 'game' | 'groups' | 'results';
export type Overlay = null | 'settings' | 'help' | 'credits' | 'pause';
export type Phase = 'idle' | 'hunt' | 'reveal' | 'error';

/** A run of the game. Holds its own copy of the people, so later edits never change a finished record. */
export interface Session {
  mode: GameMode;
  people: Participant[];
  noRepeat: boolean;
  picks: Pick[];
  misses: number;
  /** Group mode: the full line-up is decided at the start and revealed fish by fish. */
  groups: Group[];
  queue: string[];
  done: boolean;
}
export interface GroupSettings { rule: GroupRule; balance: boolean; freshTeams: boolean }
export const FISH_IN_VIEW = { low: 9, medium: 14, high: 18 } as const;
const MISS_CHANCE: Record<CatId, number> = { oyen: 0.46, hitam: 0.26, puteh: 0.42 };
const SPECIES: SpeciesId[] = ['koi', 'goldfish', 'silver', 'shubunkin'];

export interface GameState {
  screen: Screen;
  overlay: Overlay;
  people: Participant[];
  mode: GameMode;
  noRepeat: boolean;
  groupSettings: GroupSettings;
  cat: CatId;
  session: Session | null;
  /** Earlier line-ups in this browser session, used by "avoid earlier team-mates". */
  history: Group[][];
  phase: Phase;
  plan: RoundPlan | null;
  attempt: number;
  beat: Beat | null;
  target: string | null;
  lastPick: Pick | null;
  error: string | null;
  species: Record<string, SpeciesId>;

  go(screen: Screen): void;
  open(overlay: Overlay): void;
  addPerson(name: string, gender?: Gender): boolean;
  addMany(text: string): { added: number; skipped: number };
  editPerson(id: string, patch: Partial<Editable>): void;
  removePerson(id: string): void;
  clearPeople(): void;
  setMode(mode: GameMode): void;
  setNoRepeat(v: boolean): void;
  setGroupSettings(p: Partial<GroupSettings>): void;
  setCat(cat: CatId): void;
  start(): boolean;
  nextRound(): void;
  onBeat(beat: Beat, id: string): void;
  onMiss(id: string): void;
  onCaught(attempt: number, id: string): void;
  fail(message: string): void;
  retry(): void;
  finish(): void;
  revealRest(): void;
  regroup(): void;
  move(memberId: string, groupId: string): void;
  renameGroup(groupId: string, name: string): void;
  quit(): void;
}
type Editable = Only<Participant, 'name' | 'gender'>;
type Only<T, K extends keyof T> = { [P in K]: T[P] };

export const canStart = (s: Only<GameState, 'people' | 'mode' | 'groupSettings'>) => s.people.length >= (s.mode === 'groups' ? 2 : 1);
export const remaining = (s: Session) => (s.mode === 'groups' ? s.people.filter((p) => !s.picks.some((k) => k.participantId === p.id)) : eligible(s.people, s.picks, s.noRepeat));
export const isOver = (s: Session) => remaining(s).length === 0;
/** The groups as revealed so far (or complete once done). */
export const visibleGroups = (s: Session): Group[] => (s.done ? s.groups : s.groups.map((g) => ({ ...g, memberIds: g.memberIds.filter((id) => s.picks.some((p) => p.participantId === id)) })));

const idle = { phase: 'idle' as Phase, plan: null, attempt: 0, beat: null, target: null, lastPick: null, error: null };

export const useGame = create<GameState>()(persist((set, get) => {
  const lineUp = (people: Participant[], history: Group[][]) => {
    const { rule, balance, freshTeams } = get().groupSettings, groups = formGroups(people, { rule, balance, avoid: freshTeams ? history : [] });
    if (!isComplete(groups, people)) throw new Error('A group line-up lost or repeated someone');
    return groups;
  };
  const planNext = (session: Session, cat: CatId): RoundPlan | null => {
    const ids = remaining(session).map((p) => p.id);
    return planRound(ids, { missChance: MISS_CHANCE[cat], winnerId: session.mode === 'groups' ? session.queue.find((id) => ids.includes(id)) : undefined });
  };
  return {
    screen: 'menu', overlay: null, people: [], mode: 'individual', noRepeat: true,
    groupSettings: { rule: { by: 'count', value: 2 }, balance: false, freshTeams: false },
    cat: 'oyen', session: null, history: [], species: {}, ...idle,

    go: (screen) => set({ screen, overlay: null }),
    open: (overlay) => set({ overlay }),
    addPerson: (raw, gender = 'unspecified') => {
      const name = cleanName(raw);
      if (!name || get().people.length >= MAX_PEOPLE) return false;
      set((s) => ({ people: [...s.people, { id: newId(), name, gender }] }));
      return true;
    },
    addMany: (text) => {
      const all = parseNames(text), room = MAX_PEOPLE - get().people.length, take = all.slice(0, Math.max(0, room));
      if (take.length) set((s) => ({ people: [...s.people, ...take.map((p) => ({ id: newId(), ...p }))] }));
      return { added: take.length, skipped: all.length - take.length };
    },
    editPerson: (id, patch) => set((s) => ({
      people: s.people.map((p) => {
        if (p.id !== id) return p;
        const name = patch.name === undefined ? p.name : cleanName(patch.name) || p.name;
        return { ...p, name, gender: patch.gender ?? p.gender };
      }),
    })),
    removePerson: (id) => set((s) => ({ people: s.people.filter((p) => p.id !== id) })),
    clearPeople: () => set({ people: [] }),
    setMode: (mode) => set({ mode }),
    setNoRepeat: (noRepeat) => set({ noRepeat }),
    setGroupSettings: (p) => set((s) => ({ groupSettings: { ...s.groupSettings, ...p } })),
    setCat: (cat) => set({ cat }),

    start: () => {
      const s = get();
      if (!canStart(s)) return false;
      const people = s.people.map((p) => ({ ...p })), groups = s.mode === 'groups' ? lineUp(people, s.history) : [];
      const species = Object.fromEntries(people.map((p) => [p.id, SPECIES[Math.floor(Math.random() * SPECIES.length)]]));
      const session: Session = { mode: s.mode, people, noRepeat: s.mode === 'groups' || s.noRepeat, picks: [], misses: 0, groups, queue: s.mode === 'groups' ? shuffle(people.map((p) => p.id), secureRng) : [], done: false };
      set({ ...idle, session, species, screen: 'game', overlay: null, plan: planNext(session, s.cat), phase: 'hunt' });
      return true;
    },
    nextRound: () => {
      const { session, cat } = get();
      if (!session || session.done) return;
      const plan = planNext(session, cat);
      if (plan) set({ ...idle, plan, phase: 'hunt' });
      else get().finish();
    },
    onBeat: (beat, id) => set((s) => ({ beat, target: beat === 'missed' || beat === 'swim' ? null : id || s.target, phase: beat === 'reveal' ? 'reveal' : s.phase })),
    // A miss selects nobody: it only moves on to the next planned attempt.
    onMiss: (id) => set((s) => {
      if (!s.plan || !s.session || s.plan.attempts[s.attempt]?.participantId !== id || s.plan.attempts[s.attempt].outcome !== 'miss') return s;
      return { attempt: s.attempt + 1, target: null, session: { ...s.session, misses: s.session.misses + 1 } };
    }),
    onCaught: (attempt, id) => {
      const { plan, session } = get();
      if (!plan || !session) throw new Error('No round is running');
      const participantId = confirmCatch(plan, attempt, id);
      if (!remaining(session).some((p) => p.id === participantId)) throw new Error('This participant is no longer eligible');
      const pick: Pick = { order: session.picks.length + 1, participantId };
      set({ session: { ...session, picks: [...session.picks, pick] }, lastPick: pick });
    },
    fail: (error) => set({ phase: 'error', error }),
    // Replays the same decision if the catch was not recorded yet, so an error cannot change the odds.
    retry: () => set((s) => (s.plan && !s.lastPick ? { ...idle, plan: { ...s.plan, id: `${s.plan.id}+` }, phase: 'hunt' as Phase } : s)),
    finish: () => {
      const { session, history } = get();
      if (!session) return;
      const complete = session.mode === 'groups';
      const picks = complete ? [...session.picks, ...session.queue.filter((id) => !session.picks.some((p) => p.participantId === id)).map((participantId, i) => ({ order: session.picks.length + 1 + i, participantId }))] : session.picks;
      set({ ...idle, session: { ...session, picks, done: true }, screen: complete ? 'groups' : 'results', overlay: null, history: complete && !session.done ? [...history, session.groups].slice(-12) : history });
    },
    revealRest: () => get().finish(),
    regroup: () => {
      const { session, history } = get();
      if (!session || session.mode !== 'groups') return;
      const { rule, balance } = get().groupSettings, count = session.groups.length;
      const groups = formGroups(session.people, { rule: groupCount(session.people.length, rule) === count ? rule : { by: 'count', value: count }, balance, avoid: get().groupSettings.freshTeams ? history : [] });
      if (!isComplete(groups, session.people)) return;
      const named = groups.map((g, i) => ({ ...g, name: session.groups[i]?.name ?? g.name }));
      set({ session: { ...session, groups: named }, history: [...history, named].slice(-12) });
    },
    move: (memberId, groupId) => set((s) => (s.session ? { session: { ...s.session, groups: moveMember(s.session.groups, memberId, groupId) } } : s)),
    renameGroup: (groupId, raw) => set((s) => {
      const name = cleanName(raw).slice(0, 40);
      return s.session && name ? { session: { ...s.session, groups: s.session.groups.map((g) => (g.id === groupId ? { ...g, name } : g)) } } : s;
    }),
    quit: () => {
      const { session } = get();
      set({ ...idle, screen: 'menu', overlay: null, session: session && (session.done || session.picks.length) ? { ...session, done: session.done || session.mode === 'individual' } : null });
    },
  };
}, {
  name: 'catfishing-session', version: 1, storage: createJSONStorage(() => sessionStorage),
  partialize: (s) => ({ people: s.people, mode: s.mode, noRepeat: s.noRepeat, groupSettings: s.groupSettings, cat: s.cat, session: s.session, history: s.history, species: s.species }),
}));
