// The player's body and camera: a small box that falls, jumps, wades, and climbs living stems.
// Horizontal motion is eased toward the walked direction for a snappy but not slippery feel; every
// axis is collided against the voxel grid separately, so edges, walls and one-block steps behave.
import { BLOCKS, PLAYER, WATER } from './config.js';
import { clamp } from './math.js';

const EPS = 0.001;

export class Player {
  constructor(spawn) {
    this.x = spawn.x;
    this.y = spawn.y;
    this.z = spawn.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.onStem = false;
    this.inWater = false;
  }

  /** The camera's eye position. */
  eye() {
    return [this.x, this.y + PLAYER.eye, this.z];
  }

  /** The look direction from yaw and pitch, matching the renderer's camera. */
  forward() {
    const cp = Math.cos(this.pitch);
    return [-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp];
  }

  /** Is any block of a kind overlapping the body? */
  touching(world, predicate, pad = 0) {
    const x0 = Math.floor(this.x - PLAYER.half - pad);
    const x1 = Math.floor(this.x + PLAYER.half + pad);
    const z0 = Math.floor(this.z - PLAYER.half - pad);
    const z1 = Math.floor(this.z + PLAYER.half + pad);
    const y0 = Math.floor(this.y - pad);
    const y1 = Math.floor(this.y + PLAYER.height + pad);
    for (let y = y0; y <= y1; y += 1) {
      for (let z = z0; z <= z1; z += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const id = world.get(x, y, z);
          if (predicate(id)) return true;
        }
      }
    }
    return false;
  }

  /**
   * The top of the highest climbable block the body touches, with that block's centre. Standing on
   * a stem's own top does not count, so a climber who has stepped onto the tower stands normally.
   */
  stemSupport(world) {
    let best = null;
    // A climber pressed against a stem rests a hair's breadth away from it, so sample with a margin
    // and ignore blocks whose top is at or below the feet: those are what the player stands on.
    const pad = 0.04;
    const x0 = Math.floor(this.x - PLAYER.half - pad);
    const x1 = Math.floor(this.x + PLAYER.half + pad);
    const z0 = Math.floor(this.z - PLAYER.half - pad);
    const z1 = Math.floor(this.z + PLAYER.half + pad);
    const y0 = Math.floor(this.y);
    const y1 = Math.floor(this.y + PLAYER.height);
    for (let y = y0; y <= y1; y += 1) {
      const top = y + 1;
      if (top <= this.y + 0.05) continue;
      for (let z = z0; z <= z1; z += 1) {
        for (let x = x0; x <= x1; x += 1) {
          if (!BLOCKS[world.get(x, y, z)].climbable) continue;
          if (best === null || top > best.top) best = { x: x + 0.5, z: z + 0.5, top };
        }
      }
    }
    return best;
  }

  update(dt, input, world) {
    const forward = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const strafe = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    this.inWater = this.touching(world, (id) => id === WATER);
    const stem = this.stemSupport(world);
    this.onStem = stem !== null;
    this.climbThrough = false;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let mx = -sin * forward + cos * strafe;
    let mz = -cos * forward - sin * strafe;
    const len = Math.hypot(mx, mz);
    if (len > 0) {
      mx /= len;
      mz /= len;
    }
    const speed = PLAYER.speed * (this.inWater ? 0.6 : 1);
    const ease = Math.min(1, dt * (this.onGround || this.inWater ? 14 : 6));
    this.vx += (mx * speed - this.vx) * ease;
    this.vz += (mz * speed - this.vz) * ease;

    // Jumping, wading and climbing: a living stem is a ladder while you hold forward or jump, and
    // the climber is stepped onto the tower's top as they reach it, so a grown tower can be stood on.
    if (stem) {
      if (input.jump || input.forward) {
        // A climber rises through the living blocks themselves: stems and their leafy bulbs.
        this.climbThrough = true;
        if (this.y < stem.top - 0.32) {
          this.vy = PLAYER.climb;
          this.onGround = false;
        } else {
          // Mantle: rise onto the top block, then ease across to stand on its centre.
          this.y = Math.max(this.y, stem.top);
          this.vy = 0;
          this.onGround = true;
          this.vx = 0;
          this.vz = 0;
          const step = Math.min(1, dt * 14);
          this.x += (stem.x - this.x) * step;
          this.z += (stem.z - this.z) * step;
        }
      } else {
        this.climbThrough = false;
        this.vy = Math.max(this.vy, -1.4);
      }
    } else if (this.inWater) {
      this.vy -= PLAYER.gravity * 0.22 * dt;
      this.vy = Math.max(this.vy, input.jump ? 3.6 : -2.2);
      if (input.jump) this.vy = 3.8;
    } else {
      this.vy -= PLAYER.gravity * dt;
      if (input.jump && this.onGround) {
        this.vy = PLAYER.jump;
        this.onGround = false;
      }
    }
    this.vy = Math.max(this.vy, -32);

    this.moveAxis(world, 'x', this.vx * dt);
    this.moveAxis(world, 'z', this.vz * dt);
    this.moveAxis(world, 'y', this.vy * dt);
  }

  /** Move on one axis, then push back out of any solid block the body now overlaps. */
  moveAxis(world, axis, amount) {
    if (!amount) return;
    this[axis] += amount;
    const half = PLAYER.half;
    const height = PLAYER.height;
    const minX = Math.floor(this.x - half);
    const maxX = Math.floor(this.x + half);
    const minZ = Math.floor(this.z - half);
    const maxZ = Math.floor(this.z + half);
    const minY = Math.floor(this.y);
    const maxY = Math.floor(this.y + height);
    for (let y = minY; y <= maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const block = BLOCKS[world.get(x, y, z)];
          if (!block.solid) continue;
          // Climbing up through the living blocks of a tower, rather than being stopped by them.
          if (axis === 'y' && amount > 0 && this.climbThrough && block.climbable) continue;
          // AABB overlap test with a hair of tolerance, so resting blocks do not count.
          if (
            this.x + half <= x + EPS ||
            this.x - half >= x + 1 - EPS ||
            this.z + half <= z + EPS ||
            this.z - half >= z + 1 - EPS ||
            this.y + height <= y + EPS ||
            this.y >= y + 1 - EPS
          ) continue;
          if (axis === 'x') {
            this.x = amount > 0 ? Math.min(this.x, x - half - EPS) : Math.max(this.x, x + 1 + half + EPS);
            this.vx = 0;
          } else if (axis === 'z') {
            this.z = amount > 0 ? Math.min(this.z, z - half - EPS) : Math.max(this.z, z + 1 + half + EPS);
            this.vz = 0;
          } else if (amount < 0) {
            this.y = Math.max(this.y, y + 1 + EPS);
            this.vy = 0;
            this.onGround = true;
          } else {
            this.y = Math.min(this.y, y - height - EPS);
            this.vy = Math.min(this.vy, 0);
          }
        }
      }
    }
  }

  look(dx, dy, sensitivity = 0.0022) {
    this.yaw -= dx * sensitivity;
    this.pitch = clamp(this.pitch - dy * sensitivity, -1.5, 1.5);
    const twoPi = Math.PI * 2;
    this.yaw = ((this.yaw % twoPi) + twoPi) % twoPi;
  }
}
