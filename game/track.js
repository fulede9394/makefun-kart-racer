'use strict';
/* Cinder Circuit track data: a sunset coastal loop built from road
   segments. Each segment knows its curve, height, colours and the
   scenery standing beside it. Pure data + builders, no rendering. */

const SEG_LEN = 200;          // world units per road segment
const RUMBLE = 3;             // segments per colour band
const ROAD_HALF = 2100;       // half the road width in world units
const DRAW_DIST = 190;        // segments drawn ahead
const CAMERA_H = 1150;
const CAMERA_DEPTH = 0.84;    // 1 / tan(fov/2)
const PLAYER_Z = CAMERA_H * CAMERA_DEPTH;
const MAX_SPEED = SEG_LEN * 62;          // 12400 units/s
const TOTAL_LAPS = 3;
const START_SEG = 24;                    // checkered line segment index
const GRID_Z = (START_SEG - 12) * SEG_LEN; // player grid slot

const PALETTE = {
  light: { road: '#565664', grass: '#2e8f76', sand: '#e8c98f', rumble: '#f4f1e6', lane: '#ffe9b0' },
  dark:  { road: '#4c4c58', grass: '#27826a', sand: '#dfc084', rumble: '#d94f3d', lane: '' },
};

/* The seven rivals: name, kart colour, helmet colour, top-speed skill. */
const RIVALS = [
  { name: 'MIRA',  body: '#e2543e', trim: '#ffd98a', skill: 0.985 },
  { name: 'JUNIPER', body: '#2fae72', trim: '#eafff2', skill: 0.965 },
  { name: 'COBALT', body: '#3e7fe2', trim: '#d6ecff', skill: 0.95 },
  { name: 'PLUM',  body: '#9b4de2', trim: '#ffd6f4', skill: 0.935 },
  { name: 'SOL',   body: '#f2b63c', trim: '#5a3200', skill: 0.92 },
  { name: 'TEAL',  body: '#22b8b0', trim: '#e2fffc', skill: 0.905 },
  { name: 'ROSE',  body: '#e24d8a', trim: '#ffe3ef', skill: 0.89 },
];
const PLAYER_LOOK = { name: 'YOU', body: '#ff7a1a', trim: '#fff3d6' };

/* Items that can come out of a floating item box. */
const ITEMS = {
  turbo:  { label: 'TURBO BOOST', short: 'TURBO', color: '#ff9d3c', glyph: '»' },
  shield: { label: 'AEGIS SHIELD', short: 'SHIELD', color: '#4dc9e2', glyph: '◉' },
  oil:    { label: 'OIL SLICK', short: 'OIL', color: '#8a6de2', glyph: '●' },
  spark:  { label: 'HOMING SPARK', short: 'SPARK', color: '#ffe14d', glyph: 'ϟ' },
};
const ITEM_KEYS = Object.keys(ITEMS);

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function easeInOut(a, b, t) {
  return a + (b - a) * ((-Math.cos(t * Math.PI) / 2) + 0.5);
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { y: lastY(segments), z: n * SEG_LEN }, camera: {}, screen: {} },
    p2: { world: { y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
    color: Math.floor(n / RUMBLE) % 2 ? PALETTE.dark : PALETTE.light,
    sprites: [],
    boxes: [],
    fog: 0,
    clip: 0,
    looped: false,
  });
}

/* One stretch of road: ease the curve in, hold it, ease it out,
   while the height glides from the current y to endY. */
function addRoad(segments, enter, hold, leave, curve, endY) {
  const startY = lastY(segments);
  const total = enter + hold + leave;
  let n;
  for (n = 0; n < enter; n++) {
    addSegment(segments, curve * (n / enter),
      easeInOut(startY, endY, n / total));
  }
  for (n = 0; n < hold; n++) {
    addSegment(segments, curve,
      easeInOut(startY, endY, (enter + n) / total));
  }
  for (n = 0; n < leave; n++) {
    addSegment(segments, curve * (1 - n / leave),
      easeInOut(startY, endY, (enter + hold + n) / total));
  }
}

