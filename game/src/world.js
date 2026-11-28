// The island: a voxel world generated deterministically from a seed — rolling turf, warm soil over
// grey stone, sandy edges that fall away into the sky, a pond, trees and boulders, plus the five
// Sky Shard resting spots and the Sky Crystal's place overhead. Edits mark their chunk for remeshing.
import {
  AIR,
  BARK,
  BLOCKS,
  GRASS,
  LEAVES,
  SAND,
  SOIL,
  STONE,
  WATER,
  WORLD,
  CHUNK,
  SHARDS,
} from './config.js';
import { createRandom, fbm2, valueNoise2 } from './random.js';

const POND = { angle: 0.85, radius: 0.52, reach: 6.4 };
const COVE = { angle: 3.85, spread: 0.52, reach: 0.9 };
const WATER_LEVEL = 13;

export class World {
  constructor(seed) {
    this.seed = seed;
    this.data = new Uint8Array(WORLD.x * WORLD.y * WORLD.z);
    this.dirty = new Set();
    this.heights = new Int16Array(WORLD.x * WORLD.z);
    this.shardSpots = [];
    this.crystal = { x: WORLD.x / 2, y: WORLD.y - 8, z: WORLD.z / 2 };
    this.spawn = { x: WORLD.x / 2, y: 20, z: WORLD.z / 2 };
    this.generate();
  }

  index(x, y, z) {
    return (y * WORLD.z + z) * WORLD.x + x;
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < WORLD.x && y < WORLD.y && z < WORLD.z;
  }

