// The run itself: one island, its living growth, a player, five Sky Shards and the Sky Crystal.
// This file owns the rules — mining, placing, planting, collecting, climbing to the crystal, the
// frost countdown and the score — and nothing about drawing or the DOM beyond calling the HUD.
import {
  AIR,
  AMBER,
  BLOCKS,
  DAY_LENGTH,
  GROWTH,
  PLAYER,
  SCORE,
  SEED_CAP,
  SEEDS_START,
  SHARDS,
  SKY,
  SLOTS,
  STEM,
  WORLD,
} from './config.js';
import { Growth } from './growth.js';
import { clamp, lerp } from './math.js';
import { Player } from './player.js';
import { World } from './world.js';

/** "#a6e04e" to a 0..1 rgb triple, for particle colours. */
function hexColor(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const SUN_DIR = [0.36, 0.63, -0.69];
const SUN_LEN = Math.hypot(...SUN_DIR);

export class Game {
  constructor(canvas, hud, sound) {
    this.canvas = canvas;
    this.hud = hud;
    this.sound = sound;
    this.mode = 'title';
    this.seed = 4821;
    this.animTime = 0;
    this.lastDt = 1 / 60;
    this.slot = 1;
    this.particles = [];
    this.target = null;
    this.scenic = null;
    this.spreadWarned = 0;
    this.crystalWarned = 0;
    this.onModeChange = null;
    this.world = null;
    this.growth = null;
    this.player = null;
    this.shards = [];
    this.crystal = { x: 32, y: 40, z: 32 };
    this.timeLeft = DAY_LENGTH;
    this.seeds = SEEDS_START;
    this.frost = 0;
    this.sky = { top: SKY.dayTop, horizon: SKY.dayHorizon, sunDir: [0.36, 0.63, -0.69], sun: SKY.sun };
  }

  /** Generate a fresh island from a seed and stand the player on it. */
  load(seed) {
    this.seed = seed >>> 0;
    this.world = new World(this.seed);
    this.growth = new Growth(this.world);
    this.player = new Player(this.world.spawn);
    this.player.yaw = 0;
    this.player.pitch = 0.02;
    this.crystal = this.world.crystal;
    this.shards = this.world.shardSpots.map((spot, i) => ({ ...spot, collected: false, index: i }));
    this.timeLeft = DAY_LENGTH;
    this.seeds = SEEDS_START;
    this.slot = 1;
    this.frost = 0;
    this.particles = [];
    this.target = null;
    this.spreadWarned = 0;
    this.crystalWarned = 0;
    this.growth.onEvent = (event) => this.growthEvent(event);
    this.hud.select(this.slot);
  }

  /** Begin a run in the given mode. Start the title's camera far out over the island. */
  begin(seed = this.seed) {
    this.load(seed);
    this.mode = 'title';
    this.scenic = this.titleCamera();
    this.hud.showTitle(this.seed);
  }

  /** Leave the title screen and take control. */
  play() {
    this.mode = 'play';
    this.scenic = null;
    this.sound.wake();
    this.hud.setMode('play');
    this.emitMode();
  }

  restart(seed) {
    const next = seed === undefined ? (Math.random() * 0xffffff) | 0 : seed >>> 0;
    this.begin(next);
    this.mode = 'title';
    this.scenic = this.titleCamera();
    this.hud.showTitle(this.seed);
    this.emitMode();
  }

  emitMode() {
    if (this.onModeChange) this.onModeChange(this.mode);
  }

  /** A wide view from outside the island, framed so the title panel does not cover the crystal. */
  titleCamera() {
    const w = this.world;
    const eye = [WORLD.x / 2 + 30, 32, WORLD.z / 2 + 38];
    const yawTo = Math.atan2(-(WORLD.x / 2 - eye[0]), -(WORLD.z / 2 - eye[2]));
    return { eye, yaw: yawTo + 0.3, pitch: -0.06, fov: 1.15 };
  }

  camera() {
    if (this.scenic) return this.scenic;
    return { eye: this.player.eye(), yaw: this.player.yaw, pitch: this.player.pitch, fov: 1.22 };
  }

  shardsCollected() {
    let n = 0;
    for (const shard of this.shards) if (shard.collected) n += 1;
    return n;
  }

  tally() {
    const shards = this.shardsCollected();
    const tower = this.growth.tallest();
    const grown = this.growth.grown;
    return {
      shards,
      tower,
      grown,
      shardPoints: shards * SCORE.shard,
      towerPoints: tower * SCORE.height,
      grownPoints: grown * SCORE.block,
      total: shards * SCORE.shard + tower * SCORE.height + grown * SCORE.block,
    };
  }

  score() {
    return this.tally().total;
  }

  /** How bright the island is, 1 in full day down to 0.55 just before the frost. */
  daylight() {
    return Math.min(1, this.timeLeft / (DAY_LENGTH * 0.3)) * 0.45 + 0.55;
  }

  updateSky() {
    const fade = clamp((1 - this.daylight()) / 0.45, 0, 1);
    const chilled = this.frost * 0.85;
    // Sky top and horizon, first from day to dusk, then the frost's pale blue creeping in.
    const top = [0, 0, 0];
    const horizon = [0, 0, 0];
    for (let i = 0; i < 3; i += 1) {
      top[i] = lerp(lerp(SKY.dayTop[i], SKY.duskTop[i], fade), SKY.frostTop[i], chilled);
      horizon[i] = lerp(lerp(SKY.dayHorizon[i], SKY.duskHorizon[i], fade), SKY.frostHorizon[i], chilled);
    }
    this.sky = {
      top,
      horizon,
      sunDir: [SUN_DIR[0] / SUN_LEN, SUN_DIR[1] / SUN_LEN, SUN_DIR[2] / SUN_LEN],
      sun: [lerp(SKY.sun[0], 1, fade * 0.1), lerp(SKY.sun[1], 0.6, fade * 0.6), lerp(SKY.sun[2], 0.4, fade * 0.7)],
    };
  }

  /** Step the whole run: clock, player, living blocks, shards, dew and debris. */
  update(dt, input) {
    this.lastDt = dt;
    this.animTime += dt;
    if (this.mode !== 'play') {
      this.updateSky();
      return;
    }
    this.timeLeft -= dt;
    this.frost = clamp((24 - this.timeLeft) / 24, 0, 1) * 0.9;
    this.updateSky();
    this.player.update(dt, input, this.world);
    this.growth.update(dt, this.daylight());
    this.target = this.raycast();
    this.collectShards();
    this.updateParticles(dt);
    this.checkEnd();
    this.warnCrystal();
    if (this.spreadWarned > 0) this.spreadWarned -= dt;
    if (this.crystalWarned > 0) this.crystalWarned -= dt;
  }

  checkEnd() {
    if (this.mode !== 'play') return;
    if (this.player.y < -14) {
      this.finish('fall', 'You stepped off the island and the sky took you. The seed of a new island is already drifting.');
      return;
    }
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.finish('frost', `Night frost reached the island with ${this.shardsCollected()} of ${SHARDS} shards. The living blocks slept, and your tower with them.`);
      return;
    }
    const eye = this.player.eye();
    if (this.shardsCollected() >= SHARDS) {
      const dx = eye[0] - this.crystal.x;
      const dy = eye[1] - this.crystal.y;
      const dz = eye[2] - this.crystal.z;
      if (Math.hypot(dx, dy, dz) < 2.9) {
        this.finish('win', 'You grew a living tower into the open sky and touched the Sky Crystal. Seed by seed, the island reached upward.');
      }
    }
  }

  /** `reason` is the win, or how the run ended: 'frost' or 'fall'. */
  finish(reason, why) {
    this.mode = reason === 'win' ? 'win' : 'lose';
    this.scenic = null;
    if (reason === 'win') this.sound.win();
    else this.sound.lose();
    this.hud.showEnd(reason, this, why);
    this.emitMode();
  }

  collectShards() {
    const px = this.player.x;
    const py = this.player.y + 0.9;
    const pz = this.player.z;
    for (const shard of this.shards) {
      if (shard.collected) continue;
      if (Math.hypot(shard.x - px, shard.y - py, shard.z - pz) > 1.8) continue;
      this.collect(shard);
    }
  }

  /** Take a shard: seeds, score, a burst of amber and the crystal's seal breaking on the fifth. */
  collect(shard) {
    if (shard.collected) return;
    shard.collected = true;
    this.seeds = Math.min(SEED_CAP, this.seeds + 2);
    this.sound.shard();
    const n = this.shardsCollected();
    for (let i = 0; i < 14; i += 1) this.spawnParticle(shard.x, shard.y, shard.z, AMBER, 1.2);
    if (n >= SHARDS) {
      this.sound.seal();
      this.hud.toast('All five shards! The Sky Crystal wakes — grow a tower to it.');
    } else {
      this.hud.toast(`Sky Shard ${n} of ${SHARDS} — +2 seeds`);
    }
  }

  warnCrystal() {
    if (this.shardsCollected() >= SHARDS || this.crystalWarned > 0) return;
    const eye = this.player.eye();
    const d = Math.hypot(eye[0] - this.crystal.x, eye[1] - this.crystal.y, eye[2] - this.crystal.z);
    if (d > 9) return;
    this.crystalWarned = 6;
    this.hud.toast(`The crystal is sealed — ${SHARDS - this.shardsCollected()} shards still out there.`);
  }

  /** Walk the voxel grid along the view ray; the first breakable solid hit is the target. */
  raycast() {
    const eye = this.player.eye();
    const dir = this.player.forward();
    let x = Math.floor(eye[0]);
    let y = Math.floor(eye[1]);
    let z = Math.floor(eye[2]);
    const stepX = dir[0] >= 0 ? 1 : -1;
    const stepY = dir[1] >= 0 ? 1 : -1;
    const stepZ = dir[2] >= 0 ? 1 : -1;
    const tDeltaX = dir[0] === 0 ? Infinity : Math.abs(1 / dir[0]);
    const tDeltaY = dir[1] === 0 ? Infinity : Math.abs(1 / dir[1]);
    const tDeltaZ = dir[2] === 0 ? Infinity : Math.abs(1 / dir[2]);
    let tMaxX = dir[0] === 0 ? Infinity : ((stepX > 0 ? x + 1 - eye[0] : eye[0] - x) / Math.abs(dir[0]));
    let tMaxY = dir[1] === 0 ? Infinity : ((stepY > 0 ? y + 1 - eye[1] : eye[1] - y) / Math.abs(dir[1]));
    let tMaxZ = dir[2] === 0 ? Infinity : ((stepZ > 0 ? z + 1 - eye[2] : eye[2] - z) / Math.abs(dir[2]));
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let i = 0; i < 128; i += 1) {
      const id = this.world.get(x, y, z);
      if (id !== AIR && BLOCKS[id].solid && BLOCKS[id].breakable) return { x, y, z, nx, ny, nz, id };
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        if (tMaxX > PLAYER.reach) break;
        x += stepX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        if (tMaxY > PLAYER.reach) break;
        y += stepY;
        tMaxY += tDeltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
        if (y > WORLD.y) break;
      } else {
        if (tMaxZ > PLAYER.reach) break;
        z += stepZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    }
    return null;
  }

  /** Left click with the tool: break a block, prune a living one, and gather a seed from it. */
  mine() {
    if (this.mode !== 'play' || !this.target) return false;
    const { x, y, z } = this.target;
    const id = this.world.get(x, y, z);
    if (!BLOCKS[id].breakable) return false;
    const living = Boolean(BLOCKS[id].grows);
    const color = hexColor(BLOCKS[id].swatch);
    this.world.set(x, y, z, AIR);
    this.spawnDebris(x + 0.5, y + 0.5, z + 0.5, color, living ? 8 : 5);
    if (living) {
      this.growth.prune(x, y, z);
      this.seeds = Math.min(SEED_CAP, this.seeds + 1);
      this.sound.prune();
      this.hud.toast('Pruned living block — +1 seed');
    } else {
      this.sound.mine();
    }
    this.target = this.raycast();
    return true;
  }

  /** Right click: place the hotbar's block, or press a seed into the soil under the crosshair. */
  place() {
    if (this.mode !== 'play') return false;
    const slot = SLOTS[this.slot];
    if (slot.kind === 'seed') return this.plantAtTarget();
    if (slot.kind !== 'block' || !this.target) return false;
    const x = this.target.x + this.target.nx;
    const y = this.target.y + this.target.ny;
    const z = this.target.z + this.target.nz;
    if (!this.world.inside(x, y, z)) return false;
    if (this.world.get(x, y, z) !== AIR) return false;
    if (this.hitsPlayer(x, y, z)) return false;
    this.world.set(x, y, z, slot.block);
    this.spawnDebris(x + 0.5, y + 0.5, z + 0.5, hexColor(BLOCKS[slot.block].swatch), 4);
    this.sound.place();
    this.target = this.raycast();
    return true;
  }

  /** Plant a seed on the soil or turf block under the crosshair. */
  plantAtTarget() {
    if (this.mode !== 'play' || !this.target) return false;
    if (this.seeds <= 0) {
      this.hud.toast('No seeds left — prune a grown stem to gather more.');
      return false;
    }
    const { x, y, z } = this.target;
    const ground = this.world.get(x, y, z);
    if (ground !== 2 && ground !== 1) {
      this.hud.toast('Seeds only take root in turf or soil.');
      return false;
    }
    if (!this.growth.plant(x, y, z)) {
      this.hud.toast('That ground already holds a living seed.');
      return false;
    }
    this.seeds -= 1;
    this.sound.plant();
    this.spawnDebris(x + 0.5, y + 1.05, z + 0.5, [0.72, 0.92, 0.4], 5);
    this.target = this.raycast();
    return true;
  }

  /** Would a block placed here stand inside the player's body? */
  hitsPlayer(x, y, z) {
    const h = PLAYER.half;
    return (
      this.player.x + h > x + 0.02 && this.player.x - h < x + 0.98 &&
      this.player.y + PLAYER.height > y + 0.02 && this.player.y < y + 0.98 &&
      this.player.z + h > z + 0.02 && this.player.z - h < z + 0.98
    );
  }

  spawnParticle(x, y, z, color, force = 1) {
    if (this.particles.length > 90) this.particles.shift();
    this.particles.push({
      x,
      y,
      z,
      vx: (Math.random() - 0.5) * 2.4 * force,
      vy: (0.4 + Math.random() * 1.5) * force,
      vz: (Math.random() - 0.5) * 2.4 * force,
      life: 0.55 + Math.random() * 0.6,
      size: 0.07 + Math.random() * 0.07,
      spin: Math.random() * 6.28,
      color,
    });
  }

  spawnDebris(x, y, z, color, count) {
    for (let i = 0; i < count; i += 1) this.spawnParticle(x, y, z, color, 1);
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.spin += dt * 4;
    }
  }

  /** A living block changed the world: a green puff, a warm chime, and a warning when it spreads. */
  growthEvent(event) {
    const color = event.type === 'spread' ? [0.7, 0.9, 0.34] : [0.8, 0.97, 0.48];
    this.spawnParticle(event.x + 0.5, event.y + 0.5, event.z + 0.5, color, 0.5);
    if (this.mode !== 'play') return;
    const eye = this.player.eye();
    const d = Math.hypot(event.x - eye[0], event.y - eye[1], event.z - eye[2]);
    if (d < 26) this.sound.grow(clamp(1 - d / 26, 0.15, 1));
    if (event.type === 'spread' && this.spreadWarned <= 0) {
      this.spreadWarned = 16;
      this.hud.toast('Living blocks are spreading — prune the sprouts!');
    }
  }

  /** Stand the player somewhere and face a direction. Used by play-testing and the shot scenes. */
  teleport(x, y, z, yaw, pitch = 0) {
    this.player.x = x;
    this.player.y = y;
    this.player.z = z;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.player.yaw = yaw;
    this.player.pitch = pitch;
    this.scenic = null;
  }

  /** Run the real simulation for a while with a held input, without drawing. */
  simulate(seconds, input = {}) {
    const neutral = { forward: false, back: false, left: false, right: false, jump: false, ...input };
    const step = 1 / 60;
    for (let t = 0; t < seconds; t += step) this.update(step, neutral);
  }
}
