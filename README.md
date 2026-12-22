# Cinder Circuit — Kart Grand Prix

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/fulede9394/makefun-kart-racer/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/fulede9394/makefun-kart-racer/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

A complete kart racer in the browser: three laps of a sunset coastal
circuit against seven AI rivals, with drifting, item boxes and a
checkered finish line. Original art, names and sounds — everything is
drawn on one canvas and synthesized with WebAudio, no assets, no
network, no build step.

## How to run

Serve the `game/` folder with any static HTTP server and open it in a
desktop browser:

```sh
node serve.ts        # then open http://localhost:8931/
```

Or hand the entry in with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`,
which copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` there.

## How to play

- **W / ↑** accelerate, **S / ↓** brake and reverse
- **A D / ← →** steer
- **Shift / Space** hold through a bend to drift; release for a boost
  (a full drift meter pays out a bigger one)
- **E / mouse click** use the item in your slot
- **P / Esc** pause, **M** mute, **R** restart

You start at the back of an eight-kart grid. Floating item boxes hold
four items, weighted toward whoever is losing: **Turbo Boost** for raw
speed, **Aegis Shield** to block one hit, **Oil Slick** to spin whoever
follows you, and a **Homing Spark** that chases down the kart ahead.
Rivals use the same items on you. Sand and grass drag hard, barriers
bounce you back, and bumping a rival costs you both momentum. The HUD
tracks lap, position, race time, best lap, speed, your item, drift
charge and every racer on the progress strip. First across the line
after lap 3 wins; the results screen shows the full standings.

## Layout

- `game/index.html` — page shell, title / results / pause panels
- `game/style.css` — panel and button styling
- `game/track.js` — circuit segments, scenery, rivals, item definitions
- `game/render.js` — pseudo-3D road renderer, karts, scenery, HUD
- `game/audio.js` — synthesized engine and effects (WebAudio)
- `game/main.js` — race state, input, player/AI driving, items, laps
- `main.ts` — hand-in program (copies the game out, writes the dossier)
- `serve.ts` — dependency-free static server for local play
- `screenshots/` — four real renders of the game
- `shots.json` — the staged scenes those screenshots were taken from