  /** A block id, or Air outside the island's volume. */
  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.data[this.index(x, y, z)];
  }

  /** Set a block and mark its chunk (and a neighbour, on a seam) for remeshing. */
  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return;
    const i = this.index(x, y, z);
    if (this.data[i] === id) return;
    this.data[i] = id;
    this.markDirty(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    const lx = x % CHUNK;
    const lz = z % CHUNK;
    if (lx === 0) this.markDirty(Math.floor(x / CHUNK) - 1, Math.floor(z / CHUNK));
    if (lx === CHUNK - 1) this.markDirty(Math.floor(x / CHUNK) + 1, Math.floor(z / CHUNK));
    if (lz === 0) this.markDirty(Math.floor(x / CHUNK), Math.floor(z / CHUNK) - 1);
    if (lz === CHUNK - 1) this.markDirty(Math.floor(x / CHUNK), Math.floor(z / CHUNK) + 1);
  }

  markDirty(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= WORLD.x / CHUNK || cz >= WORLD.z / CHUNK) return;
    this.dirty.add(`${cx},${cz}`);
  }

  isSolid(x, y, z) {
    return BLOCKS[this.get(x, y, z)].solid;
  }

  isOpaque(x, y, z) {
    return BLOCKS[this.get(x, y, z)].opaque;
  }

  isWater(x, y, z) {
    return this.get(x, y, z) === WATER;
  }

  /** The topmost standable block of a column, or -1 for empty sky. */
  surfaceY(x, z) {
    for (let y = WORLD.y - 1; y >= 0; y -= 1) {
      const id = this.get(x, y, z);
      if (id !== AIR && id !== WATER && BLOCKS[id].solid) return y;
    }
    return -1;
  }

  /** Clear the air above a column so a spawn or a plant has room. */
  clearColumn(x, z, fromY) {
    for (let y = fromY; y < WORLD.y; y += 1) this.set(x, y, z, AIR);
  }

  generate() {
    const random = createRandom(this.seed);
    const cx = WORLD.x / 2;
    const cz = WORLD.z / 2;
    const radius = 24;
    const pondX = cx + Math.cos(POND.angle) * radius * POND.radius;
    const pondZ = cz + Math.sin(POND.angle) * radius * POND.radius;

    // 1. Column heights: a rounded island with rolling noise, a mound at its heart, a pond hollow
    //    and a cove cut through the rim so water reaches the edge.
    for (let z = 0; z < WORLD.z; z += 1) {
      for (let x = 0; x < WORLD.x; x += 1) {
        const dx = (x + 0.5 - cx) / radius;
        const dz = (z + 0.5 - cz) / radius;
        const d = Math.hypot(dx, dz);
        const wobble = (fbm2(x * 0.1, z * 0.1, this.seed + 31, 3) - 0.5) * 0.26;
        if (1 - d + wobble <= 0) {
          this.heights[z * WORLD.x + x] = -1;
          continue;
        }
        const rolling = fbm2(x * 0.065, z * 0.065, this.seed + 5, 4);
        let h = Math.round(12.5 + rolling * 7 + Math.pow(Math.max(0, 1 - d), 2) * 4.5);
        const pondDist = Math.hypot(x + 0.5 - pondX, z + 0.5 - pondZ);
        if (pondDist < POND.reach) {
          if (pondDist < 4.2) h = WATER_LEVEL - 2;
          else if (pondDist < 5.3) h = WATER_LEVEL - 1;
          else h = WATER_LEVEL;
        }
        const angle = Math.atan2(dz, dx);
        let delta = Math.abs(angle - COVE.angle) % (Math.PI * 2);
        if (delta > Math.PI) delta = Math.PI * 2 - delta;
        if (d > COVE.reach - 0.06 && delta < COVE.spread) h = WATER_LEVEL - 1;
        this.heights[z * WORLD.x + x] = Math.max(9, Math.min(WORLD.y - 20, h));
      }
    }

    // 2. Fill each column: turf on top, three of soil, stone under it, tapering to a floating keel.
    for (let z = 0; z < WORLD.z; z += 1) {
      for (let x = 0; x < WORLD.x; x += 1) {
        const h = this.heights[z * WORLD.x + x];
        if (h < 0) continue;
        const d = Math.hypot((x + 0.5 - cx) / radius, (z + 0.5 - cz) / radius);
        const keel = 5 + Math.round(9 * Math.max(0, 1 - d)) + Math.round(3 * valueNoise2(x * 0.22, z * 0.22, this.seed + 9));
        const bottom = Math.max(1, h - keel);
        const shore = h <= WATER_LEVEL + 1 || d > 0.79;
        for (let y = bottom; y <= h; y += 1) {
          let id = STONE;
          if (y === h) id = shore ? SAND : GRASS;
          else if (y > h - 4) id = shore && y > h - 2 ? SAND : SOIL;
          this.data[this.index(x, y, z)] = id;
        }
        for (let y = h + 1; y <= WATER_LEVEL; y += 1) this.data[this.index(x, y, z)] = WATER;
      }
    }

    // 3. Trees: five trunks with broad leaf crowns, placed clear of the pond and the spawn.
    const treeCount = 5;
    for (let i = 0; i < treeCount; i += 1) {
      for (let attempt = 0; attempt < 24; attempt += 1) {
        const angle = random() * Math.PI * 2;
        const dist = 6 + random() * 15;
        const x = Math.round(cx + Math.cos(angle) * dist);
        const z = Math.round(cz + Math.sin(angle) * dist);
        const h = this.surfaceY(x, z);
        if (h < WATER_LEVEL + 1 || this.get(x, h, z) !== GRASS) continue;
        if (Math.hypot(x + 0.5 - cx, z + 0.5 - cz) < 5) continue;
        const trunk = 4 + Math.floor(random() * 2);
        for (let y = h + 1; y <= h + trunk; y += 1) this.set(x, y, z, BARK);
        const top = h + trunk;
        for (let dy = -2; dy <= 2; dy += 1) {
          for (let dz = -2; dz <= 2; dz += 1) {
            for (let dx = -2; dx <= 2; dx += 1) {
              const r = Math.hypot(dx, dy * 1.25, dz);
              if (r > 2.35) continue;
              const px = x + dx;
              const py = top + dy;
              const pz = z + dz;
              if (this.get(px, py, pz) === AIR) this.set(px, py, pz, LEAVES);
            }
          }
        }
        break;
      }
    }

    // 4. Boulders: three grey outcrops the player can mine.
    for (let i = 0; i < 3; i += 1) {
      for (let attempt = 0; attempt < 24; attempt += 1) {
        const angle = random() * Math.PI * 2;
        const dist = 7 + random() * 13;
        const x = Math.round(cx + Math.cos(angle) * dist);
        const z = Math.round(cz + Math.sin(angle) * dist);
        const h = this.surfaceY(x, z);
        if (h < WATER_LEVEL + 1) continue;
        for (let dy = 0; dy <= 2; dy += 1) {
          const r = dy === 2 ? 1 : 2;
          for (let dz = -r; dz <= r; dz += 1) {
            for (let dx = -r; dx <= r; dx += 1) {
              if (Math.hypot(dx, dz) > r + 0.2) continue;
              const px = x + dx;
              const py = h + dy;
              const pz = z + dz;
              if (this.get(px, py, pz) !== AIR || py <= h) this.set(px, py, pz, STONE);
            }
          }
        }
        break;
      }
    }

    // 5. A flat clearing at the heart of the island, and the spawn on it.
    const spawnX = Math.round(cx);
    const spawnZ = Math.round(cz);
    let spawnH = this.surfaceY(spawnX, spawnZ);
    if (spawnH < WATER_LEVEL + 1) spawnH = WATER_LEVEL + 2;
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        this.set(spawnX + dx, spawnH, spawnZ + dz, GRASS);
        this.clearColumn(spawnX + dx, spawnZ + dz, spawnH + 1);
      }
    }
    this.spawn = { x: spawnX + 0.5, y: spawnH + 1, z: spawnZ + 0.5 };

    // 6. Shards: five resting places spread around the island, always on solid ground.
    const layout = [
      { angle: 0.3, dist: 7 },
      { angle: 1.55, dist: 15 },
      { angle: 2.75, dist: 19 },
      { angle: 4.0, dist: 11 },
      { angle: 5.35, dist: 19 },
    ];
    for (let i = 0; i < SHARDS; i += 1) {
      const spot = layout[i];
      const angle = spot.angle + (random() - 0.5) * 0.15;
      let x = Math.round(cx + Math.cos(angle) * spot.dist);
      let z = Math.round(cz + Math.sin(angle) * spot.dist);
      let h = this.surfaceY(x, z);
      for (let tries = 0; h >= 0 && h <= WATER_LEVEL && tries < 8; tries += 1) {
        x += 1;
        h = this.surfaceY(x, z);
      }
      if (h < 0) {
        x = spawnX + 3;
        z = spawnZ + 3;
        h = this.surfaceY(x, z);
      }
      this.clearColumn(x, z, h + 1);
      this.shardSpots.push({ x: x + 0.5, y: h + 1.35, z: z + 0.5, phase: i * 1.3 });
    }

    // 7. The Sky Crystal, high over the island's middle: tall enough that a tower must be grown.
    let peak = 0;
    for (let i = 0; i < this.heights.length; i += 1) peak = Math.max(peak, this.heights[i]);
    this.crystal = { x: cx, y: Math.min(WORLD.y - 3, peak + 17), z: cz };
    this.dirty.clear();
  }
}
