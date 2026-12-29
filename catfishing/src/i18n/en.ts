const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const people = (n: number) => plural(n, 'person', 'people');

/** English text. `ms.ts` must have exactly the same shape: the compiler checks it. */
export const en = {
  title: 'Catfishing: The Creek Adventure',
  subtitle: 'The Creek Adventure',
  tagline: 'Every fish has a name. Every catch has a story.',
  language: 'Language',
  people,
  menu: { nav: 'Main menu', start: 'Start game', help: 'How to play', settings: 'Settings', last: 'Last results', credits: 'Credits and licences' },
  common: { close: 'Close', cancel: 'Cancel', settings: 'Settings', mute: 'Mute all sound', unmute: 'Turn sound on', backMenu: 'Back to menu', retry: 'Try again', reload: 'Reload' },
  gender: { male: 'Male', female: 'Female', unspecified: 'Unspecified' },
  genderCount: { male: (n: number) => `${n} male`, female: (n: number) => `${n} female`, unspecified: (n: number) => `${n} unspecified` },
  setup: {
    title: 'Who is in the creek?', people: 'People', how: 'How to add people', one: 'One at a time', many: 'Paste a list', name: 'Name', genderOptional: 'Gender, optional', add: 'Add',
    full: (max: number) => `The creek holds up to ${max} people.`, typeFirst: 'Type a name first.', added: (n: number) => `Added ${people(n)}.`, skipped: (n: number, max: number) => `${n} did not fit: the limit is ${max}.`, noneFound: 'No names found in that text.',
    pasteLabel: 'Paste names, one per line', pasteExample: 'Aina\nBen, M\nChong Wei', pasteHint: 'One name per line, or separated by commas. You can add a gender after a comma: “Ben, M”.', addN: (n: number) => (n ? `Add ${people(n)}` : 'Add people'),
    list: 'People taking part', nameOf: (i: number) => `Name of person ${i}`, genderOf: (name: string) => `Gender of ${name}, optional`, remove: (name: string) => `Remove ${name}`,
    same: 'People who share a name are numbered in the creek.', genderNote: 'Gender is optional and only used to balance groups.', clear: 'Remove everyone', clearTitle: 'Remove everyone?', clearText: (n: number) => `This clears ${n === 1 ? 'the only name' : `all ${n} names`} from the list.`,
    empty: 'No one here yet. Each person you add becomes one fish.',
    game: 'Game', mode: 'Game mode', individual: 'Pick one by one', groups: 'Make groups', individualText: 'The cat catches one fish at a time. Each catch chooses exactly one person.', noRepeat: 'Nobody is picked twice', noRepeatOn: 'A person leaves the creek once picked.', noRepeatOff: 'Everyone stays in the creek, so a name can come up again.',
    groupsText: 'Each catch puts one person in a group. Everyone gets exactly one place.', groupBy: 'Group by', byCount: 'Number of groups', bySize: 'People per group', fewer: (w: string) => `Fewer: ${w}`, more: (w: string) => `More: ${w}`,
    sizes: (n: number, groups: number, sizes: number[]) => (groups ? `${people(n)} in ${plural(groups, 'group')} of ${sizes.join(' or ')}` : 'Add people to see the group sizes'),
    balance: 'Balance genders', balanceOn: 'Spreads each gender as evenly as the numbers allow. Unspecified people are always included.', balanceNone: 'No genders are set yet, so this has no effect. Unspecified people are always included.',
    fresh: 'Avoid earlier team-mates', freshNone: 'When you shuffle or play again, people who already shared a group are kept apart where possible.', freshSome: (n: number) => `Keeps apart people who shared a group in your last ${n === 1 ? 'line-up' : `${n} line-ups`}, where possible.`,
    next: 'Choose a cat', need: (n: number) => `Add at least ${n === 1 ? 'one person' : 'two people'} to continue.`,
  },
  cats: {
    title: 'Who goes fishing?', choose: 'Choose a cat', back: 'Back to people', go: (cat: string) => `Go fishing with ${cat}`, wait: (cat: string) => `${cat} is on the way`,
    oyen: { title: 'The Curious Hunter', text: 'Follows every ripple, tilts his head at all of them, and leaps before he has quite finished thinking.', traits: ['Quick pounces', 'Sometimes clumsy', 'Easily delighted'] },
    hitam: { title: 'The Silent Stalker', text: 'Waits longer than you think possible. Then it is already over.', traits: ['Patient watcher', 'Precise paw swats', 'Rarely gets wet'] },
    puteh: { title: 'The Playful Explorer', text: 'Came to splash. If a fish turns up as well, so much the better.', traits: ['Plays with water', 'Surprise jumps', 'Big fluffy shake'] },
  },
  hud: {
    aFish: 'a fish', fishOf: (name: string) => `${name}’s fish`,
    approach: (c: string, f: string) => `${c} has noticed ${f}`, observe: (c: string, f: string) => `${c} is watching ${f}`, stalk: (c: string) => `${c} is getting ready`, strike: (c: string) => `${c} goes for it`, missed: 'It got away. Nobody is picked.', swim: (c: string) => `${c} went for a swim. No harm done.`, caught: 'Caught one!', idle: (c: string) => `${c} is looking over the creek`,
    placed: (n: number, of: number) => `${n} of ${of} placed`, picked: (n: number, of: number) => `${n} of ${of} picked`, soFar: (n: number) => `${plural(n, 'catch', 'catches')} so far`, progress: 'People picked', inView: (n: number, of: number) => `${n} of ${of} fish in view`,
    pause: 'Pause', showAll: 'Show all groups', showTitle: 'Show all groups now?', showText: 'The groups are already drawn. This skips the remaining catches and shows everyone’s place.', showYes: 'Show groups',
    errorTitle: 'The creek needs a moment', errorCat: (c: string) => `${c} could not be loaded. Check your connection and try again.`, errorRound: 'Something went wrong in the creek. Nobody was picked in this attempt.',
  },
  species: { koi: 'a koi', goldfish: 'a goldfish', silver: 'a silver fish', shubunkin: 'a shubunkin' },
  reveal: { caught: (c: string, f: string) => `${c} caught ${f} named`, joins: (g: string) => `Joins ${g}`, pick: (n: number, of: number) => `Pick ${n} of ${of}`, catch: (n: number) => `Catch ${n}`, next: 'Continue', seeGroups: 'See the groups', seeResults: 'See the results', showGroups: 'Show all groups now', finish: 'Finish here' },
  results: {
    groupsTitle: 'The groups', summary: (n: number, g: number) => `${people(n)} in ${plural(g, 'group')}`, group: (n: number | string) => `Group ${n}`, edit: 'Edit groups', done: 'Done editing', shuffle: 'Shuffle again', final: 'Final results', copy: 'Copy', export: 'Export',
    shuffleTitle: 'Shuffle again?', shuffleText: (g: number, fresh: boolean) => `Everyone is dealt into ${plural(g, 'new group')}, and any changes you made by hand are replaced.${fresh ? ' Earlier team-mates are kept apart where possible.' : ''}`, shuffleYes: 'Shuffle', shuffled: 'New groups drawn',
    copied: 'Copied to the clipboard', copyFailed: 'The browser blocked copying. Use Export instead.', notSaved: 'The file was not saved. Use Copy instead.', saved: 'Saved as a CSV file', nameOf: (g: string) => `Name of ${g}`, move: (p: string) => `Move ${p} to another group`, emptyGroup: 'Empty. Move someone here, or shuffle again.',
    catches: (n: number, cat: string, missed: number) => `${plural(n, 'catch', 'catches')} with ${cat}, ${plural(missed, 'fish', 'fish')} got away`, backGroups: 'Back to groups', everyone: 'Everyone and their group', order: 'In the order they were caught', nobody: 'Nobody was picked in this game.', notPicked: 'Not picked:',
    again: 'Play again', menu: 'Menu', againTitle: 'Play again?', againText: 'A new game starts with the same people and settings. These results will be replaced, so copy or export them first if you need them.', noneTitle: 'No results yet', noneText: 'Play a game and the record will appear here.',
  },
  file: { picks: 'Catfishing: catch record', groups: 'Catfishing: groups', removed: 'Removed', order: 'Order', name: 'Name', gender: 'Gender', group: 'Group', picksFile: 'picks', groupsFile: 'groups' },
  settings: {
    title: 'Settings', sound: 'Sound', muteAll: 'Mute everything', ambience: 'Ambience', music: 'Music', effects: 'Effects', volume: (c: string) => `${c} volume`, on: (c: string) => `Turn on ${c.toLowerCase()}`, off: (c: string) => `Mute ${c.toLowerCase()}`,
    graphics: 'Graphics', low: 'Low', medium: 'Medium', high: 'High', graphicsText: 'Low suits older phones and laptops. High adds denser fur, plants and softer shading.', pace: 'Pace', cinematic: 'Cinematic', brisk: 'Brisk', paceText: 'Brisk shortens the build-up before each catch, which helps with long lists.', labels: 'Name labels on fish', calm: 'Calm camera', calmText: 'Keeps to slow, wide views and skips close-ups and interface motion.',
  },
  help: { title: 'How to play', steps: ['Add the people taking part. Each one becomes a single fish in the creek.', 'Pick people one by one, or sort everyone into groups.', 'Choose your cat. Oyen is quick and clumsy, Hitam waits and rarely misses, Puteh would rather splash.', 'Watch the hunt. The name on the caught fish is the person chosen.'], miss: 'If a fish gets away, nobody is picked and the cat tries another one.', fair: 'Every pick is a fair random draw made before the cat moves. The cat’s character changes how a hunt looks and how often a fish escapes, never who is chosen. Names stay in this browser tab and are not sent anywhere.', esc: 'Press Escape during a game to pause.' },
  credits: { title: 'Credits and licences', intro: 'Models used under Creative Commons Attribution 4.0, changed for this game.', by: 'by', nature: 'Rocks, plants, wood, ground textures and forest light:', sounds: 'Recorded sounds, all CC0 from Freesound:', fonts: 'Typefaces Manrope and Fraunces: SIL Open Font License 1.1.',
    changes: { 'cat-model': 'New skeleton and weights, three body shapes, new coats, eyes and fur.', 'fish-koi': 'Straightened, reduced and textures resized.', 'fish-goldfish': 'Reduced and textures resized.', 'fish-shubunkin': 'Reduced and repainted as a shubunkin.', 'fish-silver': 'Reduced and repainted silver.' } as Record<string, string> },
  pause: { title: 'Paused', resume: 'Resume', groups: 'Show all groups', finish: 'Finish and see results', leave: 'Back to menu', leaveTitle: 'Leave this game?', leaveSome: 'The picks so far stay available under Last results on the menu.', leaveNone: 'Nobody has been picked yet, so there is nothing to keep.', leaveYes: 'Leave' },
  boot: { loading: 'Loading', kinds: { cat: 'Calling the cat', fish: 'Letting the fish in', plants: 'Growing the bank', creek: 'Filling the creek' }, noWebgl: 'This browser cannot show the creek', noWebglText: 'Catfishing needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari, and check that hardware acceleration is turned on.', failed: 'The creek could not be loaded', failedText: 'A file did not arrive. Check your connection and try again.', lost: 'The graphics were interrupted', lostText: 'The browser took the graphics card back. Your names and results are safe. Reload the creek to go on.', broken: 'Something went wrong', brokenText: 'Your names are kept in this tab. Reloading usually fixes it.' },
};
export type Text = typeof en;
