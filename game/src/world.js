// from a seed, so the same island greets every player, every run.

export const WORLD_R = 1050;          // island radius in world units
export const WATER_Y = 1.6;           // sea level

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x, z) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function smooth(t) { return t * t * (3 - 2 * t); }
export function noise2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const a = hash2(xi, zi), b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  const u = smooth(xf), v = smooth(zf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, oct = 4) {
  let sum = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { sum += amp * noise2(x * f, z * f); amp *= 0.5; f *= 2.03; }
  return sum; // ~0..1
}
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

export const PLACES = [
  { id: 'port',      name: 'Port Aurelia',      x: -70,  z: 545,  icon: '⚓', flat: 210, h: 13,  kind: 'city',    desc: 'The lantern-lit harbour capital' },
  { id: 'millbrook', name: 'Millbrook',         x: 445,  z: 165,  icon: '🌾', flat: 150, h: 20,  kind: 'village', desc: 'A mill village on the wheat road' },
  { id: 'castle',    name: 'Castle Veyra',      x: -165, z: -285, icon: '🏰', flat: 130, h: 52,  kind: 'castle',  desc: 'Seat of the Atlas Keepers' },
  { id: 'lighthouse',name: 'Gullspire Light',   x: -640, z: 430,  icon: '🗼', flat: 90,  h: 16,  kind: 'light',   desc: 'Its beam guides the night fleet' },
  { id: 'observatory',name:'Starwatch Peak',    x: -555, z: -545, icon: '🔭', flat: 110, h: 96,  kind: 'snow',    desc: 'An observatory above the clouds' },
  { id: 'volcano',   name: 'Mount Cindervault', x: 575,  z: -530, icon: '🌋', flat: 0,   h: 0,   kind: 'volcano', desc: 'The sleeping ember mountain' },
  { id: 'grove',     name: 'Crystal Grove',     x: 85,   z: -625, icon: '💎', flat: 130, h: 26,  kind: 'grove',   desc: 'Singing crystals in a pine hollow' },
  { id: 'eldertree', name: 'The Eldertree',     x: -520, z: -60,  icon: '🌳', flat: 110, h: 24,  kind: 'forest',  desc: 'Older than the island itself' },
  { id: 'ruins',     name: 'Sunken Crown Ruins',x: 565,  z: 535,  icon: '🏛', flat: 140, h: 17,  kind: 'ruins',   desc: 'A drowned palace in the dunes' },
  { id: 'lake',      name: 'Mirror Lake',       x: 185,  z: -55,  icon: '💧', flat: 0,   h: 0,   kind: 'lake',    desc: 'Still water, one old bridge' },
  { id: 'farm',      name: 'Honeyfield Farm',   x: 215,  z: 470,  icon: '🐑', flat: 150, h: 17,  kind: 'farm',    desc: 'Sheep, wheat and very good honey' },
  { id: 'camp',      name: 'Ember Camp',        x: 395,  z: -335, icon: '⛺', flat: 90,  h: 30,  kind: 'camp',    desc: 'Prospectors at the volcano foot' },
];
export const placeById = (id) => PLACES.find((p) => p.id === id);

