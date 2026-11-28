// Geometry that is not made of world blocks: the Sky Crystal's faceted amber, the shards that spin
// above the island, the slow clouds, the selection box and the debris particles. Everything is
// built from triangles in code with a baked facet shade, so no model file is ever loaded.
import { clamp } from './math.js';
import { createRandom } from './random.js';

const LIGHT = [0.42, 0.86, 0.3];

/** Shade a face by how much it faces the sky's light, with a per-face jitter so facets read. */
function shade(normal, jitter) {
  const len = Math.hypot(normal[0], normal[1], normal[2]) || 1;
  const d = (normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2]) / len;
  return 0.86 + 0.36 * clamp(d, 0, 1) + jitter;
}

function pushTri(out, a, b, c, color, jitter = 0) {
  const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const k = shade([nx, ny, nz], jitter);
  for (const p of [a, b, c]) {
    out.pos.push(p[0], p[1], p[2]);
    out.col.push(color[0] * k, color[1] * k, color[2] * k);
  }
}

/** An eight-sided amber gem, tall like a quartz point: the shards and the Sky Crystal. */
export function buildGem(size, color = [1, 0.72, 0.26]) {
  const out = { pos: [], col: [] };
  const apex = [0, size * 1.6, 0];
  const low = [0, -size * 1.6, 0];
  const ring = [
    [size, 0, 0],
    [0, 0, size],
    [-size, 0, 0],
    [0, 0, -size],
  ];
  for (let i = 0; i < 4; i += 1) {
    pushTri(out, apex, ring[i], ring[(i + 1) % 4], color, 0.06 * (i % 2));
    pushTri(out, low, ring[(i + 1) % 4], ring[i], color, -0.1);
  }
  return { pos: new Float32Array(out.pos), col: new Float32Array(out.col) };
}

/** A box centred on its origin. */
export function buildBox(sizeX, sizeY, sizeZ, color = [1, 1, 1]) {
  const out = { pos: [], col: [] };
  const x = sizeX / 2;
  const y = sizeY / 2;
  const z = sizeZ / 2;
  const v = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ];
  const faces = [
    [0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7],
    [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0],
  ];
  for (const f of faces) {
    const [a, b, c, d] = f.map((i) => v[i]);
    pushTri(out, a, b, c, color);
    pushTri(out, a, c, d, color);
  }
  return { pos: new Float32Array(out.pos), col: new Float32Array(out.col) };
}

/** A flat ring lying in the ground plane: the halo around an unsealed Sky Crystal. */
export function buildRing(inner, outer, segments = 36) {
  const out = { pos: [], col: [] };
  const white = [1, 1, 1];
  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const p = (r, a) => [Math.cos(a) * r, 0, Math.sin(a) * r];
    const i0 = p(inner, a0);
    const i1 = p(inner, a1);
    const o0 = p(outer, a0);
    const o1 = p(outer, a1);
    pushTri(out, i0, o0, o1, white, i % 2 ? 0.05 : 0);
    pushTri(out, i0, o1, i1, white, i % 2 ? 0.05 : 0);
  }
  return { pos: new Float32Array(out.pos), col: new Float32Array(out.col) };
}

/** A unit cube's twelve edges, for the block the player is looking at. */
export function buildLineCube() {
  const p = [];
  const corners = [
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
    [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
  ];
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  for (const [a, b] of edges) {
    p.push(...corners[a], ...corners[b]);
  }
  return new Float32Array(p);
}

/** The far clouds: chunky pale slabs drifting at crystal height, a single static buffer. */
export function buildClouds(seed) {
  const random = createRandom(seed ^ 0x2c1d);
  const out = { pos: [], col: [] };
  const white = [0.98, 0.99, 1];
  const shaded = [0.84, 0.9, 0.97];
  for (let i = 0; i < 9; i += 1) {
    const angle = random() * Math.PI * 2;
    const dist = 62 + random() * 48;
    const cx = Math.cos(angle) * dist;
    const cz = Math.sin(angle) * dist;
    const cy = 34 + random() * 16;
    const slabs = 2 + Math.floor(random() * 3);
    for (let s = 0; s < slabs; s += 1) {
      const sx = 7 + random() * 9;
      const sy = 1.6 + random() * 1.6;
      const sz = 5 + random() * 7;
      const ox = (random() - 0.5) * 9;
      const oz = (random() - 0.5) * 7;
      const oy = (random() - 0.5) * 1.6;
      const box = buildBox(sx, sy, sz, white);
      const count = box.pos.length / 3;
      for (let v = 0; v < count; v += 1) {
        out.pos.push(box.pos[v * 3] + cx + ox, box.pos[v * 3 + 1] + cy + oy, box.pos[v * 3 + 2] + cz + oz);
        const under = box.pos[v * 3 + 1] < 0;
        const c = under ? shaded : [box.col[v * 3], box.col[v * 3 + 1], box.col[v * 3 + 2]];
        out.col.push(c[0], c[1], c[2]);
      }
    }
  }
  return { pos: new Float32Array(out.pos), col: new Float32Array(out.col) };
}
