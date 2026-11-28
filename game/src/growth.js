// The twist, living blocks. A seed planted on soil sprouts at once, then climbs one stage at a time
// into a stem tower you can climb. Growth is quickest beside water and under open sky, slow in shade,
// slower at dusk. A grown tower scatters new sprouts that block paths until the player prunes them.
import { AIR, BULB, GRASS, GROWTH, MAX_PLANTS, SOIL, STEM, WATER, WORLD } from './config.js';
import { createRandom } from './random.js';

export class Growth {
  constructor(world) {
    this.world = world;
    this.plants = new Map();
    this.grown = 0;
    this.best = 0;
    this.random = createRandom((world.seed ^ 0x51e3d) | 0);
    /** Called with { type, x, y, z } whenever the twist changes the world. */
    this.onEvent = null;
  }

  /** How many living towers stand on the island. */
  count() {
    return this.plants.size;
  }

  /** The tallest tower in blocks, measured from the island's own ground, for the HUD and score. */
  tallest() {
    return this.best;
  }

  /** How far a tower stands above the island's original ground, floors and all. */
  heightOf(plant) {
    const ground = this.world.heights[plant.z * WORLD.x + plant.x];
    const top = plant.baseY + plant.height + (plant.mature ? 1 : 0);
    return Math.max(1, top - Math.max(0, ground));
  }

  /**
   * Plant a seed in the soil block at (x, y, z). The sprout appears at once, so planting always
   * answers immediately; returns false when that spot cannot take a seed.
   */
  plant(x, y, z) {
    const key = `${x},${y},${z}`;
    if (this.plants.has(key)) return false;
    const ground = this.world.get(x, y, z);
    if (ground !== SOIL && ground !== GRASS) return false;
    if (this.world.get(x, y + 1, z) !== AIR) return false;
    this.world.set(x, y + 1, z, STEM);
    this.plants.set(key, {
      x,
      z,
      baseY: y,
      height: 1,
      timer: 0,
      mature: false,
      spreadIn: GROWTH.spreadEvery * (0.7 + this.random() * 0.6),
    });
    this.grown += 1;
    this.best = Math.max(this.best, 1);
    this.emit('plant', x, y + 1, z);
    return true;
  }

  /** Called when the player's tool removes a block: that tower stops growing with it. */
  prune(x, y, z) {
    for (const [key, plant] of this.plants) {
      if (plant.x !== x || plant.z !== z) continue;
      if (y <= plant.baseY || y > plant.baseY + plant.height + 1) continue;
      this.plants.delete(key);
      return true;
    }
    return false;
  }

  /** Every plant still stands on its own blocks? A pruned or buried tower stops being tracked. */
  privateAlive(plant) {
    const ground = this.world.get(plant.x, plant.baseY, plant.z);
    if (ground !== SOIL && ground !== GRASS) return false;
    const top = this.world.get(plant.x, plant.baseY + plant.height, plant.z);
    return plant.mature ? top === BULB : top === STEM;
  }

  /** Is water within the twist's reach of a tower's base? The boost that makes towers race up. */
  nearWater(plant) {
    const r = GROWTH.waterRadius;
    for (let dz = -r; dz <= r; dz += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (dx * dx + dz * dz > r * r) continue;
        for (let dy = -1; dy <= 2; dy += 1) {
          if (this.world.get(plant.x + dx, plant.baseY + dy, plant.z + dz) === WATER) return true;
        }
      }
    }
    return false;
  }

  /** Is any solid block above the tower's head? Shade slows the twist down. */
  inShade(plant) {
    for (let y = plant.baseY + plant.height + 1; y < WORLD.y; y += 1) {
      if (this.world.isOpaque(plant.x, y, plant.z)) return true;
    }
    return false;
  }

  /** Stages per second for a tower, from water, sky and the time of day. */
  rate(plant, daylight) {
    let rate = 1;
    if (this.nearWater(plant)) rate *= GROWTH.waterBoost;
    rate *= this.inShade(plant) ? GROWTH.shadePenalty : GROWTH.skyBoost;
    rate *= 0.75 + daylight * 0.45;
    return rate;
  }

  update(dt, daylight) {
    for (const [key, plant] of this.plants) {
      if (!this.privateAlive(plant)) {
        this.plants.delete(key);
        continue;
      }
      if (plant.mature) {
        plant.spreadIn -= dt;
        if (plant.spreadIn <= 0) {
          plant.spreadIn = GROWTH.spreadEvery;
          this.spread(plant);
        }
        continue;
      }
      plant.timer += dt * this.rate(plant, daylight);
      while (plant.timer >= GROWTH.interval) {
        plant.timer -= GROWTH.interval;
        if (!this.climb(plant)) break;
      }
    }
  }

  /** Grow one stage: a stem, or the bulb that opens at the top. False when something blocks it. */
  climb(plant) {
    const topY = plant.baseY + plant.height;
    if (plant.height >= GROWTH.maxHeight) {
      if (this.world.get(plant.x, topY + 1, plant.z) !== AIR) return false;
      this.world.set(plant.x, topY + 1, plant.z, BULB);
      plant.mature = true;
      this.grown += 1;
      this.best = Math.max(this.best, this.heightOf(plant));
      this.emit('mature', plant.x, topY + 1, plant.z);
      return false;
    }
    if (this.world.get(plant.x, topY + 1, plant.z) !== AIR) return false;
    this.world.set(plant.x, topY + 1, plant.z, STEM);
    plant.height += 1;
    this.grown += 1;
    this.best = Math.max(this.best, this.heightOf(plant));
    this.emit('grow', plant.x, topY + 1, plant.z);
    return true;
  }

  /** A grown tower drops a sprout on nearby bare soil: left alone, the island knots itself shut. */
  spread(plant) {
    if (this.plants.size >= MAX_PLANTS) return false;
    const radius = GROWTH.spreadRadius;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const dx = Math.round((this.random() * 2 - 1) * radius);
      const dz = Math.round((this.random() * 2 - 1) * radius);
      if (dx === 0 && dz === 0) continue;
      const x = plant.x + dx;
      const z = plant.z + dz;
      const h = this.world.surfaceY(x, z);
      if (this.plants.has(`${x},${h},${z}`)) continue;
      if (h < 1) continue;
      const ground = this.world.get(x, h, z);
      if (ground !== GRASS && ground !== SOIL) continue;
      if (this.world.get(x, h + 1, z) !== AIR) continue;
      this.world.set(x, h + 1, z, STEM);
      this.plants.set(`${x},${h},${z}`, {
        x,
        z,
        baseY: h,
        height: 1,
        timer: 0,
        mature: false,
        spreadIn: GROWTH.spreadEvery,
      });
      this.grown += 1;
      this.best = Math.max(this.best, 1);
      this.emit('spread', x, h + 1, z);
      return true;
    }
    return false;
  }

  emit(type, x, y, z) {
    if (this.onEvent) this.onEvent({ type, x, y, z });
  }
}