export const ROADS = [
  [[-70,545], [60,520], [215,470], [360,360], [445,165]],                 // port -> farm -> millbrook
  [[-70,545], [-150,400], [-120,210], [-60,40], [-165,-285]],             // port -> castle
  [[-60,40], [60,-20], [185,-55], [320,40], [445,165]],                   // castle road -> lake -> millbrook
  [[445,165], [500,340], [565,535]],                                        // millbrook -> ruins
  [[445,165], [430,-80], [395,-335], [480,-450], [575,-530]],             // millbrook -> ember camp -> volcano
  [[-165,-285], [-330,-420], [-555,-545]],                                  // castle -> observatory
  [[-165,-285], [-40,-470], [85,-625]],                                     // castle -> crystal grove
  [[-70,545], [-330,520], [-640,430]],                                      // port -> lighthouse
  [[-120,210], [-330,90], [-520,-60]],                                      // west forest road
  [[185,-55], [150,-300], [85,-625]],                                       // lake -> grove
  [[215,470], [400,520], [565,535]],                                        // farm -> ruins coast road
];
const ROAD_SEGMENTS = [];
for (const road of ROADS) {
  for (let i = 0; i < road.length - 1; i++) {
    const [ax, az] = road[i], [bx, bz] = road[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 26));
    for (let j = 0; j < n; j++) {
      ROAD_SEGMENTS.push([
        lerp(ax, bx, j / n), lerp(az, bz, j / n),
        lerp(ax, bx, (j + 1) / n), lerp(az, bz, (j + 1) / n),
      ]);
    }
  }
}
const ROAD_GRID = new Map();
{
  const cell = 90;
  ROAD_SEGMENTS.forEach(([ax, az, bx, bz], i) => {
    const minX = Math.floor((Math.min(ax, bx) - 50) / cell), maxX = Math.floor((Math.max(ax, bx) + 50) / cell);
    const minZ = Math.floor((Math.min(az, bz) - 50) / cell), maxZ = Math.floor((Math.max(az, bz) + 50) / cell);
    for (let gx = minX; gx <= maxX; gx++) for (let gz = minZ; gz <= maxZ; gz++) {
      const k = gx + ',' + gz;
      if (!ROAD_GRID.has(k)) ROAD_GRID.set(k, []);
      ROAD_GRID.get(k).push(i);
    }
  });
}
export function nearestRoadPoint(x, z) {
  const cell = 90;
  const gx = Math.floor(x / cell), gz = Math.floor(z / cell);
  let best = null, bestD = 1e9;
  const seen = new Set();
  for (let ix = gx - 1; ix <= gx + 1; ix++) for (let iz = gz - 1; iz <= gz + 1; iz++) {
    for (const i of ROAD_GRID.get(ix + ',' + iz) || []) {
      if (seen.has(i)) continue;
      seen.add(i);
      const [ax, az, bx, bz] = ROAD_SEGMENTS[i];
      const dx = bx - ax, dz = bz - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const px = ax + dx * t, pz = az + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) { bestD = d; best = { x: px, z: pz, d }; }
    }
  }
  return best && bestD <= 60 ? best : { x, z, d: 999 };
}

