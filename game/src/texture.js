// The game's art: one 64 by 64 texture atlas painted here in code, 16 tiles of 16 pixels each.
// No images are loaded; every speckle of soil, leaf hole and amber facet below is drawn at start-up
// from a fixed random seed, so the world looks the same on every run.
import { createRandom } from './random.js';

const SIZE = 16;
const GRID = 4;

function tile(ctx, index, paint) {
  const tx = (index % GRID) * SIZE;
  const ty = Math.floor(index / GRID) * SIZE;
  ctx.save();
  ctx.translate(tx, ty);
  ctx.beginPath();
  ctx.rect(0, 0, SIZE, SIZE);
  ctx.clip();
  paint(ctx);
  ctx.restore();
}

function base(ctx, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, SIZE, SIZE);
}

/** Scatter `count` little squares of a colour, at a fixed size, from a seeded generator. */
function speckle(ctx, random, color, count, maxSize = 2) {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i += 1) {
    const s = 1 + Math.floor(random() * maxSize);
    ctx.fillRect(Math.floor(random() * SIZE), Math.floor(random() * SIZE), s, s);
  }
}

/** Paint the whole atlas and return the canvas. */
export function paintAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE * GRID;
  canvas.height = SIZE * GRID;
  const ctx = canvas.getContext('2d');
  const random = createRandom(0x5eed11);

  // 0: turf, seen from above: a bright living green with pale blades.
  tile(ctx, 0, (c) => {
    base(c, '#74c43e');
    speckle(c, random, '#8ad84c', 34, 2);
    speckle(c, random, '#5daa2f', 26, 2);
    speckle(c, random, '#a3e860', 14, 1);
  });

  // 1: soil: warm brown, crumbly.
  tile(ctx, 1, (c) => {
    base(c, '#8a5a36');
    speckle(c, random, '#7a4d2c', 40, 2);
    speckle(c, random, '#9a6a44', 30, 2);
    speckle(c, random, '#603a20', 12, 1);
  });

  // 2: stone: cool grey with a few bright edges.
  tile(ctx, 2, (c) => {
    base(c, '#8d94a1');
    speckle(c, random, '#7b8290', 38, 2);
    speckle(c, random, '#a2a9b4', 22, 2);
    speckle(c, random, '#6d7481', 10, 2);
  });

  // 3: turf's side: soil with a green crown that drips a pixel or two down.
  tile(ctx, 3, (c) => {
    base(c, '#8a5a36');
    speckle(c, random, '#7a4d2c', 34, 2);
    speckle(c, random, '#9a6a44', 18, 2);
    for (let x = 0; x < SIZE; x += 1) {
      const drip = 3 + Math.floor(random() * 3);
      c.fillStyle = random() > 0.5 ? '#74c43e' : '#68b636';
      c.fillRect(x, 0, 1, drip);
    }
    c.fillStyle = '#8ad84c';
    c.fillRect(0, 0, SIZE, 1);
  });

  // 4: sand: pale and grainy.
  tile(ctx, 4, (c) => {
    base(c, '#e8d9a0');
    speckle(c, random, '#dccb8c', 34, 2);
    speckle(c, random, '#f5e9bd', 24, 2);
    speckle(c, random, '#cdb97a', 8, 1);
  });

  // 5: water: blue with a couple of light ripples.
  tile(ctx, 5, (c) => {
    base(c, '#3aa6e0');
    speckle(c, random, '#4fb7ec', 30, 3);
    speckle(c, random, '#2f90c9', 18, 2);
    c.fillStyle = '#8fd8f7';
    c.fillRect(2, 6, 9, 1);
    c.fillRect(7, 11, 7, 1);
  });

  // 6: bark: vertical brown stripes.
  tile(ctx, 6, (c) => {
    base(c, '#7a5237');
    for (let x = 0; x < SIZE; x += 1) {
      if (random() > 0.55) {
        c.fillStyle = random() > 0.5 ? '#6a452d' : '#8a6042';
        c.fillRect(x, 0, 1, SIZE);
      }
    }
    speckle(c, random, '#5b3a24', 10, 2);
  });

  // 7: canopy: dense lime leaves with dark gaps.
  tile(ctx, 7, (c) => {
    base(c, '#58b83c');
    speckle(c, random, '#3f8f2b', 34, 3);
    speckle(c, random, '#7ad44f', 30, 2);
    speckle(c, random, '#9be85f', 12, 1);
  });

  // 8: stem: a living lime column with growth bands.
  tile(ctx, 8, (c) => {
    base(c, '#a6e04e');
    c.fillStyle = '#8ccb3c';
    for (let y = 2; y < SIZE; y += 5) c.fillRect(1, y, SIZE - 2, 1);
    c.fillStyle = '#c2f26a';
    c.fillRect(4, 0, 2, SIZE);
    c.fillStyle = '#7bbd34';
    for (let y = 0; y < SIZE; y += 4) c.fillRect(11, y + 1, 1, 2);
    speckle(c, random, '#b6ec5f', 8, 1);
  });

  // 9: bulb: the bright leaf head that opens at a tower's top.
  tile(ctx, 9, (c) => {
    base(c, '#c6f56a');
    speckle(c, random, '#9ee04a', 20, 3);
    speckle(c, random, '#e6ffa0', 22, 2);
    c.fillStyle = '#8ed63f';
    c.fillRect(7, 2, 1, 12);
    c.fillRect(3, 6, 9, 1);
  });

  // 10: bark's cut ends: rings.
  tile(ctx, 10, (c) => {
    base(c, '#8a6042');
    c.strokeStyle = '#6a452d';
    c.lineWidth = 1;
    for (let r = 2; r < 8; r += 2) {
      c.beginPath();
      c.arc(8, 8, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = '#a5744f';
    c.fillRect(7, 7, 2, 2);
  });

  // 11: a mossy stone face, for rocks that the living island has taken over.
  tile(ctx, 11, (c) => {
    base(c, '#8d94a1');
    speckle(c, random, '#7b8290', 30, 2);
    speckle(c, random, '#5daa2f', 18, 3);
    speckle(c, random, '#74c43e', 10, 2);
  });

  return canvas;
}
