// The four screenshot scenes behind ?shot=title|play|crystal|end. Each one is the real game set up by
// its own real functions — seeds planted, growth ticked forward, shards collected through the same
// path a player uses — so every screenshot is a render of Skyseed playing, never a mock-up.
import { GRASS, SOIL, WORLD } from './config.js';

const SHOT_SEED = 4821;

/** Run the real growth simulation for a number of seconds, in full daylight. */
function growFor(game, seconds) {
  for (let t = 0; t < seconds; t += 0.05) game.growth.update(0.05, 1);
}

/** Flatten a small patch to turf, clear above it and plant one seed there. */
function plantAt(game, x, z) {
  const y = game.world.surfaceY(x, z);
  if (y < 1) return null;
  game.world.set(x, y, z, GRASS);
  for (let dy = 1; dy < 14; dy += 1) game.world.set(x, y + dy, z, 0);
  if (!game.growth.plant(x, y, z)) return null;
  return { x, y, z };
}

/** Turn the player to look at a point in the world. */
function faceTo(game, x, y, z) {
  const eye = game.player.eye();
  const dx = x - eye[0];
  const dy = y - eye[1];
  const dz = z - eye[2];
  game.player.yaw = Math.atan2(-dx, -dz);
  game.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}

function collectEveryShard(game) {
  for (const shard of game.shards) game.collect(shard);
}

/** A living tower climbing toward the crystal, segment by segment, with soil floors between. */
function stackTower(game, cx, cz, stopY) {
  let base = game.world.surfaceY(cx, cz);
  game.world.set(cx, base, cz, GRASS);
  for (let dy = 1; dy < 40; dy += 1) game.world.set(cx, base + dy, cz, 0);
  let guard = 0;
  let top = base;
  while (top < stopY && guard < 6) {
    guard += 1;
    if (!game.growth.plant(cx, top, cz)) break;
    const plant = [...game.growth.plants.values()].find((p) => p.x === cx && p.z === cz && p.baseY === top);
    if (!plant) break;
    let inner = 0;
    while (!plant.mature && inner < 5000) {
      game.growth.update(0.05, 1);
      inner += 1;
      if (top + plant.height + 1 >= stopY) break;
    }
    top = top + plant.height + 1;
    if (top >= stopY) break;
    // A soil floor on the bulb, then the next seed takes that floor as its ground.
    game.world.set(cx, top + 1, cz, SOIL);
    top += 1;
  }
  return top;
}

function titleScene(game) {
  game.begin(SHOT_SEED);
  const cx = Math.round(WORLD.x / 2);
  const cz = Math.round(WORLD.z / 2);
  plantAt(game, cx + 3, cz - 3);
  growFor(game, 64);
  plantAt(game, cx + 6, cz + 4);
  growFor(game, 16);
  plantAt(game, cx - 6, cz + 1);
  growFor(game, 30);
  game.seeds = 4;
  game.hud.showTitle(game.seed);
  game.scenic = game.titleCamera();
}

function playScene(game) {
  game.begin(SHOT_SEED);
  game.mode = 'play';
  game.hud.setMode('play');
  const sx = Math.round(game.world.spawn.x);
  const sz = Math.round(game.world.spawn.z);

  // A grown tower with its bulb open, and two younger stems beside it: the twist at a glance.
  plantAt(game, sx - 3, sz - 9);
  growFor(game, 33);
  plantAt(game, sx, sz - 10);
  growFor(game, 8);
  plantAt(game, sx + 3, sz - 9);
  growFor(game, 4);

  // Two shards already gathered, so the goal reads on the HUD.
  game.collect(game.shards[0]);
  game.collect(game.shards[1]);
  game.seeds = 5;
  game.slot = 0;
  game.timeLeft = 150;

  // Two soil blocks placed by hand beside the stems, and a hole dug out of the turf.
  const baseY = game.world.surfaceY(sx + 4, sz - 6) + 1;
  game.world.set(sx + 4, baseY, sz - 6, SOIL);
  game.world.set(sx + 4, baseY + 1, sz - 6, SOIL);
  game.world.set(sx + 5, baseY, sz - 6, 3);
  game.world.set(sx - 3, game.world.surfaceY(sx - 3, sz - 5), sz - 5, 0);

  // One shard still floats to the right of the towers, so the goal reads at a glance.
  const shard = game.shards[4];
  shard.x = sx + 6.5;
  shard.z = sz - 7;
  shard.y = game.world.surfaceY(sx + 6, sz - 7) + 4.2;

  const standY = game.world.spawn.y;
  game.teleport(sx + 0.5, standY, sz + 3.5, 0, 0.1);
  faceTo(game, sx + 0.5, standY + 4.4, sz - 9);
  // Box the soil step the player just placed, the way the crosshair would.
  game.target = { x: sx + 4, y: baseY + 1, z: sz - 6, nx: 0, ny: 1, nz: 0 };
}

function crystalScene(game) {
  game.begin(SHOT_SEED);
  game.mode = 'play';
  game.hud.setMode('play');
  const cx = Math.round(WORLD.x / 2) + 12;
  const cz = Math.round(WORLD.z / 2) + 7;
  collectEveryShard(game);
  const crystal = game.crystal;
  plantAt(game, cx + 3, cz + 3);
  growFor(game, 20);
  const top = stackTower(game, cx, cz, crystal.y - 6);
  // A living bridge out from the tower's top, so the shot holds both the tower and the crystal.
  for (let i = 1; i <= 6; i += 1) game.world.set(cx + i, top, cz, 8);
  game.seeds = 9;
  game.slot = 1;
  game.timeLeft = 96;
  game.teleport(cx + 6.5, top + 1, cz + 0.5, 0, 0.3);
  faceTo(game, crystal.x, crystal.y, crystal.z);
  game.target = game.raycast();
}

function endScene(game) {
  crystalScene(game);
  game.finish('win', 'You grew a living tower into the open sky and touched the Sky Crystal. Seed by seed, the island reached upward.');
  game.timeLeft = 91;
}

/** Set the game to the named scene (title by default) and leave it frozen for the camera. */
export function stageShot(name, game) {
  // Screenshot scenes are held still and silent: no chimes, no toast fading across the frame.
  game.hud.toast = () => {};
  if (name === 'play') playScene(game);
  else if (name === 'crystal') crystalScene(game);
  else if (name === 'end' || name === 'win') endScene(game);
  else titleScene(game);
  game.frozen = true;
  return name;
}
