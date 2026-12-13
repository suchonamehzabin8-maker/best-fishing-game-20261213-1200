# 🏮 Lantern Pier — A Dusk Fishing Day

[![make.fun competition](https://make.fun/badge/best-fishing-game-20261213-1200.svg?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)](https://make.fun/c/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![make.fun rank](https://make.fun/badge/best-fishing-game-20261213-1200/suchonamehzabin8-maker/best-fishing-game-20261213-1200/rank.svg?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)](https://make.fun/c/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![make.fun reward](https://make.fun/badge/best-fishing-game-20261213-1200/suchonamehzabin8-maker/best-fishing-game-20261213-1200/reward.svg?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)](https://make.fun/c/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

A complete, original fishing game for the browser. You are the angler on a
lantern-lit wooden pier at golden hour: cast into glittering water, read the
bobber's nibbles, strike on the **!**, then win the reeling duel by keeping
line tension in the green while the fish surges, runs and thrashes at the
surface. Every catch is counted, weighed, valued and written into your
journal; the day runs dawn to dusk, and what the day was worth is always on
screen.

![Lantern Pier — a Lantern Trout on the line at dusk](screenshots/1-cover.jpg)

## How to play

- **Aim** with the mouse (or arrow keys). The dotted arc previews the cast;
  the ring marks the landing spot. Shallow water bites fast, deep water
  holds the big and the rare.
- **Cast** by holding the mouse button (or Space) to charge the power meter
  and releasing. The 69–87% sweet spot lands exactly on the ring.
- **Strike**: fish circle the bobber and nibble. When it plunges and a **!**
  bursts over the water, click / press Space inside the window to hook.
- **Reel**: hold to reel in, release to let tension fall. Keep the needle in
  the green sweet spot — red snaps the line, slack lets the fish shake free.
  Fish surge; big ones tire slowly; the stamina bar tells you when to press.
- **Catch card**: species, rarity stars, weight, length and market value,
  with a "NEW SPECIES" stamp the first time you land each one.

## What's in the lake

- **13 species** with distinct procedural art, patterns and temperaments —
  Ember Minnow, Dusk Perch, Honey Bream, Lantern Trout, Reed Pike, Velvet
  Catfish, Paper Koi, Moon Eel, Old Sturgeon, Golden Hour Carp, the
  legendary Tidepool Serpent… plus the occasional Old Boot and a Sunken
  Strongbox rattling with coins.
- **A living dusk**: layered sky and hills, a rotating lighthouse beam,
  sun-glitter on the water, cruising fish shadows, lily pads, reeds,
  dragonflies, rising fireflies, paper lanterns with reflections, and a cat
  supervising from the tackle crate.
- **Day structure**: a dawn-to-dusk clock (~7 minutes), pier quests with coin
  rewards, and a dusk summary of what the day was worth.
- **Journal (L)**: every species with counts, best weight and total value,
  plus today's tally against your all-time record.
- **Tackle shop (B)**: spend coins on rod, line, bait and lure upgrades that
  genuinely change cast reach, tension control, bite speed and rare odds.
- **Synthesized sound**: cast whoosh, splashes, nibble plips, bite alarm,
  reel clicks, rod creaks, catch jingles, ambient water, birds and frogs —
  all WebAudio, no audio files. **N** mutes.
- **Persistence**: coins, upgrades, journal and best day survive in
  `localStorage`. Pause **P**/Esc, help **H**, new day **R**.

## Built with

Plain static files — Canvas 2D and vanilla ES modules, no libraries, no
network requests, no external assets or fonts. Every pixel is drawn in code
(`game/src/main.js`, `game/src/fish.js`) and every sound synthesized
(`game/src/audio.js`). Deterministic screenshot staging is available via
`?shot=start|play|catch|log&seed=7`.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Hand-in (copies `game/` + `screenshots/` out and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see [LICENSE](LICENSE).
