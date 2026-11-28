// Every tuning number of Skyseed in one place: the island's size, its block kinds and their
// colours, the player's body, how fast living blocks grow, what a shard and a tower are worth,
// and how long a day lasts before the frost comes. Blocks are the unit of length; seconds of time.

/** The fixed simulation step, in seconds. */
export const STEP = 1 / 60;
/** A run lasts this many seconds of daylight; when it hits zero, the night frost arrives. */
export const DAY_LENGTH = 215;
/** Seeds the player starts with, and the most they can hold. */
export const SEEDS_START = 6;
export const SEED_CAP = 24;
/** Living plants on the island at once, before growth stops spreading. */
export const MAX_PLANTS = 40;
/** How many Sky Shards a run needs. */
export const SHARDS = 5;

/** The island volume, in blocks. */
export const WORLD = { x: 64, y: 56, z: 64 };
/** Chunks are square columns this wide, meshed as one buffer set. */
export const CHUNK = 16;

export const PLAYER = {
  half: 0.3,
  height: 1.8,
  eye: 1.62,
  speed: 5.1,
  jump: 8.4,
  gravity: 26,
  climb: 3.6,
  reach: 6,
};

/** The twist: seeds grow stage by stage into a climbable stem tower with a leafy bulb on top. */
export const GROWTH = {
  /** Seconds per stage in plain daylight on bare soil. */
  interval: 5.0,
  /** Stages a plant climbs before its bulb opens. */
  maxHeight: 9,
  /** Water this close to the base doubles the pace. */
  waterRadius: 4,
  waterBoost: 1.8,
  /** Open sky above the tower: a little faster. A solid roof: much slower. */
  skyBoost: 1.25,
  shadePenalty: 0.5,
  /** A grown plant scatters a sprout this often, blocking paths until pruned. */
  spreadEvery: 11,
  spreadRadius: 4,
};

/** Points for the end screen's score. */
export const SCORE = { shard: 250, height: 20, block: 4 };

export const AIR = 0;
export const GRASS = 1;
export const SOIL = 2;
export const STONE = 3;
export const SAND = 4;
export const WATER = 5;
export const BARK = 6;
export const LEAVES = 7;
export const STEM = 8;
export const BULB = 9;

/** Atlas tiles, laid out 4 by 4 in the texture the game paints in code. */
export const T = {
  GRASS_TOP: 0,
  SOIL: 1,
  STONE: 2,
  GRASS_SIDE: 3,
  SAND: 4,
  WATER: 5,
  BARK: 6,
  LEAVES: 7,
  STEM: 8,
  BULB: 9,
  BARK_TOP: 10,
};

const block = (name, fields) => ({
  name,
  solid: true,
  opaque: true,
  climbable: false,
  breakable: true,
  swap: true,
  tint: [1, 1, 1],
  /** Atlas tile per face: +y, -y, and the four sides. */
  tiles: [T.SOIL, T.SOIL, T.SOIL, T.SOIL, T.SOIL, T.SOIL],
  swatch: '#8a5a36',
  ...fields,
});

/** Every block kind by id. `grows` marks what the living-block twist made. */
export const BLOCKS = [
  block('Air', { solid: false, opaque: false, breakable: false, swap: false, tiles: [0, 0, 0, 0, 0, 0] }),
  block('Turf', { name: 'Turf', tiles: [T.GRASS_TOP, T.SOIL, T.GRASS_SIDE, T.GRASS_SIDE, T.GRASS_SIDE, T.GRASS_SIDE], swatch: '#7cc93f' }),
  block('Soil', { swatch: '#8a5a36' }),
  block('Stone', { tiles: [T.STONE, T.STONE, T.STONE, T.STONE, T.STONE, T.STONE], swatch: '#8d94a1' }),
  block('Sand', { tiles: [T.SAND, T.SAND, T.SAND, T.SAND, T.SAND, T.SAND], swatch: '#e8d9a0' }),
  block('Water', {
    solid: false,
    opaque: false,
    breakable: false,
    swap: false,
    tiles: [T.WATER, T.WATER, T.WATER, T.WATER, T.WATER, T.WATER],
    swatch: '#3aa6e0',
  }),
  block('Bark', { tiles: [T.BARK_TOP, T.BARK_TOP, T.BARK, T.BARK, T.BARK, T.BARK], swatch: '#7a5237' }),
  block('Canopy', { tiles: [T.LEAVES, T.LEAVES, T.LEAVES, T.LEAVES, T.LEAVES, T.LEAVES], swatch: '#58b83c' }),
  block('Stem', {
    climbable: true,
    grows: true,
    tiles: [T.STEM, T.STEM, T.STEM, T.STEM, T.STEM, T.STEM],
    swatch: '#a6e04e',
  }),
  block('Bulb', {
    grows: true,
    climbable: true,
    tiles: [T.BULB, T.BULB, T.BULB, T.BULB, T.BULB, T.BULB],
    swatch: '#c6f56a',
  }),
];

/** The face brightness baked into each vertex, by face order: top, bottom, north, south, west, east. */
export const FACE_LIGHT = [1.0, 0.55, 0.78, 0.87, 0.7, 0.91];

/** Hotbar, in key order: the pruning tool, seeds, then the block kinds in reach. */
export const SLOTS = [
  { kind: 'tool', name: 'Pruning Tool', color: '#c3ccda', hint: 'Mine and prune' },
  { kind: 'seed', name: 'Skyseed', color: '#a6e04e', hint: 'Plant on soil' },
  { kind: 'block', block: SOIL, name: 'Soil', hint: 'Place' },
  { kind: 'block', block: STONE, name: 'Stone', hint: 'Place' },
  { kind: 'block', block: STEM, name: 'Stem', hint: 'Place' },
];

/** Sky palette, day and dusk, so the frost's approach reads in the sky itself. */
export const SKY = {
  dayTop: [0.31, 0.68, 0.94],
  dayHorizon: [0.79, 0.9, 0.98],
  duskTop: [0.17, 0.22, 0.44],
  duskHorizon: [0.92, 0.55, 0.42],
  frostTop: [0.09, 0.12, 0.28],
  frostHorizon: [0.3, 0.45, 0.72],
  sun: [1.0, 0.93, 0.74],
};

/** Amber, for the crystal, the shards and the HUD's accents. */
export const AMBER = [1.0, 0.74, 0.26];
