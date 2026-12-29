# Catfishing: The Creek Adventure

*Every fish has a name. Every catch has a story.*

A 3D name picker and group maker for the browser. Each person becomes a fish in a forest creek. Pick a cat (Oyen, Hitam or Puteh) and watch the hunt: the name on the caught fish is the person chosen. The interface is in English and Bahasa Melayu.

**Ringkasan (BM):** Tambah nama peserta, pilih seorang demi seorang atau bentuk kumpulan, pilih kucing, dan tonton pemburuan. Bahasa boleh ditukar di menu utama atau di Tetapan. Untuk menjalankan: `npm install`, kemudian `npm run dev`.

This project lives in its own folder and shares nothing with the other game in this repository.

## Run it

Needs Node 20.19 or newer and a browser with WebGL 2.

```bash
cd catfishing
npm install
npm run dev        # http://localhost:5180
npm run build      # production build in dist/
npm run preview    # serves dist/ at http://localhost:4180
```

`dist/` is a static site with relative paths, so any static host or subfolder works. It must be served over HTTP; opening `index.html` from disk does not work. There are no environment variables, no server and no accounts.

## Published copy

The game is at https://catfishing-creek-adventure.netlify.app. It was uploaded by hand, so a push does not update it. To make that automatic, link the Netlify project to this repository with `catfishing` as the base directory; `netlify.toml` holds the rest. Netlify's free plan adds a "Powered by Netlify" badge; the layout keeps its buttons clear of it.

## How it plays

- **Pick one by one.** Each catch chooses exactly one person. "Nobody is picked twice" removes a person from the creek once picked.
- **Make groups.** Choose the number of groups or the people per group; leftovers are spread evenly. Optional: balance genders, and avoid people who shared a group earlier in this session. Afterwards you can move people, rename groups, shuffle again (it asks first), copy, and export CSV.
- **A miss selects nobody.** The fish escapes and the cat tries another.
- **Fairness.** The winner is drawn first, uniformly, from the browser's cryptographic random source. Misses are then drawn from the other people. The animation only plays the result, and a catch is accepted only if the ID on the fish matches the ID that was drawn. Each cat's character changes how the hunt looks and how often it misses, never the odds of a person.
- **Privacy.** Names stay in the tab's session storage and disappear with the tab. Settings are kept in local storage. The game makes no requests to other sites.

## Project layout

```
src/
  App.tsx, main.tsx            loading, errors, screen switching
  i18n/                        English (en.ts) and Malay (ms.ts); the compiler checks both have every text
  store/                       game state and settings
  systems/selection/           drawing people, no-repeat, catch check (no 3D code)
  systems/groups/              sizes, balancing, earlier team-mates (no 3D code)
  systems/animation/           what the cat does in a turn: timeline, player, director
  systems/audio/               three channels, recorded and generated sound
  components/characters/       cat loading, fur shader, gaze, personalities (catalog.ts)
  components/fish/             species, swimming, name tags
  components/environment/      creek, water, waterfall, splashes
  components/camera/           shots and framing
  components/ui/               screens, dialogs, controls
public/assets/                 models, textures, clips, sounds
asset-manifest.json            source, author, licence and use of every asset file
tools/                         scripts that produced the assets
```

To add a language, copy `src/i18n/ms.ts`, translate it, and add it in `src/i18n/index.ts` and to `Language` in `src/store/settings.ts`.

## Graphics levels

| | Low | Medium | High |
|---|---|---|---|
| Fur layers | 9 | 18 | 30 |
| Fish in view | 9 | 14 | 18 |
| Resolution limit | 1x | 1.35x | 1.75x |
| Effects | none | bloom, grading, vignette | adds ambient occlusion |

Resolution drops automatically when a device falls below about 27 frames per second and recovers when it can. If there are more people than fish in view, the rest wait upstream and everyone keeps the same chance.

## Replacing or adding a cat

Each cat is three files in `public/assets/characters/<id>/`: `<id>.glb`, `coat.webp`, `iris.webp`, plus `portrait.webp` for the selection card. Clips are shared by all cats in `public/assets/animations/cat-clips.glb`.

**Same skeleton (easiest).** Keep the bone names and replace the mesh or textures. The GLB needs:

- skinned meshes named `skin`, `iris` and `cornea`; other meshes (whiskers, claws) keep their own material
- metres, feet at y = 0, facing +Z, about 0.26 m at the shoulder
- a `_FUR` vertex attribute on `skin` (vec4): comb direction in xyz, hair length in metres in w. Without it there is no fur.

**A different skeleton.** Supply your own `cat-clips.glb` with these clip names: `idle sit walk run stalk crouch jump pounce swat catch hold miss fall swim climb shake victory play`. The skeleton needs bones named `neck1`, `neck2` and `head` for the gaze and for carrying a fish. If a gait covers ground at another speed, change `GAIT_SPEED` in `src/components/characters/CatActor.ts`. Contact moments (paw strike, landing, grab) are set in `src/systems/animation/CatPlayer.ts` and `TurnDirector.ts`; adjust them if your clips are timed differently.

**A fourth cat.** Add the files, add the id to `CatId` in `src/types/index.ts`, a profile in `src/components/characters/catalog.ts`, its texts in both files in `src/i18n/`, and a meow in `src/systems/audio/audio.ts`.

Then run `node tools/portraits.mjs <folder>` (with `npm run dev` running) for new portraits and update `asset-manifest.json`. The included cats were built with the scripts in `tools/cat/`; `clips.py` holds every animation as readable poses. `viewer.html?cat=oyen&clip=walk` in development shows a cat on its own.

## Tests

```bash
npm test                        # selection, groups, names, export, languages, store
npm run build && npm run test:e2e
```

### Test hooks

`?test` exposes the stores on `window` and locks the resolution. `?test=film` also stops the clock: `__film.run(seconds)` moves time, which lets slow software rendering test a whole hunt. Neither is active in normal use.

## Credits

The cat model is based on "Cat named Maggie" by ChamberSu1996. The fish are based on models by amalie.kma, somitsu and Usagijin. All are CC BY 4.0 and were changed for this game; the credit is also shown in the game under "Credits and licences" and must stay there. Rocks, plants, textures and light are from Poly Haven (CC0). Recorded sounds are CC0 from Freesound. Fonts: Manrope and Fraunces (SIL OFL 1.1). Links and details are in `asset-manifest.json`.