function addSprite(segments, index, kind, offset, scale) {
  const seg = segments[((index % segments.length) + segments.length) % segments.length];
  seg.sprites.push({ kind, offset, scale: scale || 1 });
}

function addItemRow(segments, index, offsets) {
  const seg = segments[((index % segments.length) + segments.length) % segments.length];
  for (const offset of offsets) seg.boxes.push({ offset, taken: 0 });
}

/* Deterministic little RNG so scenery is the same every load. */
function seeded(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Build the whole Cinder Circuit loop and dress it with scenery. */
function buildTrack() {
  const segments = [];
  // Start straight past the grandstand, gentle first bend.
  addRoad(segments, 25, 30, 25, 0, 0);
  addRoad(segments, 30, 30, 30, 1.6, 600);      // lighthouse rise
  addRoad(segments, 25, 25, 25, -2.4, 200);     // cliff sweeper left
  addRoad(segments, 20, 20, 20, 0, -400);       // dip to the shore
  addRoad(segments, 35, 35, 35, 3.4, 300);      // long harbour right
  addRoad(segments, 25, 25, 25, -1.2, 900);     // climb
  addRoad(segments, 30, 30, 30, -4.2, 500);     // hairpin-ish left
  addRoad(segments, 20, 30, 20, 0, 0);          // palm straight
  addRoad(segments, 30, 25, 30, 2.6, -600);     // downhill right
  addRoad(segments, 25, 25, 25, -3.2, 0);       // S-bend entry
  addRoad(segments, 25, 25, 25, 3.2, 400);      // S-bend exit
  addRoad(segments, 30, 40, 30, -1.8, 0);       // run to the line
  // Close the loop: heights must meet the first segment again.
  const firstY = segments[0].p1.world.y;
  const last = segments[segments.length - 1];
  last.p2.world.y = firstY;

  const rand = seeded(20261222);
  const kinds = ['palm', 'palm', 'rock', 'lantern', 'palm', 'rock', 'banner'];
  for (let i = 6; i < segments.length; i += 2) {
    if (Math.abs(i - START_SEG) < 16) continue; // keep the start clear
    const side = rand() < 0.5 ? -1 : 1;
    const kind = kinds[Math.floor(rand() * kinds.length)];
    addSprite(segments, i, kind, side * (1.9 + rand() * 1.6), 0.8 + rand() * 0.7);
    if (rand() < 0.4) {
      addSprite(segments, i + 1, kinds[Math.floor(rand() * kinds.length)],
        -side * (2.1 + rand() * 1.8), 0.8 + rand() * 0.6);
    }
  }
  // Start/finish dressing: gantry, grandstands, flags, billboards.
  addSprite(segments, START_SEG, 'gantry', 0, 1);
  addSprite(segments, START_SEG - 8, 'grandstand', -3.4, 1.15);
  addSprite(segments, START_SEG + 6, 'grandstand', 3.4, 1.0);
  addSprite(segments, START_SEG - 2, 'flag', -1.7, 1);
  addSprite(segments, START_SEG - 2, 'flag', 1.7, 1);
  addSprite(segments, START_SEG + 40, 'billboard', -2.6, 1);
  addSprite(segments, 210, 'billboard', 2.6, 1);
  addSprite(segments, 430, 'billboard', -2.6, 1);
  addSprite(segments, 640, 'billboard', 2.6, 1);

  // Item box rows: three floating boxes across the road.
  const rows = [80, 145, 210, 275, 340, 405, 470, 535, 600, 665, 730, 795, 860, 925];
  for (const row of rows) addItemRow(segments, row, [-0.62, 0, 0.62]);

  return {
    segments,
    length: segments.length * SEG_LEN,
    itemRows: rows,
  };
}
