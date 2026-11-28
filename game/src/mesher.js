// Turns the voxel grid into triangles. Each chunk's solid faces go into one buffer and its water
// faces into another, with per-corner ambient occlusion baked into a light value and a little
// per-block colour variation, so a wall of soil reads as many blocks rather than one flat slab.
import { AIR, BLOCKS, CHUNK, FACE_LIGHT, WATER, WORLD } from './config.js';
import { hash3 } from './random.js';

/**
 * The six cube faces. `n` is the outward normal, `corners` walk the face counter-clockwise from
 * outside, and `t` names the two tangent axes AO samples (x, y, z as 0, 1, 2).
 */
const FACES = [
  { n: [0, 1, 0], t: [0, 2], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], t: [0, 2], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, -1], t: [0, 1], corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
  { n: [0, 0, 1], t: [0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [-1, 0, 0], t: [1, 2], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [1, 0, 0], t: [1, 2], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
];

/** UV corners for the four vertices of every face, matching the corner order above. */
const UVS = [[0, 1], [1, 1], [1, 0], [0, 0]];

/** One texel inset so neighbouring atlas tiles never bleed into each other. */
const INSET = 0.02;
const TILE_SPAN = 1 / 4;

/** What a face's colour is multiplied by: a slight per-block variation from its position. */
function tintAt(x, y, z) {
  const h = hash3(x, y, z, 77);
  return 0.93 + h * 0.12;
}

/** Pack one aPos/aUv/aColor/aLight vertex into the growing list. */
function pushVertex(out, x, y, z, tile, u, v, tint, light) {
  const tx = (tile % 4) * TILE_SPAN + INSET;
  const ty = Math.floor(tile / 4) * TILE_SPAN + INSET;
  out.push(
    x, y, z,
    tx + u * (TILE_SPAN - INSET * 2),
    ty + v * (TILE_SPAN - INSET * 2),
    tint, tint, tint,
    light,
  );
}

/**
 * Build the meshes of one chunk column at (chunkX, chunkZ).
 * Returns { solid: Float32Array, water: Float32Array } of interleaved vertices, 9 floats each.
 */
export function buildChunk(world, chunkX, chunkZ) {
  const solid = [];
  const water = [];
  const x0 = chunkX * CHUNK;
  const z0 = chunkZ * CHUNK;
  const x1 = Math.min(x0 + CHUNK, WORLD.x);
  const z1 = Math.min(z0 + CHUNK, WORLD.z);

  for (let y = 0; y < WORLD.y; y += 1) {
    for (let z = z0; z < z1; z += 1) {
      for (let x = x0; x < x1; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const def = BLOCKS[id];
        const isWater = id === WATER;
        const out = isWater ? water : solid;
        const tint = tintAt(x, y, z);

        for (let f = 0; f < 6; f += 1) {
          const face = FACES[f];
          const nx = x + face.n[0];
          const ny = y + face.n[1];
          const nz = z + face.n[2];
          const neighbour = world.get(nx, ny, nz);
          const neighbourDef = BLOCKS[neighbour];
          // A face shows when what is beyond it lets light through: air, or water seen from a solid.
          if (neighbourDef.opaque) continue;
          if (isWater && neighbour !== AIR) continue;

          const tile = def.tiles[f];
          for (let c = 0; c < 4; c += 1) {
            const corner = face.corners[c];
            const [u, v] = UVS[c];
            // Ambient occlusion: the two edge neighbours and the diagonal beyond them.
            const ax = face.t[0];
            const az = face.t[1];
            const sx = corner[ax] === 0 ? -1 : 1;
            const sz = corner[az] === 0 ? -1 : 1;
            const side1 = [nx, ny, nz];
            side1[ax] += sx;
            const side2 = [nx, ny, nz];
            side2[az] += sz;
            const diag = [nx, ny, nz];
            diag[ax] += sx;
            diag[az] += sz;
            const o1 = BLOCKS[world.get(side1[0], side1[1], side1[2])].opaque ? 1 : 0;
            const o2 = BLOCKS[world.get(side2[0], side2[1], side2[2])].opaque ? 1 : 0;
            const o3 = BLOCKS[world.get(diag[0], diag[1], diag[2])].opaque ? 1 : 0;
            const occlusion = o1 && o2 ? 3 : o1 + o2 + o3;
            const ao = 1 - occlusion * 0.16;
            const px = x + corner[0];
            // Water's surface sits a little below the block's top so ponds read as basins.
            let py = y + corner[1];
            if (isWater && f === 0) py = y + 0.88;
            const pz = z + corner[2];
            pushVertex(out, px, py, pz, tile, u, v, tint, FACE_LIGHT[f] * ao);
          }
        }
      }
    }
  }
  return { solid: new Float32Array(solid), water: new Float32Array(water) };
}