const PEAKS = [
  [-555,-545,92,300], [-700,-430,74,260], [-420,-680,70,250], // snow range
  [-165,-285,34,240],                                                // castle hill
  [-520,-60,16,220], [85,-625,18,230],                            // eldertree / grove rises
  [760,-180,40,240], [-820,120,34,230],                           // coastal shoulders
];
function baseHeight(x, z) {
  const r = Math.hypot(x, z) / WORLD_R;
  let h = -16 + 52 * Math.max(0, 1 - Math.pow(r, 2.1));
  h += (fbm(x * 0.0035 + 7, z * 0.0035 + 3) - 0.5) * 30 * clamp(1.15 - r, 0, 1);
  h += (fbm(x * 0.016, z * 0.016) - 0.5) * 5;
  for (const [px, pz, ph, pr] of PEAKS) {
    const d = Math.hypot(x - px, z - pz) / pr;
    if (d < 1.6) h += ph * Math.exp(-d * d * 2.1);
  }
  const vd = Math.hypot(x - 575, z + 530);
  if (vd < 430) {
    const cone = 108 * Math.pow(Math.max(0, 1 - vd / 430), 1.35);
    const crater = vd < 62 ? -26 * (1 - vd / 62) : 0;
    h += cone + crater;
  }
  const desert = clamp((x - 240) / 260, 0, 1) * clamp((z - 240) / 260, 0, 1);
  if (desert > 0) h += desert * (Math.sin(x * 0.021 + z * 0.013) * 3.2 + (fbm(x * 0.01, z * 0.01) - 0.5) * 7);
  const ld = Math.hypot(x - 185, z + 55);
  if (ld < 190) h = lerp(-3.5, h, smooth(clamp((ld - 95) / 95, 0, 1)));
  for (const p of PLACES) {
    if (!p.flat) continue;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.flat) h = lerp(p.h, h, smooth(clamp((d - p.flat * 0.45) / (p.flat * 0.55), 0, 1)));
  }
  const bayD = Math.hypot((x + 70) / 285, (z - 795) / 175);
  if (bayD < 1) h = lerp(-5, h, smooth(clamp((bayD - 0.52) / 0.48, 0, 1)));
  return h;
}
const heightCache = new Map();
export function heightAt(x, z) {
  const qx = Math.round(x * 2) / 2, qz = Math.round(z * 2) / 2;
  const key = qx + ',' + qz;
  const cached = heightCache.get(key);
  if (cached !== undefined) return cached;
  let h = baseHeight(qx, qz);
  const nr = nearestRoadPoint(qx, qz);
  if (nr.d < 30) {
    const target = baseHeight(nr.x, nr.z);
    h = lerp(target, h, smooth(clamp((nr.d - 9) / 21, 0, 1)));
  }
  if (heightCache.size > 90000) heightCache.clear();
  heightCache.set(key, h);
  return h;
}
export function slopeAt(x, z) {
  const e = 6;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

export function biomeAt(x, z, h) {
  if (h < WATER_Y + 0.4) return 'shallows';
  const desert = clamp((x - 260) / 240, 0, 1) * clamp((z - 260) / 240, 0, 1);
  const vd = Math.hypot(x - 575, z + 530);
  if (vd < 200 && h > 34) return vd < 66 ? 'lava' : 'basalt';
  if (h > 64 || (x < -330 && z < -330 && h > 46)) return 'snow';
  if (desert > 0.45) return 'desert';
  if (h < WATER_Y + 2.6) return 'beach';
  const port = placeById('port'), mill = placeById('millbrook'), farm = placeById('farm');
  if (dist2d(x, z, port.x, port.z) < 122) return 'city';
  if (dist2d(x, z, mill.x, mill.z) < 105) return 'village';
  if (dist2d(x, z, farm.x, farm.z) < 135) return 'fields';
  const moist = fbm(x * 0.0022 + 31, z * 0.0022 + 11);
  if (moist > 0.56 || (x < -300 && z < 160)) return 'forest';
  if (h > 40) return 'highland';
  return 'meadow';
}
const GROUND = {
  shallows: [0.36,0.72,0.68], beach: [0.93,0.82,0.58], desert: [0.94,0.74,0.44],
  snow: [0.95,0.97,1.0], basalt: [0.30,0.27,0.30], lava: [0.98,0.42,0.12],
  city: [0.68,0.63,0.56], village: [0.76,0.66,0.48], fields: [0.85,0.72,0.34],
  forest: [0.27,0.55,0.32], highland: [0.56,0.64,0.43], meadow: [0.45,0.74,0.38],
};
export function groundColor(x, z, h, triSeed) {
  const biome = biomeAt(x, z, h);
  let c = GROUND[biome].slice();
  if (biome === 'fields') {
    const cell = hash2(Math.floor(x / 46), Math.floor(z / 46));
    c = cell < 0.4 ? [0.88,0.74,0.32] : cell < 0.7 ? [0.52,0.72,0.30] : [0.70,0.55,0.30];
  }
  if (biome === 'shallows') {
    const depth = clamp((WATER_Y - h) / 14, 0, 1);
    c = [lerp(0.45, 0.05, depth), lerp(0.80, 0.34, depth), lerp(0.74, 0.52, depth)];
  }
  const patch = hash2(Math.floor(x / 26), Math.floor(z / 26));
  const grain = hash2(Math.floor(x / 7), Math.floor(z / 7));
  if (biome === 'grass' || biome === 'forest') {
    c = patch < 0.34 ? [0.34,0.66,0.30] : patch < 0.72 ? [0.44,0.76,0.34] : [0.58,0.80,0.36];
    if (grain > 0.93) c = [0.96,0.86,0.44];
  } else if (biome === 'snow') {
    c = grain > 0.90 ? [1,1,1] : patch < 0.4 ? [0.86,0.91,0.99] : [0.93,0.96,1];
  } else if (biome === 'desert' || biome === 'beach') {
    const ripple = 0.94 + Math.sin(x * 0.55 + z * 0.22) * 0.06;
    c = [c[0] * ripple, c[1] * ripple, c[2] * (2 - ripple)];
    if (grain > 0.94) c = [0.72,0.58,0.42];
  } else if (biome === 'rock' || biome === 'basalt') {
    const strata = 0.88 + (Math.floor(h / 9) % 3) * 0.09;
    c = [c[0] * strata, c[1] * strata, c[2] * strata];
  } else if (biome === 'crystal') {
    if (grain > 0.88) c = [0.78,0.62,0.98];
  }
  // shoreline foam band + wet sand darkening
  if (h > WATER_Y - 1.2 && h < WATER_Y + 2.6 && biome !== 'shallows') {
    const foam = 0.5 + 0.5 * Math.sin(x * 0.9 + z * 0.7);
    c = [lerp(c[0], 0.97, 0.55 * foam), lerp(c[1], 0.98, 0.55 * foam), lerp(c[2], 0.96, 0.55 * foam)];
  }
  if (biome === 'forest' && grain > 0.80) c = [0.20,0.52,0.34];
  if (biome === 'grass' && patch > 0.86) c = [0.72,0.84,0.40];
  const v = 0.88 + hash2(triSeed, triSeed * 7 + 1) * 0.24;
  return [clamp(c[0] * v, 0, 1), clamp(c[1] * v, 0, 1), clamp(c[2] * v, 0, 1)];
}

const WALL_PALETTE = [
  [0.96,0.90,0.78], [0.94,0.80,0.66], [0.88,0.92,0.94], [0.96,0.84,0.72],
  [0.84,0.90,0.80], [0.95,0.88,0.82], [0.90,0.82,0.90],
];
const ROOF_PALETTE = [
  [0.78,0.32,0.24], [0.24,0.44,0.62], [0.30,0.58,0.50],
  [0.85,0.55,0.22], [0.55,0.36,0.62], [0.72,0.28,0.34],
];

export function buildWorld() {
  const rand = mulberry32(20261224);
  const buildings = [];   // {x,z,w,d,h,rot,wall,roof,kind}
  const props = [];       // {kind,x,z,rot,scale,color,variant}
  const colliders = [];   // {x,z,r}
  const addBuilding = (b) => { buildings.push(b); colliders.push({ x: b.x, z: b.z, r: Math.max(b.w, b.d) * 0.52 }); };
  const addProp = (p, collideR = 0) => { props.push(p); if (collideR) colliders.push({ x: p.x, z: p.z, r: collideR }); };

  const port = placeById('port');
  for (let gx = -4; gx <= 4; gx++) for (let gz = -3; gz <= 3; gz++) {
    if (rand() < 0.22) continue;
    const x = port.x + gx * 34 + (rand() - 0.5) * 10;
    const z = port.z + gz * 34 + (rand() - 0.5) * 10;
    if (dist2d(x, z, port.x, port.z) < 42) continue;              // market plaza
    if (heightAt(x, z) < WATER_Y + 2) continue;
    const tall = clamp(1.15 - dist2d(x, z, port.x, port.z) / 190, 0.25, 1);
    addBuilding({
      x, z, w: 15 + rand() * 9, d: 15 + rand() * 9,
      h: 13 + rand() * 30 * tall, rot: (rand() < 0.5 ? 0 : Math.PI / 2) + (rand() - 0.5) * 0.12,
      wall: WALL_PALETTE[(rand() * WALL_PALETTE.length) | 0],
      roof: ROOF_PALETTE[(rand() * ROOF_PALETTE.length) | 0],
      kind: rand() < 0.3 ? 'tower' : 'house',
    });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addProp({ kind: 'stall', x: port.x + Math.cos(a) * 30, z: port.z + Math.sin(a) * 30, rot: -a, scale: 1, variant: i }, 4);
  }
  addProp({ kind: 'fountain', x: port.x, z: port.z, rot: 0, scale: 1 }, 8);
  addProp({ kind: 'clocktower', x: port.x + 52, z: port.z - 46, rot: 0.4, scale: 1 }, 9);
  for (let i = 0; i < 5; i++) {
    const x = port.x - 90 + i * 44, z = port.z + 148;
    addProp({ kind: 'dock', x, z, rot: 0, scale: 1 });
    addProp({ kind: 'boat', x: x + 12, z: z + 34, rot: rand() * 0.6 - 0.3, scale: 0.9 + rand() * 0.4, variant: i }, 7);
    for (let j = 0; j < 3; j++) addProp({ kind: 'crate', x: x - 10 + rand() * 20, z: z - 14 + rand() * 8, rot: rand() * 3, scale: 0.8 + rand() * 0.7 }, 2.4);
  }
  const beacons = [
    { x: port.x - 158, z: port.z + 78 }, { x: port.x + 6, z: port.z + 122 }, { x: port.x + 162, z: port.z + 72 },
  ];
  for (const b of beacons) addProp({ kind: 'beacon', x: b.x, z: b.z, rot: 0, scale: 1 }, 4);

  const mill = placeById('millbrook');
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2, r = 34 + rand() * 78;
    const x = mill.x + Math.cos(a) * r, z = mill.z + Math.sin(a) * r;
    if (nearestRoadPoint(x, z).d < 17) continue;
    addBuilding({
      x, z, w: 13 + rand() * 6, d: 12 + rand() * 6, h: 9 + rand() * 7,
      rot: rand() * Math.PI, wall: WALL_PALETTE[(rand() * 4) | 0],
      roof: ROOF_PALETTE[(rand() * ROOF_PALETTE.length) | 0], kind: 'cottage',
    });
  }
  addProp({ kind: 'windmill', x: mill.x - 58, z: mill.z - 66, rot: 0.7, scale: 1 }, 8);
  addProp({ kind: 'well', x: mill.x, z: mill.z, rot: 0, scale: 1 }, 4);

  const farm = placeById('farm');
  addBuilding({ x: farm.x - 40, z: farm.z - 30, w: 30, d: 20, h: 15, rot: 0.3, wall: [0.72,0.30,0.24], roof: [0.45,0.32,0.24], kind: 'barn' });
  addBuilding({ x: farm.x + 34, z: farm.z + 18, w: 16, d: 14, h: 10, rot: -0.2, wall: WALL_PALETTE[0], roof: ROOF_PALETTE[3], kind: 'cottage' });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    addProp({ kind: 'fence', x: farm.x + 62 + Math.cos(a) * 44, z: farm.z - 34 + Math.sin(a) * 34, rot: -a + Math.PI / 2, scale: 1 });
  }
  for (let i = 0; i < 40; i++) {
    addProp({ kind: 'hay', x: farm.x + (rand() - 0.5) * 210, z: farm.z + (rand() - 0.5) * 170, rot: rand() * 3, scale: 0.8 + rand() * 0.6 });
  }

  const castle = placeById('castle');
  addProp({ kind: 'castle', x: castle.x, z: castle.z, rot: 0.5, scale: 1 }, 30);
  const light = placeById('lighthouse');
  addProp({ kind: 'lighthouse', x: light.x, z: light.z, rot: 0, scale: 1 }, 9);
  addBuilding({ x: light.x + 30, z: light.z + 16, w: 15, d: 13, h: 9, rot: 0.4, wall: WALL_PALETTE[2], roof: ROOF_PALETTE[0], kind: 'cottage' });
  const obs = placeById('observatory');
  addProp({ kind: 'observatory', x: obs.x, z: obs.z, rot: -0.6, scale: 1 }, 13);
  const elder = placeById('eldertree');
  addProp({ kind: 'eldertree', x: elder.x, z: elder.z, rot: 0, scale: 1 }, 11);
  const ruins = placeById('ruins');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    addProp({ kind: 'column', x: ruins.x + Math.cos(a) * 52, z: ruins.z + Math.sin(a) * 52, rot: a, scale: 0.55 + rand() * 0.75, variant: i }, 3.4);
  }
  addProp({ kind: 'pyramid', x: ruins.x, z: ruins.z, rot: 0.4, scale: 1 }, 26);
  for (let i = 0; i < 6; i++) {
    addProp({ kind: 'tent', x: ruins.x - 96 + rand() * 40, z: ruins.z - 70 + rand() * 44, rot: rand() * 3, scale: 1, variant: i }, 5);
  }
  const camp = placeById('camp');
  for (let i = 0; i < 7; i++) {
    addProp({ kind: 'tent', x: camp.x + (rand() - 0.5) * 96, z: camp.z + (rand() - 0.5) * 80, rot: rand() * 3, scale: 0.9 + rand() * 0.4, variant: i + 2 }, 5);
  }
  addProp({ kind: 'campfire', x: camp.x, z: camp.z, rot: 0, scale: 1 }, 3);
  addProp({ kind: 'bridge', x: 185, z: -55, rot: Math.atan2(320 - 60, 40 + 20), scale: 1 });
  addProp({ kind: 'dock', x: 118, z: 6, rot: 1.2, scale: 0.8 });
  addProp({ kind: 'boat', x: 104, z: 22, rot: 0.8, scale: 0.85, variant: 3 }, 7);

  let placedTrees = 0;
  for (let i = 0; i < 5200 && placedTrees < 1050; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 980;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h < WATER_Y + 1.6 || slopeAt(x, z) > 0.85) continue;
    if (nearestRoadPoint(x, z).d < 15) continue;
    const biome = biomeAt(x, z, h);
    let kind = null, density = 0;
    if (biome === 'forest') { kind = rand() < 0.55 ? 'pine' : 'roundtree'; density = 0.92; }
    else if (biome === 'meadow' || biome === 'highland') { kind = rand() < 0.8 ? 'roundtree' : 'pine'; density = 0.34; }
    else if (biome === 'beach') { kind = 'palm'; density = 0.4; }
    else if (biome === 'desert') { kind = 'cactus'; density = 0.3; }
    else if (biome === 'snow') { kind = 'snowpine'; density = 0.5; }
    else if (biome === 'fields' || biome === 'village') { kind = 'roundtree'; density = 0.16; }
    if (!kind || rand() > density) continue;
    if (PLACES.some((p) => p.flat && dist2d(x, z, p.x, p.z) < p.flat * 0.42)) continue;
    addProp({ kind, x, z, rot: rand() * Math.PI * 2, scale: 0.8 + rand() * 0.75, variant: (rand() * 4) | 0 }, 2.2);
    placedTrees++;
  }
  const grove = placeById('grove');
  for (let i = 0; i < 34; i++) {
    const a = rand() * Math.PI * 2, r = 12 + rand() * 105;
    addProp({ kind: 'crystal', x: grove.x + Math.cos(a) * r, z: grove.z + Math.sin(a) * r, rot: rand() * 3, scale: 0.7 + rand() * 1.7, variant: i % 3 }, 2.6);
  }
  for (let i = 0; i < 260; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 980;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h < WATER_Y + 0.8 || nearestRoadPoint(x, z).d < 11) continue;
    addProp({ kind: 'rock', x, z, rot: rand() * 3, scale: 0.6 + rand() * 1.9, variant: (rand() * 3) | 0 }, 2.4);
  }
  for (let i = 0; i < 1500; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 940;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = heightAt(x, z);
    const biome = biomeAt(x, z, h);
    if (!['meadow', 'forest', 'fields', 'village', 'highland'].includes(biome)) continue;
    addProp({ kind: rand() < 0.42 ? 'flowers' : 'grass', x, z, rot: rand() * 3, scale: 0.8 + rand() * 0.9, variant: (rand() * 5) | 0 });
  }
  for (const p of [port, mill]) {
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2, r = 26 + rand() * 105;
      addProp({ kind: 'lamp', x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r, rot: 0, scale: 1 }, 1.2);
    }
  }
  const junctions = [[-60,40], [60,-20], [320,40], [215,470], [445,165], [-120,210], [430,-80]];
  for (const [x, z] of junctions) addProp({ kind: 'signpost', x: x + 12, z: z + 8, rot: rand() * 3, scale: 1 }, 1.4);

  return { buildings, props, colliders, beacons };
}

export function shardSpots() {
  const rand = mulberry32(777);
  const spots = [];
  for (const p of PLACES) {
    for (let i = 0; i < 3; i++) {
      const a = rand() * Math.PI * 2, r = 46 + rand() * 120;
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (heightAt(x, z) > WATER_Y + 1) spots.push({ x, z });
    }
  }
  return spots;
}
export function coinTrails() {
  const coins = [];
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1];
      const n = Math.floor(Math.hypot(bx - ax, bz - az) / 34);
      for (let j = 1; j < n; j += 2) {
        coins.push({ x: lerp(ax, bx, j / n), z: lerp(az, bz, j / n) });
      }
    }
  }
  return coins;
}
