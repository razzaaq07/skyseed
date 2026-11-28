# skyseed

[![make.fun - make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/razzaaq07/skyseed/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/razzaaq07/skyseed/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

Skyseed is a voxel sandbox game whose blocks are alive. Plant seeds on soil and they grow stage by stage into climbable stem towers. Gather five Sky Shards, grow a tower to the Sky Crystal, and beat the night frost. WebGL and DOM only, no library, no network; deterministic islands, mining and placing, first-person controls, HUD, win/lose and restart.

## Run it

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

Open <http://localhost:8080> in desktop Chrome. `game/index.html` plays offline: no build step, no
library, no network request.

---

<sub>Entered on [make.fun](https://make.fun/?ref=6s5pk1qd&utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash rewards</sub>

## About the game

A floating island of blocks whose blocks are alive: plant a seed on soil and it sprouts, climbs and
opens into a leafy tower you can climb — grow a tower into the sky, gather five Sky Shards and touch
the Sky Crystal before the night frost arrives.

Its own world, blocks, art, sounds and rules are all original. The twist is the living blocks: seeds
are the main building material, growth is fastest beside water and under open sky, it crawls in
shade, and left unchecked it spreads to block your path until you prune it back with the tool.

### Controls

| Input | Action |
| --- | --- |
| W A S D | Move |
| Mouse | Look |
| Space | Jump, and climb living stems |
| Left click | Mine blocks and prune living ones (a pruned stem gives a seed back) |
| Right click | Place the hotbar's block, or press a seed into soil |
| E | Plant a seed on the soil under the crosshair |
| 1 – 5 | Hotbar: pruning tool, seeds, soil, stone, stem |
| Esc | Pause |
| R | Restart on a new island |

## The rules

- One floating island, generated deterministically from a seed, so the same seed always makes the
  same island, trees, boulders, pond and shard places.
- Collect all **5 Sky Shards** to wake the Sky Crystal; until then it stays sealed and grey.
- Seeds grow a stage at a time into a climbable stem tower with a bulb on top. **Twice as fast
  beside water**, a little faster under open sky, **half speed in shade**, and slower as dusk comes.
- A grown tower scatters sprouts on nearby bare soil, blocking paths until pruned.
- The **night frost** ends the run when the day timer runs out, and stepping off the island edge is
  the other way to lose.
- Shape a tower with soil floors between plants to reach the crystal; the score is
  `shards × 250 + tower height × 20 + blocks grown × 4`.

## Layout

```
game/index.html        the page: HUD, title, pause and end panels, all styles
game/src/config.js     every block, tile, colour and tuning number
game/src/random.js     seeded random, hashes and value noise — the deterministic island
game/src/world.js      island generation: turf, soil, stone, sand, pond, trees, boulders, shards
game/src/growth.js     the twist: seeds, staged growth, water/sky/shade rates, spreading, pruning
game/src/mesher.js     voxel faces into triangles, with baked ambient occlusion
game/src/texture.js    the 16-tile atlas, painted in code
game/src/renderer.js   WebGL2: sky, chunk meshes, water, crystal, particles, selection box
game/src/entities.js   the Sky Crystal, shards, clouds and debris geometry
game/src/player.js     the player's body: walking, jumping, wading, climbing, collision
game/src/audio.js      WebAudio tones for the tool, growth, shards, win and loss
game/src/hud.js        the HUD, toasts and the title, pause and end screens
game/src/game.js       the run: mining, placing, planting, shards, frost, score, restart
game/src/shots.js      the real-game scenes behind ?shot=title|play|crystal|end
game/src/main.js       input, the fixed-step loop and the mode changes
tools/shoot.mjs        captures the four screenshots from headless Chrome
tools/playtest.mjs     drives the real game in Chrome: walk, jump, mine, plant, place, restart
```

`?shot=title|play|crystal|end&seed=4821` stages a screenshot scene; `node tools/shoot.mjs` writes
`screenshots/`, and `node tools/playtest.mjs` checks the play loop end to end.

## Handing it in

`main.ts` (Node 22+) copies `game/` and `screenshots/` to `/output` and writes
`/output/dossier.json` with the kit's `vendor/makefun-game.ts`, kept unchanged:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see [LICENSE](LICENSE). All art, sound, code, names and blocks here are original; the game
loads no external assets and never touches the network while playing.
