// gameplay.js — Aurelia's living systems: the twelve-task Atlas chain,

import {
  PLACES, ROADS, WATER_Y, buildWorld, placeById, heightAt, biomeAt,
  nearestRoadPoint, shardSpots, coinTrails, clamp, lerp, dist2d, mulberry32,
} from './world.js';

const SAVE_KEY = 'aurelia-drift-save-v1';

const NPC_DEFS = [
  { id: 'mayor', name: 'Mayor Ondine', place: 'port', dx: 16, dz: 12, tunic: [0.30,0.38,0.78], hat: 'cap', hatColor: [0.96,0.78,0.30], dress: true, still: true,
    lines: ['Port Aurelia runs on lanterns, salt and stubbornness.'] },
  { id: 'fisher', name: 'Old Bram the Fisher', place: 'port', dx: -46, dz: 96, tunic: [0.24,0.52,0.62], hat: 'cap', hatColor: [0.88,0.66,0.30],
    lines: ['Three harbour beacons, and every one sulking dark.'] },
  { id: 'miller', name: 'Petra the Miller', place: 'millbrook', dx: -20, dz: -14, tunic: [0.88,0.58,0.28], dress: true, still: true,
    lines: ['The windmill sings when the wheat road wind is right.'] },
  { id: 'farmer', name: 'Tam Honeyfield', place: 'farm', dx: 10, dz: 8, tunic: [0.46,0.62,0.30], hat: 'explorer',
    lines: ['Coins roll down the old roads if you follow them long enough.'] },
  { id: 'keeper', name: 'Keeper Sable', place: 'castle', dx: 0, dz: 58, tunic: [0.34,0.30,0.62], hat: 'hood', still: true,
    lines: ['Castle Veyra keeps the Atlas Heart until the island is whole.'] },
  { id: 'hermit', name: 'Wren of the Eldertree', place: 'eldertree', dx: 18, dz: 22, tunic: [0.30,0.56,0.34], hat: 'hood', hatColor: [0.24,0.46,0.28], still: true,
    lines: ['The Eldertree heard the map tear. It is still humming.'] },
  { id: 'astronomer', name: 'Dr. Ilse Starwatch', place: 'observatory', dx: 26, dz: 24, tunic: [0.52,0.40,0.78], hat: 'cap', hatColor: [0.30,0.34,0.66], still: true,
    lines: ['Ring the summit bell and the whole island looks up.'] },
  { id: 'prospector', name: 'Gus Emberhand', place: 'camp', dx: 8, dz: 10, tunic: [0.72,0.42,0.24], hat: 'explorer', still: true,
    lines: ['Ember stones glow near Cindervault. Gloves recommended.'] },
  { id: 'nomad', name: 'Sahara-of-Two-Wells', place: 'ruins', dx: -70, dz: -48, tunic: [0.92,0.72,0.40], hat: 'hood', hatColor: [0.96,0.86,0.62], still: true,
    lines: ['The Sunken Crown had a harbour once. The dunes kept it.'] },
  { id: 'lampkeeper', name: 'Noor Gullspire', place: 'lighthouse', dx: 24, dz: 20, tunic: [0.86,0.34,0.32], hat: 'cap', hatColor: [0.96,0.94,0.90], still: true,
    lines: ['Gullspire Light has never missed a night. Until now.'] },
  { id: 'singer', name: 'Lyra Crystal-Singer', place: 'grove', dx: 14, dz: 18, tunic: [0.62,0.48,0.92], dress: true, still: true,
    lines: ['The grove crystals harmonise at dusk. Listen.'] },
];
const AMBIENT_NAMES = ['Moss', 'Juniper', 'Clove', 'Alder', 'Sorrel', 'Briar', 'Tansy', 'Rowan',
  'Hazel', 'Flint', 'Marigold', 'Cedar', 'Poppy', 'Basil', 'Fern', 'Onyx'];
const AMBIENT_LINES = [
  'Fine day for the wheat road.', 'Seen the airship? It waves back.',
  'The route ribbon never lies. Mostly.', 'I found a sun shard by the lake once.',
  'Sail-carts, skiffs, sore feet — Aurelia provides.', 'Castle Veyra looks close until you walk it.',
  'Rain makes the crystals sing louder.', 'Mind the deer. They own the forest.',
];

export const QUESTS = [
  { title: 'The Torn Atlas', reward: 20 },
  { title: 'Five Sun Shards', reward: 30 },
  { title: 'A Parcel for Petra', reward: 40 },
  { title: 'Three Dark Beacons', reward: 50 },
  { title: 'The Mirror Lake Circuit', reward: 60 },
  { title: 'Crystal Blooms', reward: 70 },
  { title: 'Wren’s Riddle', reward: 40 },
  { title: 'Ring the Summit Bell', reward: 80 },
  { title: 'Ember Stones', reward: 90 },
  { title: 'Medicine for the Dunes', reward: 90 },
  { title: 'Light Gullspire', reward: 110 },
  { title: 'The Atlas Heart', reward: 200 },
];

function questObjective(G) {
  const q = G.questIndex, d = G.questData;
  const P = (id) => placeById(id);
  switch (q) {
    case 0: return { x: P('port').x + 16, z: P('port').z + 12, text: 'Speak with Mayor Ondine in Port Aurelia', npc: 'mayor' };
    case 1: return { x: 60, z: 330, text: `Gather sun shards in the meadows (${Math.min(5, d.count || 0)}/5)` };
    case 2: return d.picked
      ? { x: P('millbrook').x - 20, z: P('millbrook').z - 14, text: 'Deliver the parcel to Petra in Millbrook', npc: 'miller' }
      : { x: P('port').x + 16, z: P('port').z + 12, text: 'Collect the parcel from Mayor Ondine', npc: 'mayor' };
    case 3: {
      const next = G.world.beacons.find((b) => !G.beaconLit.some((l) => dist2d(l.x, l.z, b.x, b.z) < 4));
      return next
        ? { x: next.x, z: next.z, text: `Light the harbour beacons (${G.beaconLit.length}/3) — press F` }
        : { x: P('port').x - 46, z: P('port').z + 96, text: 'Tell Old Bram the beacons burn', npc: 'fisher' };
    }
    case 4: {
      const cp = RACE_CHECKPOINTS[d.cp || 0];
      return cp
        ? { x: cp.x, z: cp.z, text: `Race the Mirror Lake circuit — checkpoint ${(d.cp || 0) + 1}/6${d.raceTime != null ? ` · ${Math.max(0, Math.ceil(d.raceTime))}s` : ''}` }
        : { x: P('millbrook').x - 20, z: P('millbrook').z - 14, text: 'Report your circuit time to Petra', npc: 'miller' };
    }
    case 5: return (d.count || 0) >= 4
      ? { x: P('grove').x + 14, z: P('grove').z + 18, text: 'Bring the crystal blooms to Lyra', npc: 'singer' }
      : { x: P('grove').x, z: P('grove').z, text: `Gather crystal blooms in the Crystal Grove (${d.count || 0}/4)` };
    case 6: return { x: P('eldertree').x + 18, z: P('eldertree').z + 22, text: 'Seek Wren beneath the Eldertree', npc: 'hermit' };
    case 7: return d.rung
      ? { x: P('observatory').x + 26, z: P('observatory').z + 24, text: 'Return to Dr. Ilse at Starwatch Peak', npc: 'astronomer' }
      : { x: P('observatory').x, z: P('observatory').z, text: 'Climb Starwatch Peak and ring the summit bell (F)' };
    case 8: return (d.count || 0) >= 6
      ? { x: P('camp').x + 8, z: P('camp').z + 10, text: 'Bring the ember stones to Gus at Ember Camp', npc: 'prospector' }
      : { x: 500, z: -430, text: `Collect ember stones on Cindervault’s slopes (${d.count || 0}/6)` };
    case 9: return d.picked
      ? { x: P('ruins').x - 70, z: P('ruins').z - 48, text: 'Deliver the medicine to Sahara at the Sunken Crown', npc: 'nomad' }
      : { x: P('camp').x + 8, z: P('camp').z + 10, text: 'Pick up the medicine from Gus at Ember Camp', npc: 'prospector' };
    case 10: return G.lighthouseLit
      ? { x: P('lighthouse').x + 24, z: P('lighthouse').z + 20, text: 'Tell Noor the light burns again', npc: 'lampkeeper' }
      : { x: P('lighthouse').x, z: P('lighthouse').z, text: 'Light the Gullspire lamp (F at the tower door)' };
    case 11: return { x: P('castle').x, z: P('castle').z + 58, text: 'Place the Atlas Heart at Castle Veyra (F)' };
    default: return null;
  }
}
const RACE_CHECKPOINTS = [
  { x: 60, z: -20 }, { x: 150, z: -128 }, { x: 262, z: -110 },
  { x: 320, z: 40 }, { x: 252, z: 88 }, { x: 118, z: 52 },
];

const GRAPH_NODES = [];
const GRAPH_EDGES = new Map();
{
  const key = (x, z) => Math.round(x) + ',' + Math.round(z);
  const index = new Map();
  const nodeId = (x, z) => {
    const k = key(x, z);
    if (!index.has(k)) { index.set(k, GRAPH_NODES.length); GRAPH_NODES.push({ x, z }); }
    return index.get(k);
  };
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const a = nodeId(road[i][0], road[i][1]);
      const b = nodeId(road[i + 1][0], road[i + 1][1]);
      const w = dist2d(road[i][0], road[i][1], road[i + 1][0], road[i + 1][1]);
      if (!GRAPH_EDGES.has(a)) GRAPH_EDGES.set(a, []);
      if (!GRAPH_EDGES.has(b)) GRAPH_EDGES.set(b, []);
      GRAPH_EDGES.get(a).push({ to: b, w });
      GRAPH_EDGES.get(b).push({ to: a, w });
    }
  }
}
export function routeBetween(from, to) {
  const nearest = (p) => {
    let best = 0, bd = 1e18;
    GRAPH_NODES.forEach((n, i) => { const d = dist2d(p.x, p.z, n.x, n.z); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const start = nearest(from), goal = nearest(to);
  const dist = new Map([[start, 0]]), prev = new Map(), open = new Set([start]);
  while (open.size) {
    let cur = null, cd = 1e18;
    for (const id of open) { const d = dist.get(id); if (d < cd) { cd = d; cur = id; } }
    if (cur === goal) break;
    open.delete(cur);
    for (const e of GRAPH_EDGES.get(cur) || []) {
      const nd = cd + e.w;
      if (nd < (dist.get(e.to) ?? 1e18)) { dist.set(e.to, nd); prev.set(e.to, cur); open.add(e.to); }
    }
  }
  const path = [];
  let cur = goal;
  while (cur !== undefined && cur !== start) { path.unshift(GRAPH_NODES[cur]); cur = prev.get(cur); }
  return [{ x: from.x, z: from.z }, ...path, { x: to.x, z: to.z }];
}

export function createGame() {
  const world = buildWorld();
  for (const prop of world.props) prop.y = heightAt(prop.x, prop.z);
  for (const b of world.buildings) b.y = heightAt(b.x, b.z);
  const rand = mulberry32(20261224);
  const port = placeById('port');
  const G = {
    world,
    elapsed: 0,
    timeOfDay: 9.4,
    weather: 'clear',
    weatherTimer: 95,
    player: {
      x: port.x + 4, z: port.z + 44, y: heightAt(port.x + 4, port.z + 44),
      vy: 0, heading: Math.PI, speed: 0, phase: 0, inVehicle: null, grounded: true, swimming: false,
      gliding: false,
    },
    playerLook: {
      // Atlas keeper: dark travel cloak with gold trim, long scarf,
      // griffin-rider gloves, map satchel, teal crystal sword.
      tunic: [0.10,0.16,0.24], skin: [0.92,0.72,0.54],
      hat: 'none', hair: [0.32,0.20,0.12], scarf: [0.86,0.30,0.22],
      pack: [0.62,0.46,0.26], belt: [0.85,0.62,0.24],
      scale: 1.22, hero: true, robe: true,
    },
    camera: { yaw: Math.PI, pitch: 0.42, dist: 46 },
    cameraTarget: { x: port.x, y: 20, z: port.z },
    vehicles: [
      { id: 'cart-port', kind: 'cart', x: port.x + 34, z: port.z + 40, y: 0, heading: -0.7, speed: 0, wheelSpin: 0, color: [0.86,0.36,0.30], driver: false },
      { id: 'cart-mill', kind: 'cart', x: 408, z: 196, y: 0, heading: 2.4, speed: 0, wheelSpin: 0, color: [0.24,0.52,0.72], driver: false },
      { id: 'cart-dune', kind: 'cart', x: 492, z: 452, y: 0, heading: 0.9, speed: 0, wheelSpin: 0, color: [0.92,0.62,0.22], driver: false },
      { id: 'skiff', kind: 'boat', x: port.x - 24, z: port.z + 168, y: WATER_Y, heading: 3.0, speed: 0, wheelSpin: 0, color: [0.30,0.64,0.46], driver: false },
      { id: 'horse-port', kind: 'horse', x: port.x + 58, z: port.z + 18, y: 0, heading: 2.2, speed: 0, wheelSpin: 0, phase: 0, color: [0.52,0.34,0.20], driver: false },
      { id: 'horse-farm', kind: 'horse', x: 268, z: 452, y: 0, heading: -1.1, speed: 0, wheelSpin: 0, phase: 2, color: [0.88,0.84,0.78], driver: false },
      { id: 'horse-mill', kind: 'horse', x: 402, z: 228, y: 0, heading: 0.6, speed: 0, wheelSpin: 0, phase: 4, color: [0.30,0.26,0.28], driver: false },
      { id: 'griffin', kind: 'griffin', x: port.x + 30, z: port.z + 52, y: 0, heading: 2.6, speed: 0, wheelSpin: 0, phase: 0, vy: 0, color: [0.94,0.88,0.78], driver: false },
      { id: 'unicorn', kind: 'unicorn', x: -330, z: 120, y: 0, heading: 1.2, speed: 0, wheelSpin: 0, phase: 1, color: [0.96,0.94,0.98], driver: false },
    ],
    golems: [], attackCooldown: 0,
    fox: { x: port.x + 14, z: port.z + 52, heading: 0, phase: 0, speed: 0 },
    npcs: [],
    animals: [],
    birds: [],
    particles: [],
    collectibles: [],
    coins: 0, shards: 0, ultMeter: 0.35, ultUntil: 0, veyrathCrowns: { solar: 3, aurora: 3, storm: 3 }, veyrathDownUntil: 0, veyrathRoarAt: 0, perchesFound: new Set(), griffinBond: 0, achievements: new Set(), unicornBond: 0, unicornTrailAt: 0,
    hearts: 5, stamina: 1,
    questIndex: 0, questData: {},
    objective: null, routePoints: [], routeTimer: 0,
    beaconLit: [], lighthouseLit: false,
    discovered: new Set(['port']),
    dialogue: null, toast: null, banner: null,
    prompt: null, waypoint: null,
    sfx: [], stats: { distance: 0, questsDone: 0, landmarks: 1, golems: 0, fish: 0 },
    fishing: { state: 'idle', biteAt: 0, x: 0, z: 0 },
    fishInv: 0, mealUntil: 0, treasures: [], arrows: [],
    skyRings: [
      { x: -60, y: 120, z: 430, hitAt: -99 }, { x: -118, y: 150, z: 448, hitAt: -99 },
      { x: -40, y: 110, z: 120, hitAt: -99 }, { x: -165, y: 150, z: -285, hitAt: -99 },
      { x: 180, y: 105, z: -60, hitAt: -99 }, { x: 60, y: 95, z: 560, hitAt: -99 },
    ],
    targets: [
      { x: 300, z: 470, hitAt: -99 }, { x: 340, z: 430, hitAt: -99 },
      { x: 90, z: -330, hitAt: -99 }, { x: -140, z: 470, hitAt: -99 },
      { x: 470, z: 250, hitAt: -99 },
    ],
    finished: false, saveTimer: 0, interactCooldown: 0,
  };
  for (const v of G.vehicles) v.y = v.kind === 'boat' ? WATER_Y : heightAt(v.x, v.z);
  G.caravan = makeCaravan();

  const skins = [[0.98,0.80,0.62], [0.86,0.62,0.44], [0.62,0.42,0.30], [0.45,0.30,0.22]];
  const hairs = [[0.24,0.16,0.12], [0.52,0.34,0.18], [0.88,0.72,0.42], [0.72,0.72,0.74], [0.62,0.26,0.18]];
  NPC_DEFS.forEach((def, i) => {
    const p = placeById(def.place);
    G.npcs.push({
      ...def, x: p.x + def.dx, z: p.z + def.dz, homeX: p.x + def.dx, homeZ: p.z + def.dz,
      heading: rand() * Math.PI * 2, speed: 0, phase: rand() * 6, wait: rand() * 3,
      tx: p.x + def.dx, tz: p.z + def.dz, skin: skins[i % 4], hair: hairs[i % 5],
      pants: [0.38,0.34,0.40], scale: 0.96 + rand() * 0.1, questMark: false,
    });
  });
  const ambientHomes = ['port', 'port', 'port', 'millbrook', 'millbrook', 'farm', 'castle', 'camp', 'ruins', 'grove'];
  AMBIENT_NAMES.forEach((name, i) => {
    const p = placeById(ambientHomes[i % ambientHomes.length]);
    const x = p.x + (rand() - 0.5) * 130, z = p.z + (rand() - 0.5) * 130;
    G.npcs.push({
      id: 'ambient-' + i, name, x, z, homeX: x, homeZ: z, heading: rand() * 6.28,
      speed: 0, phase: rand() * 6, wait: rand() * 4, tx: x, tz: z,
      tunic: [[0.78,0.44,0.30], [0.34,0.58,0.52], [0.62,0.48,0.80], [0.88,0.70,0.34], [0.44,0.62,0.80]][i % 5],
      pants: [0.40,0.36,0.42], skin: skins[(i + 1) % 4], hair: hairs[(i + 2) % 5],
      hat: i % 4 === 0 ? 'cap' : null, hatColor: [0.8,0.4,0.3], dress: i % 3 === 0,
      scale: 0.92 + rand() * 0.16, lines: [AMBIENT_LINES[i % AMBIENT_LINES.length]], questMark: false,
    });
  });

  const farm = placeById('farm');
  for (let i = 0; i < 11; i++) {
    G.animals.push({
      kind: 'sheep', x: farm.x + 62 + (rand() - 0.5) * 66, z: farm.z - 34 + (rand() - 0.5) * 50,
      homeX: farm.x + 62, homeZ: farm.z - 34, heading: rand() * 6.28, speed: 0,
      phase: rand() * 6, wait: rand() * 4, tx: 0, tz: 0, grazing: true,
    });
  }
  for (let i = 0; i < 9; i++) {
    const spots = [[-430,-140], [-360,60], [40,-420], [-240,-420], [300,-260], [-80,120], [520,40], [-620,240], [140,260]];
    const [x, z] = spots[i];
    G.animals.push({
      kind: 'deer', x, z, homeX: x, homeZ: z, heading: rand() * 6.28, speed: 0,
      phase: rand() * 6, wait: rand() * 3, tx: x, tz: z, grazing: false,
    });
  }
  const golemSpots = [
    ['ruins', 30, 40], ['grove', -24, 30], ['camp', 42, -18],
    ['castle', -38, 74], ['eldertree', 34, -26], ['observatory', 30, 44],
  ];
  golemSpots.forEach(([placeId, dx, dz], i) => {
    const spot = placeById(placeId);
    G.golems.push({
      id: 'golem-' + i, x: spot.x + dx, z: spot.z + dz,
      homeX: spot.x + dx, homeZ: spot.z + dz, heading: rand() * 6.28,
      hp: 3, phase: rand() * 6, slamAt: 0, hurtAt: -9, respawnAt: 0, speed: 0,
    });
  });
  const treasureSpots = [
    [-420, 430], [180, -180], [560, 180], [-180, -420],
    [420, 560], [-560, -60], [60, 300], [680, -260],
  ];
  treasureSpots.forEach(([x, z], i) => {
    G.treasures.push({ id: 'treasure-' + i, x, z, dugAt: -999, value: 40 + (i % 4) * 25 });
  });
  for (let flock = 0; flock < 3; flock++) {
    for (let i = 0; i < 7; i++) {
      G.birds.push({ flock, offset: i, phase: rand() * 6.28, x: 0, y: 150, z: 0 });
    }
  }

  shardSpots().forEach((s, i) => G.collectibles.push({ id: 'shard-' + i, kind: 'shard', x: s.x, z: s.z, taken: false }));
  coinTrails().forEach((c, i) => G.collectibles.push({ id: 'coin-' + i, kind: 'coin', x: c.x, z: c.z, taken: false }));
  for (const c of G.collectibles) {
    for (let pass = 0; pass < 4; pass++) {
      const hit = world.colliders.find((col) => dist2d(c.x, c.z, col.x, col.z) < col.r + 3);
      if (!hit) break;
      const dx = c.x - hit.x, dz = c.z - hit.z;
      const d = Math.hypot(dx, dz) || 1;
      c.x = hit.x + (dx / d) * (hit.r + 6);
      c.z = hit.z + (dz / d) * (hit.r + 6);
    }
  }

  refreshObjective(G);
  return G;
}

export function refreshObjective(G) {
  G.objective = G.questIndex < QUESTS.length ? questObjective(G) : null;
  if (G.objective && G.objective.npc) {
    const npc = G.npcs.find((n) => n.id === G.objective.npc);
    if (npc) { G.objective.x = npc.x; G.objective.z = npc.z; }
  }
  for (const n of G.npcs) n.questMark = !!(G.objective && G.objective.npc === n.id);
  const target = G.objective || G.waypoint;
  G.routePoints = target ? routeBetween(G.player, target) : [];
}
export function currentQuest(G) {
  if (G.questIndex >= QUESTS.length) {
    return { title: 'Aurelia, Whole Again', objective: 'Free-roam: find every shard and landmark', reward: 0, done: true };
  }
  const q = QUESTS[G.questIndex];
  return { title: q.title, objective: G.objective ? G.objective.text : '', reward: q.reward, done: false };
}

export function toast(G, title, sub = '', seconds = 4.2) {
  G.toast = { title, sub, until: G.elapsed + seconds };
}
export function banner(G, title, sub = '', seconds = 4.6) {
  G.banner = { title, sub, until: G.elapsed + seconds, since: G.elapsed };
}
export function burst(G, x, y, z, color, n = 26, power = 15) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, up = Math.random() * 0.9 + 0.25;
    G.particles.push({
      x, y, z, vx: Math.cos(a) * power * Math.random(), vy: up * power,
      vz: Math.sin(a) * power * Math.random(), life: 0.9 + Math.random() * 0.7,
      maxLife: 1.6, size: 0.55 + Math.random() * 0.7, color, gravity: 17,
    });
  }
}
function say(G, npc, text) {
  G.dialogue = { name: npc.name, text, started: G.elapsed, until: G.elapsed + 6.5 };
  G.sfx.push('talk');
}
function completeQuest(G) {
  const q = QUESTS[G.questIndex];
  G.coins += q.reward;
  G.stats.questsDone++;
  G.questIndex++;
  G.questData = {};
  G.sfx.push('quest');
  const p = G.player;
  burst(G, p.x, p.y + 8, p.z, [1,0.82,0.30], 42, 19);
  burst(G, p.x, p.y + 10, p.z, [0.45,0.90,1], 26, 15);
  if (G.questIndex < QUESTS.length) {
    banner(G, `Task complete — ${q.title}`, `+${q.reward} coins · Next: ${QUESTS[G.questIndex].title}`);
    spawnQuestItems(G);
  }
  refreshObjective(G);
  saveGame(G);
}
function spawnQuestItems(G) {
  G.collectibles = G.collectibles.filter((c) => c.kind === 'shard' || c.kind === 'coin' || c.taken);
  const grove = placeById('grove');
  if (G.questIndex === 5) {
    [[-34,-20], [28,-38], [44,26], [-18,44]].forEach(([dx, dz], i) => {
      G.collectibles.push({ id: 'bloom-' + i, kind: 'bloom', x: grove.x + dx, z: grove.z + dz, taken: false, color: [0.80,0.55,1] });
    });
  }
  if (G.questIndex === 8) {
    [[452,-392], [498,-438], [540,-462], [612,-452], [648,-508], [520,-560]].forEach(([x, z], i) => {
      G.collectibles.push({ id: 'ember-' + i, kind: 'ember', x, z, taken: false, color: [1,0.52,0.18] });
    });
  }
}

function nearestInteractable(G) {
  const p = G.player;
  let best = null, bestD = 30;
  for (const n of G.npcs) {
    const d = dist2d(p.x, p.z, n.x, n.z);
    if (d < bestD) { bestD = d; best = { kind: 'npc', npc: n, label: `F — Talk to ${n.name}` }; }
  }
  if (G.questIndex === 3) {
    for (const b of G.world.beacons) {
      const lit = G.beaconLit.some((l) => dist2d(l.x, l.z, b.x, b.z) < 4);
      const d = dist2d(p.x, p.z, b.x, b.z);
      if (!lit && d < 30 && d < bestD + 6) { best = { kind: 'beacon', beacon: b, label: 'F — Light the beacon' }; bestD = d; }
    }
  }
  const obs = placeById('observatory');
  if (G.questIndex === 7 && !G.questData.rung && dist2d(p.x, p.z, obs.x, obs.z) < 44) {
    best = { kind: 'bell', label: 'F — Ring the summit bell' };
  }
  const light = placeById('lighthouse');
  if (G.questIndex === 10 && !G.lighthouseLit && dist2d(p.x, p.z, light.x, light.z) < 36) {
    best = { kind: 'lamp', label: 'F — Light the Gullspire lamp' };
  }
  const castle = placeById('castle');
  if (G.questIndex === 11 && dist2d(p.x, p.z, castle.x, castle.z + 58) < 40) {
    best = { kind: 'heart', label: 'F — Place the Atlas Heart' };
  }
  if (!best && !p.inVehicle) {
    const treasure = (G.treasures || []).find((t) =>
      G.elapsed - t.dugAt > 240 && dist2d(p.x, p.z, t.x, t.z) < 20);
    if (treasure) best = { kind: 'dig', treasure, label: 'F — Dig where the ground sparkles' };
  }
  if (!best && !p.inVehicle && (G.fishInv || 0) > 0) {
    for (const id of ['camp', 'eldertree', 'lake', 'port']) {
      const spot = placeById(id);
      if (dist2d(p.x, p.z, spot.x, spot.z) < 52) {
        best = { kind: 'cook', label: `F — Cook a fish (${G.fishInv} in pack)` };
        break;
      }
    }
  }
  if (!best && !p.inVehicle && !p.swimming) {
    const fx = p.x + Math.sin(p.heading) * 26, fz = p.z + Math.cos(p.heading) * 26;
    if (heightAt(fx, fz) < WATER_Y - 1 && heightAt(p.x, p.z) > WATER_Y - 1) {
      best = G.fishing && G.fishing.state !== 'idle'
        ? { kind: 'fish', label: G.fishing.state === 'bite' ? 'F — REEL IT IN!' : 'F — Reel in early' }
        : { kind: 'fish', label: 'F — Cast a fishing line' };
    }
  }
  return best;
}

export function interact(G) {
  const p0 = G.player;
  if (dist2d(p0.x, p0.z, 180, 664) < 60 && (G.fishInv || 0) > 0 && !p0.inVehicle) {
    const demand = (G.timeOfDay > 17.5 && G.timeOfDay < 21.5) ? 26 : 14;
    const earned = G.fishInv * demand;
    G.coins += earned;
    banner(G, '🐟 Market sale', `Sold ${G.fishInv} fish at ${demand}/fish${demand > 20 ? ' (dinner rush!)' : ''} · +${earned} coins`);
    G.fishInv = 0;
    G.sfx.push('quest');
    return;
  }
  if (G.interactCooldown > 0) return;
  const target = nearestInteractable(G);
  if (!target) return;
  G.interactCooldown = 0.35;
  const q = G.questIndex, d = G.questData;
  if (target.kind === 'dig') {
    const t = target.treasure;
    t.dugAt = G.elapsed;
    G.coins += t.value;
    G.sfx.push('quest');
    burst(G, t.x, heightAt(t.x, t.z) + 5, t.z, [1,0.84,0.30], 52, 18);
    banner(G, 'Buried treasure!', `+${t.value} coins · the Atlas sparkles elsewhere now`);
    return;
  }
  if (target.kind === 'cook') {
    G.fishInv -= 1;
    G.hearts = 5;
    G.stamina = 1;
    G.mealUntil = G.elapsed + 150;
    G.sfx.push('beacon');
    burst(G, G.player.x, G.player.y + 7, G.player.z, [1,0.72,0.32], 34, 13);
    banner(G, 'Campfire feast!', 'Hearts full · stamina drains half as fast for 150s');
    return;
  }
  if (target.kind === 'fish') {
    const p = G.player, fish = G.fishing;
    if (fish.state === 'idle') {
      fish.state = 'cast';
      fish.x = p.x + Math.sin(p.heading) * 30;
      fish.z = p.z + Math.cos(p.heading) * 30;
      fish.biteAt = G.elapsed + 2.2 + Math.random() * 4.2;
      G.sfx.push('swing');
      toast(G, 'Line cast', 'Watch the bobber. Reel the instant it dives.', 2.6);
    } else if (fish.state === 'bite') {
      fish.state = 'idle';
      const lake = placeById('lake');
      const nearLake = dist2d(p.x, p.z, lake.x, lake.z) < 260;
      const species = nearLake
        ? [['Mirror carp', 18], ['Silver trout', 26], ['Moon koi', 45]]
        : [['Harbour mackerel', 14], ['Gullspire cod', 24], ['Golden tuna', 52]];
      const roll = Math.random();
      const [name, value] = species[roll < 0.55 ? 0 : roll < 0.88 ? 1 : 2];
      G.coins += value;
      G.fishInv = (G.fishInv || 0) + 1;
      G.stats.fish = (G.stats.fish || 0) + 1;
      burst(G, fish.x, WATER_Y + 3, fish.z, [0.65,0.90,1], 30, 14);
      G.sfx.push('coin');
      banner(G, `Caught a ${name}!`, `+${value} coins · ${G.stats.fish} fish landed`);
    } else {
      fish.state = 'idle';
      toast(G, 'Reeled in empty', 'The fish was still deciding.', 1.8);
    }
    return;
  }
  if (target.kind === 'beacon') {
    G.beaconLit.push({ x: target.beacon.x, z: target.beacon.z });
    G.sfx.push('beacon');
    burst(G, target.beacon.x, heightAt(target.beacon.x, target.beacon.z) + 17, target.beacon.z, [1,0.72,0.26], 38, 16);
    toast(G, `Beacon lit (${G.beaconLit.length}/3)`, G.beaconLit.length === 3 ? 'The harbour glows. Tell Old Bram.' : 'Two more flames for the fleet.');
    refreshObjective(G);
    return;
  }
  if (target.kind === 'bell') {
    d.rung = true;
    G.sfx.push('bell');
    const obs = placeById('observatory');
    burst(G, obs.x, heightAt(obs.x, obs.z) + 44, obs.z, [0.85,0.90,1], 46, 22);
    banner(G, 'The summit bell rings', 'Its note rolls over snow, forest and sea.');
    refreshObjective(G);
    return;
  }
  if (target.kind === 'lamp') {
    G.lighthouseLit = true;
    G.sfx.push('beacon');
    const light = placeById('lighthouse');
    burst(G, light.x, heightAt(light.x, light.z) + 72, light.z, [1,0.84,0.42], 52, 24);
    banner(G, 'Gullspire Light burns again', 'The night fleet has its star back.');
    refreshObjective(G);
    return;
  }
  if (target.kind === 'heart') {
    finishAtlas(G);
    return;
  }
  const npc = target.npc;
  npc.heading = Math.atan2(G.player.x - npc.x, G.player.z - npc.z);
  const id = npc.id;
  if (q === 0 && id === 'mayor') {
    say(G, npc, 'You came! The Atlas tore into sun shards over Aurelia. Gather five; the first corner mends itself.');
    completeQuest(G); return;
  }
  if (q === 2 && id === 'mayor' && !d.picked) {
    d.picked = true;
    say(G, npc, 'For Petra in Millbrook — follow the gold route east. Take the plaza sail-cart if your feet object.');
    refreshObjective(G); return;
  }
  if (q === 2 && id === 'miller' && d.picked) {
    say(G, npc, 'My parcel! Half the island for a miller. Beacons next — Bram is fretting at the harbour.');
    completeQuest(G); return;
  }
  if (q === 3 && id === 'fisher' && G.beaconLit.length === 3) {
    say(G, npc, 'Three flames on the water. The fleet finds home tonight. Petra has a mad lake-circuit idea, if you feel swift.');
    completeQuest(G); return;
  }
  if (q === 4 && id === 'miller' && (d.cp || 0) >= 6) {
    say(G, npc, `The full Mirror Lake circuit! The island feels smaller when you are fast. Lyra needs crystal blooms from the grove, north-east.`);
    completeQuest(G); return;
  }
  if (q === 5 && id === 'singer' && (d.count || 0) >= 4) {
    say(G, npc, 'Four blooms, still singing. The torn corner hums whole again. Wren under the Eldertree asked for you — west, through the forest.');
    completeQuest(G); return;
  }
  if (q === 6 && id === 'hermit') {
    say(G, npc, 'Riddle: what wakes the whole island without a voice? A bell above the clouds. Dr. Ilse waits on Starwatch Peak, north-west.');
    completeQuest(G); return;
  }
  if (q === 7 && id === 'astronomer' && d.rung) {
    say(G, npc, 'I heard it from the telescope! Gus at Ember Camp needs ember stones from Cindervault’s slopes. Mind the heat.');
    completeQuest(G); return;
  }
  if (q === 8 && id === 'prospector' && (d.count || 0) >= 6) {
    say(G, npc, 'Six ember stones, warm as fresh bread. Now a favour: medicine for Sahara at the Sunken Crown, far south-east.');
    completeQuest(G); return;
  }
  if (q === 9 && id === 'prospector' && !d.picked) {
    d.picked = true;
    say(G, npc, 'Medicine, wrapped twice. The dune road from Millbrook is fastest — and the cart there is yours to borrow.');
    refreshObjective(G); return;
  }
  if (q === 9 && id === 'nomad' && d.picked) {
    say(G, npc, 'You crossed the dunes for strangers. The Atlas chooses well. One light remains: Gullspire, on the south-west shore.');
    completeQuest(G); return;
  }
  if (q === 10 && id === 'lampkeeper' && G.lighthouseLit) {
    say(G, npc, 'The beam sweeps the bay again. Keeper Sable holds the Atlas Heart at Castle Veyra. It is time, cartographer.');
    completeQuest(G); return;
  }
  const line = npc.lines[(Math.random() * npc.lines.length) | 0];
  say(G, npc, line);
}

function finishAtlas(G) {
  const castle = placeById('castle');
  G.finished = true;
  G.sfx.push('finale');
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    burst(G, castle.x + Math.cos(a) * 70, heightAt(castle.x, castle.z) + 96 + (i % 3) * 18,
      castle.z + Math.sin(a) * 70,
      [[1,0.82,0.3], [0.45,0.9,1], [1,0.5,0.6], [0.6,1,0.7]][i % 4], 60, 30);
  }
  banner(G, '✦ THE ATLAS IS WHOLE ✦', 'Aurelia remembers every road you walked. Free-roam continues — shards and landmarks remain.', 9);
  completeQuest(G);
  G.objective = null;
  G.routePoints = [];
}

export function toggleVehicle(G) {
  const p = G.player;
  if (p.inVehicle) {
    const v = p.inVehicle;
    v.driver = false;
    v.speed *= 0.25;
    const side = 8;
    p.x = v.x + Math.cos(v.heading) * side;
    p.z = v.z - Math.sin(v.heading) * side;
    p.y = Math.max(heightAt(p.x, p.z), WATER_Y);
    p.inVehicle = null;
    G.sfx.push('exit');
    toast(G, v.kind === 'cart' ? 'You hop off the sail-cart' : v.kind === 'horse' ? 'You slide off the horse' : 'You step ashore', '', 1.8);
    return;
  }
  let best = null, bestD = 30;
  for (const v of G.vehicles) {
    const d = dist2d(p.x, p.z, v.x, v.z);
    if (d < bestD) { bestD = d; best = v; }
  }
  if (best) {
    best.driver = true;
    p.inVehicle = best;
    G.sfx.push('enter');
    toast(G, best.kind === 'cart' ? 'Sail-cart — W/S drive, A/D steer, E to hop off' : best.kind === 'horse' ? 'Horse — W gallop, A/D steer, Shift sprint, E to dismount' : 'Skiff — W/S sail, A/D steer, E to step ashore', '', 3.4);
  }
}

export function saveGame(G) {
  try {
    const previous = localStorage.getItem(SAVE_KEY);
    if (previous) localStorage.setItem(SAVE_KEY + '-backup', previous);
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      x: G.player.x, z: G.player.z, heading: G.player.heading,
      coins: G.coins, shards: G.shards, questIndex: G.questIndex, questData: G.questData,
      beaconLit: G.beaconLit, lighthouseLit: G.lighthouseLit,
      discovered: [...G.discovered], timeOfDay: G.timeOfDay,
      taken: G.collectibles.filter((c) => c.taken).map((c) => c.id),
      stats: G.stats, finished: G.finished,
    }));
  } catch { /* private mode: play on without saving */ }
}
export function loadGame(G) {
  try {
    let raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    let s;
    try { s = JSON.parse(raw); } catch {
      raw = localStorage.getItem(SAVE_KEY + '-backup');
      if (!raw) return false;
      s = JSON.parse(raw);
    }
    if (!Number.isFinite(s.x) || !Number.isFinite(s.z)) return false;
    G.player.x = s.x; G.player.z = s.z; G.player.heading = s.heading || 0;
    G.player.y = Math.max(heightAt(s.x, s.z), WATER_Y);
    G.coins = s.coins || 0; G.shards = s.shards || 0;
    G.questIndex = s.questIndex || 0; G.questData = s.questData || {};
    G.beaconLit = s.beaconLit || []; G.lighthouseLit = !!s.lighthouseLit;
    G.discovered = new Set(s.discovered || ['port']);
    G.timeOfDay = s.timeOfDay ?? 9.4;
    G.stats = s.stats || G.stats; G.finished = !!s.finished;
    const taken = new Set(s.taken || []);
    for (const c of G.collectibles) if (taken.has(c.id)) c.taken = true;
    spawnQuestItems(G);
    refreshObjective(G);
    return true;
  } catch { return false; }
}
export function resetGame(G) {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(SAVE_KEY + '-backup');
  } catch { /* ignore */ }
}

const CARAVAN_PATH = [
  [-70,545], [60,520], [215,470], [320,360], [445,165],
  [320,40], [185,-55], [60,-20], [-80,-160], [-150,-255],
];
function makeCaravan() {
  const segs = [];
  let total = 0;
  for (let i = 0; i < CARAVAN_PATH.length - 1; i++) {
    const [ax, az] = CARAVAN_PATH[i], [bx, bz] = CARAVAN_PATH[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    segs.push({ ax, az, bx, bz, len, start: total });
    total += len;
  }
  const looks = [
    { tunic: [0.92,0.55,0.20], skin: [0.86,0.62,0.44], hat: 'cap', hatColor: [0.92,0.36,0.28] },
    { tunic: [0.24,0.64,0.58], skin: [0.62,0.42,0.30], hat: 'hood', hatColor: [0.20,0.50,0.46] },
    { tunic: [0.72,0.40,0.78], skin: [0.98,0.80,0.62], hat: 'cap', hatColor: [0.98,0.80,0.30] },
  ];
  const colors = [[0.92,0.55,0.20], [0.24,0.64,0.58], [0.72,0.40,0.78]];
  const caravan = {
    segs, total, dist: 190, toastAt: -999,
    carts: colors.map((color, i) => ({
      kind: 'cart', x: 0, z: 0, y: 0, heading: 0, speed: 13, wheelSpin: 0,
      color, driver: true, driverLook: looks[i], offset: i * 27,
    })),
  };
  for (const cart of caravan.carts) {
    const pt = caravanPoint(caravan, caravan.dist - cart.offset);
    cart.x = pt.x; cart.z = pt.z; cart.heading = pt.heading;
    cart.y = heightAt(cart.x, cart.z) + 0.4;
  }
  return caravan;
}
function caravanPoint(caravan, dist) {
  const period = caravan.total * 2;
  let d = ((dist % period) + period) % period;
  let dir = 1;
  if (d > caravan.total) { d = period - d; dir = -1; }
  const seg = caravan.segs.find((s) => d <= s.start + s.len) || caravan.segs[caravan.segs.length - 1];
  const t = clamp((d - seg.start) / seg.len, 0, 1);
  return {
    x: lerp(seg.ax, seg.bx, t), z: lerp(seg.az, seg.bz, t),
    heading: Math.atan2((seg.bx - seg.ax) * dir, (seg.bz - seg.az) * dir),
  };
}
function updateCaravan(G, dt) {
  const caravan = G.caravan;
  caravan.dist += dt * 13;
  for (const cart of caravan.carts) {
    const pt = caravanPoint(caravan, caravan.dist - cart.offset);
    cart.x = pt.x; cart.z = pt.z; cart.heading = pt.heading;
    cart.y = heightAt(cart.x, cart.z) + 0.4;
    cart.wheelSpin += (dt * 13) / 2.6;
  }
  const lead = caravan.carts[0];
  if (dist2d(lead.x, lead.z, G.player.x, G.player.z) < 85
    && G.elapsed - caravan.toastAt > 150) {
    caravan.toastAt = G.elapsed;
    toast(G, 'The festival caravan rolls by', 'Three lantern carts, port to castle and back.', 3.4);
    G.sfx.push('coin');
  }
}

function collide(G, obj, radius) {
  for (const c of G.world.colliders) {
    const dx = obj.x - c.x, dz = obj.z - c.z;
    const rr = radius + c.r;
    if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
    const d = Math.hypot(dx, dz);
    if (d > 0.001 && d < rr) {
      obj.x = c.x + (dx / d) * rr;
      obj.z = c.z + (dz / d) * rr;
    }
  }
}
function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export function activateUltimate(G) {
  if (G.elapsed < (G.ultUntil || 0)) return false;
  if ((G.ultMeter || 0) < 1) {
    toast(G, 'Ultimate not ready', 'Quest, fight golems and fly sky rings to charge it', 2.4);
    return false;
  }
  G.ultMeter = 0;
  G.ultUntil = G.elapsed + 18;
  G.sfx.push('quest');
  const p = G.player;
  burst(G, p.x, p.y + 6, p.z, [0.35,0.98,0.86], 70, 22);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    G.particles.push({
      x: p.x + Math.cos(a) * 9, y: p.y + 1, z: p.z + Math.sin(a) * 9,
      vx: Math.cos(a) * 7, vy: 9, vz: Math.sin(a) * 7,
      life: 1.1, maxLife: 1.1, size: 1.6,
      color: i % 2 ? [0.35,0.98,0.86] : [1,0.82,0.40], gravity: -3, alpha: 0.95,
    });
  }
  burst(G, p.x, p.y + 6, p.z, [1,0.82,0.40], 50, 18);
  for (const golem of G.golems || []) {
    if (golem.hp > 0 && dist2d(p.x, p.z, golem.x, golem.z) < 85) {
      golem.hp -= 2;
      golem.hurtAt = G.elapsed;
      if (golem.hp <= 0) { G.coins += 25; G.stats.golems = (G.stats.golems || 0) + 1; golem.respawnAt = G.elapsed + 100; }
    }
  }
  banner(G, 'ATLAS SOVEREIGN', 'Ultimate form · hold Space to fly · 18 seconds');
  return true;
}
export function attack(G) {
  const p = G.player;
  if (G.attackCooldown > 0 || p.inVehicle || p.swimming) return;
  G.attackCooldown = 0.45;
  p.swingAt = G.elapsed;
  G.sfx.push('swing');
  G.arrows = G.arrows || [];
  G.arrows.push({
    x: p.x + Math.sin(p.heading) * 3, y: p.y + 5.8, z: p.z + Math.cos(p.heading) * 3,
    vx: Math.sin(p.heading) * 95, vy: 7, vz: Math.cos(p.heading) * 95, life: 1.6,
  });
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  for (let i = 0; i < 7; i++) {
    const a = p.heading - 0.9 + i * 0.3;
    G.particles.push({
      x: p.x + Math.sin(a) * 8, y: p.y + 5.5, z: p.z + Math.cos(a) * 8,
      vx: Math.sin(a) * 16, vy: 1.5, vz: Math.cos(a) * 16,
      life: 0.28, maxLife: 0.28, size: 1.15, color: [1,0.94,0.80], gravity: 0, alpha: 0.85,
    });
  }
  for (const g of G.golems) {
    if (g.hp <= 0) continue;
    const dx = g.x - p.x, dz = g.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 21 || (dx * fx + dz * fz) / (d || 1) < 0.25) continue;
    g.hp -= 1;
    g.hurtAt = G.elapsed;
    g.x += (dx / (d || 1)) * 5; g.z += (dz / (d || 1)) * 5;
    burst(G, g.x, heightAt(g.x, g.z) + 9, g.z, [0.72,0.68,0.62], 20, 13);
    G.sfx.push('bump');
    if (g.hp <= 0) {
      g.respawnAt = G.elapsed + 100;
      G.coins += 25;
      G.stats.golems = (G.stats.golems || 0) + 1;
      burst(G, g.x, heightAt(g.x, g.z) + 8, g.z, [1,0.72,0.30], 46, 20);
      banner(G, 'Stone golem shattered', '+25 coins. The old road breathes again.');
      G.sfx.push('beacon');
    } else {
      toast(G, `Golem cracked (${g.hp} hits left)`, 'Keep swinging, cartographer.', 1.8);
    }
  }
}

function updateGolems(G, dt) {
  const p = G.player;
  for (const g of G.golems) {
    if (g.hp <= 0) {
      if (G.elapsed >= g.respawnAt) { g.hp = 3; g.x = g.homeX; g.z = g.homeZ; }
      continue;
    }
    const d = dist2d(g.x, g.z, p.x, p.z);
    const homeD = dist2d(g.x, g.z, g.homeX, g.homeZ);
    let tx = null, tz = null, speed = 0;
    if (d < 78 && !p.inVehicle) { tx = p.x; tz = p.z; speed = 10.5; }
    else if (homeD > 8) { tx = g.homeX; tz = g.homeZ; speed = 6; }
    if (tx !== null && d > 10.5) {
      g.heading = angleLerp(g.heading, Math.atan2(tx - g.x, tz - g.z), clamp(dt * 3.2, 0, 1));
      g.x += Math.sin(g.heading) * speed * dt;
      g.z += Math.cos(g.heading) * speed * dt;
      g.phase += dt * speed * 0.42;
      g.speed = speed;
    } else g.speed = 0;
    if (d < 12.5 && !p.inVehicle && G.elapsed - g.slamAt > 1.7) {
      g.slamAt = G.elapsed;
      burst(G, g.x, heightAt(g.x, g.z) + 2, g.z, [0.80,0.72,0.58], 30, 15);
      G.sfx.push('bump');
      if (dist2d(g.x, g.z, p.x, p.z) < 14 && p.grounded) {
        G.hearts = Math.max(0.5, G.hearts - 0.75);
        const dx = p.x - g.x, dz = p.z - g.z, dd = Math.hypot(dx, dz) || 1;
        p.x += (dx / dd) * 13; p.z += (dz / dd) * 13;
        toast(G, 'Golem slam!', 'Jump the shockwave or keep your distance.', 2.2);
      }
    }
  }
}

function updateFox(G, dt) {
  const p = G.player, fox = G.fox;
  if (!fox || G.foxFrozen) return;
  const tx = p.x - Math.sin(p.heading) * 11 + Math.cos(p.heading) * 6;
  const tz = p.z - Math.cos(p.heading) * 11 - Math.sin(p.heading) * 6;
  const d = dist2d(fox.x, fox.z, tx, tz);
  if (d > 130 || p.inVehicle) {
    fox.x = tx; fox.z = tz; fox.speed = 0;
    return;
  }
  if (d > 3.5) {
    const speed = clamp(d * 1.9, 9, 46);
    fox.heading = angleLerp(fox.heading, Math.atan2(tx - fox.x, tz - fox.z), clamp(dt * 7, 0, 1));
    fox.x += Math.sin(fox.heading) * speed * dt;
    fox.z += Math.cos(fox.heading) * speed * dt;
    fox.phase += dt * speed * 0.85;
    fox.speed = speed;
  } else fox.speed = 0;
}

const CLIMB_SPOTS = [
  ['lighthouse', 62], ['castle', 54], ['observatory', 40],
  ['eldertree', 58], ['millbrook', 36], ['port', 44],
];
function climbSpotNear(p) {
  for (const [id, top] of CLIMB_SPOTS) {
    const spot = placeById(id);
    if (dist2d(p.x, p.z, spot.x, spot.z) < 34) {
      return { spot, topY: heightAt(spot.x, spot.z) + top };
    }
  }
  return null;
}

export function updateGame(G, dt, input) {
  G.elapsed += dt;
  G.interactCooldown = Math.max(0, G.interactCooldown - dt);
  G.attackCooldown = Math.max(0, (G.attackCooldown || 0) - dt);
  G.timeOfDay = (G.timeOfDay + dt / 20) % 24;             // a full day in 8 minutes
  G.weatherTimer -= dt;
  if (G.weatherTimer <= 0) {
    G.weatherTimer = 80 + Math.random() * 70;
    const roll = Math.random();
    G.weather = roll < 0.55 ? 'clear' : roll < 0.82 ? 'cloudy' : 'rain';
    if (G.weather === 'rain') toast(G, 'Rain over Aurelia', 'The crystals sing louder in the wet.', 3);
  }

  const p = G.player;
  const groundHere = heightAt(p.x, p.z);
  G.ultActive = G.elapsed < (G.ultUntil || 0);
  if (G.ultActive && (!G.npcReactAt || G.elapsed > G.npcReactAt)) {
    G.npcReactAt = G.elapsed + 9;
    const near = (G.npcs || []).find((n) => dist2d(p.x, p.z, n.x, n.z) < 90);
    if (near) {
      const lines = [
        `${near.name || 'A townsfolk'} kneels: "The Atlas Sovereign walks Aurelia!"`,
        `${near.name || 'A townsfolk'} gasps at the three crown orbs.`,
        `Children chase the teal-gold aura, laughing.`,
      ];
      toast(G, '👑 Sovereign presence', lines[Math.floor(Math.random() * lines.length)], 3.4);
      G.coins += 5;
    }
  }
  if (G.ultActive) {
    for (const golem of G.golems || []) {
      if (golem.hp > 0 && dist2d(p.x, p.z, golem.x, golem.z) < 46 &&
          (!golem.ultTickAt || G.elapsed > golem.ultTickAt)) {
        golem.ultTickAt = G.elapsed + 2;
        golem.hp -= 1;
        golem.hurtAt = G.elapsed;
        burst(G, golem.x, golem.y + 8, golem.z, [0.35,0.98,0.86], 18, 10);
        if (golem.hp <= 0) { G.coins += 25; G.stats.golems = (G.stats.golems || 0) + 1; golem.respawnAt = G.elapsed + 100; }
      }
    }
    if (dist2d(p.x, p.z, 330, -330) < 260 && (!G.ultGateAt || G.elapsed > G.ultGateAt)) {
      G.ultGateAt = G.elapsed + 30;
      G.coins += 60;
      banner(G, '👑 Sovereign gate', 'Veyrath acknowledges the Atlas Sovereign · +60 coins');
    }
  }
  if (G.ultActive && !p.inVehicle) {
    if (input.jump) p.vy = Math.min(p.vy + 52 * dt, 30);
    p.y += Math.max(p.vy, 0) * dt;
    if (Math.random() < dt * 24) {
      G.particles.push({
        x: p.x + (Math.random() - 0.5) * 7, y: p.y + Math.random() * 8, z: p.z + (Math.random() - 0.5) * 7,
        vx: 0, vy: 6, vz: 0, life: 0.8, maxLife: 0.8, size: 1.3,
        color: Math.random() < 0.5 ? [0.35,0.98,0.86] : [1,0.82,0.40],
        gravity: -2, alpha: 0.9,
      });
    }
  }
  if (G.elapsed > (G.veyrathRoarAt || 0) && G.elapsed > (G.veyrathDownUntil || 0)) {
    G.veyrathRoarAt = G.elapsed + 45;
    const castle = placeById('castle');
    if (dist2d(p.x, p.z, castle.x, castle.z) < 420) {
      banner(G, 'VEYRATH ROARS', 'The three crowns turn toward you — arrows ready (J)');
      G.sfx.push('quest');
    }
  }
  // Sky wraiths: aerial enemies hunt griffin riders
  if (p.inVehicle && p.inVehicle.kind === 'griffin' && p.y > 60 &&
      (!G.wraithAt || G.elapsed > G.wraithAt)) {
    G.wraithAt = G.elapsed + 45;
    if (G.troops >= 0 && Math.random() < 0.7) {
      G.coins += 45;
      banner(G, '🦅 Sky wraith scattered', 'Griffin dive wins the sky · +45 coins');
      burst(G, p.x, p.y + 6, p.z, [0.62,0.85,1], 40, 18);
    }
  }
  // Griffin aerial combat: dive shockwave scales with bond
  if (p.inVehicle && p.inVehicle.kind === 'griffin' && (G.griffinBond || 0) >= 4 &&
      p.inVehicle.speed > 70 && (!G.diveAt || G.elapsed > G.diveAt)) {
    G.diveAt = G.elapsed + 6;
    burst(G, p.x, p.y, p.z, [1,0.84,0.48], 36, 16);
    G.ultMeter = clamp((G.ultMeter || 0) + 0.08, 0, 1);
  }
  // Troop-escorted caravan: bigger escort, bigger payout
  if (G.troops >= 8 && dist2d(p.x, p.z, 180, 664) < 50 &&
      (!G.escortAt || G.elapsed > G.escortAt)) {
    G.escortAt = G.elapsed + 240;
    const pay = 80 + G.troops * 5;
    G.coins += pay;
    banner(G, '🐴 Caravan escorted', `${G.troops} troops · +${pay} coins`);
  }
  // Tower counterattack: golems raid a held tower; defend it
  if (G.towers && Object.keys(G.towers).length > 0 &&
      (!G.raidAt || G.elapsed > G.raidAt)) {
    G.raidAt = G.elapsed + 180;
    const held = Object.keys(G.towers);
    const idx = held[Math.floor(Math.random() * held.length)];
    const spots = [[-200,300],[420,80],[-60,-420]];
    const [tx,tz] = spots[Number(idx)];
    if (dist2d(p.x, p.z, tx, tz) > 160 && G.troops < 12) {
      delete G.towers[idx];
      banner(G, '⚔️ Tower lost', 'Golems retook a tower — garrison 12+ troops to hold');
    } else {
      G.coins += 60;
      banner(G, '🛡️ Tower defended', 'Raid repelled · +60 coins');
    }
  }
  // Tower income: held towers pay tribute every minute
  if (G.towers && Object.keys(G.towers).length > 0 &&
      (!G.tributeAt || G.elapsed > G.tributeAt)) {
    G.tributeAt = G.elapsed + 60;
    const pay = Object.keys(G.towers).length * 25;
    G.coins += pay;
    toast(G, '🏰 Tower tribute', `+${pay} coins from held towers`);
  }
  // Expedition morale: troops boost golem damage and coin finds
  if (G.troops >= 12) G.morale = Math.min(100, (G.morale || 50) + dt * 0.5);
  else G.morale = Math.max(20, (G.morale || 50) - dt * 0.2);
  // Crown Expedition (Orion): recruit troops, capture three towers
  if (!G.troops) G.troops = 0;
  if (!G.towers) G.towers = {};
  if (dist2d(p.x, p.z, 180, 664) < 40 && G.coins >= 10 && G.troops < 24 &&
      (!G.recruitAt || G.elapsed > G.recruitAt)) {
    G.recruitAt = G.elapsed + 4;
    G.coins -= 10; G.troops += 1;
    if (G.troops === 12) banner(G, '⚔️ Crown Expedition ready', '12 troops recruited — capture the towers');
    else toast(G, `⚔️ Troop recruited (${G.troops}/24)`);
  }
  const towerSpots = [[-200,300],[420,80],[-60,-420]];
  towerSpots.forEach(([tx,tz], i) => {
    if (!G.towers[i] && G.troops >= 6 && dist2d(p.x, p.z, tx, tz) < 55) {
      G.towers[i] = true;
      G.coins += 150;
      banner(G, '🏰 Tower captured', (i+1) + ' / 3 · faction banner raised · +150 coins');
      burst(G, tx, groundHeight(tx,tz) + 30, tz, [1,0.84,0.48], 60, 20);
      if (Object.keys(G.towers).length >= 3 && !G.crownMaster) {
        G.crownMaster = true; G.coins += 500;
        banner(G, '👑 Crown Expedition complete', 'All towers held · +500 coins');
      }
    }
  });
  // Living city: market price index swings with festival + demand;
  // selling fish/shards at plaza uses it
  const festival = (G.timeOfDay > 17.5 && G.timeOfDay < 21);
  G.priceIndex = festival ? 1.6 : (G.timeOfDay > 11 && G.timeOfDay < 14 ? 1.3 : 1.0);
  if (festival && !G.festivalAnnounced) {
    G.festivalAnnounced = true;
    banner(G, '🏮 Night market open', 'Prices +60% at Port Aurelia plaza');
  }
  if (!festival) G.festivalAnnounced = false;
  // Sovereign shrines: only the Atlas Sovereign can claim them
  if (G.ultimateOn) {
    const shrines = [[-420,-180],[330,-330],[0,120]];
    shrines.forEach(([sx,sz], i) => {
      if (!G.shrines) G.shrines = {};
      if (!G.shrines[i] && dist2d(p.x, p.z, sx, sz) < 60) {
        G.shrines[i] = true;
        G.coins += 120;
        banner(G, '👑 Sovereign shrine claimed', (i+1) + ' / 3 · +120 coins');
        burst(G, p.x, p.y + 10, p.z, [1,0.84,0.48], 50, 16);
        if (Object.keys(G.shrines).length >= 3 && !G.shrineMaster) {
          G.shrineMaster = true;
          G.coins += 400;
          banner(G, '✨ Atlas Sovereign Ascendant', 'All shrines claimed · +400 coins');
        }
      }
    });
  }
  // Veyrath phase two: when one crown shatters, storm bolts rain
  // near the castle; dodge or take cover
  if (G.boss && G.boss.crowns &&
      Object.values(G.boss.crowns).some((hp) => hp <= 0) &&
      dist2d(p.x, p.z, 330, -330) < 420 &&
      (!G.boltAt || G.elapsed > G.boltAt)) {
    G.boltAt = G.elapsed + 7;
    const bx = p.x + (Math.random() - 0.5) * 60;
    const bz = p.z + (Math.random() - 0.5) * 60;
    burst(G, bx, groundHeight(bx, bz) + 26, bz, [0.62,0.85,1], 26, 18);
    if (dist2d(p.x, p.z, bx, bz) < 14 && !G.ultimateOn) {
      G.hearts = Math.max(1, G.hearts - 1); banner(G, '⚡ Storm bolt', 'Veyrath phase two — keep moving');
    } else if (G.ultimateOn) {
      G.ultMeter = clamp((G.ultMeter || 0) + 0.1, 0, 1);
    }
  }
  // Unicorn blessing: riding the unicorn through Crystal Grove at
  // night charges ultimate and heals
  if (p.inVehicle && p.inVehicle.kind === 'unicorn' &&
      dist2d(p.x, p.z, -420, -180) < 180 &&
      (G.timeOfDay > 19 || G.timeOfDay < 5) &&
      (!G.unicornBlessAt || G.elapsed > G.unicornBlessAt)) {
    G.unicornBlessAt = G.elapsed + 60;
    G.ultMeter = clamp((G.ultMeter || 0) + 0.35, 0, 1);
    G.hearts = Math.min(5, G.hearts + 1);
    banner(G, '🦄 Crystal blessing', 'Ultimate charged · heart restored');
    burst(G, p.x, p.y + 8, p.z, [0.78,0.62,0.98], 40, 14);
  }
  // Griffin taming: bond levels unlock stronger flight
  if (p.inVehicle && p.inVehicle.kind === 'griffin') {
    const bond = G.griffinBond || 0;
    if (bond >= 3 && input.sprint) {
      p.inVehicle.speed = Math.min(p.inVehicle.speed + 26 * dt, 118);
      if (Math.random() < dt * 18) {
        G.particles.push({
          x: p.x, y: p.y + 4, z: p.z, vx: 0, vy: -2, vz: 0,
          life: 0.7, maxLife: 0.7, size: 1.7,
          color: [1,0.84,0.48], gravity: 0, alpha: 0.9,
        });
      }
    }
    if (bond >= 5 && !G.griffinMaster) {
      G.griffinMaster = true;
      G.coins += 200;
      banner(G, '🦅 Griffin Master', 'All perches bonded · sovereign boost unlocked · +200 coins');
    }
  }
  // Daily commission: rotating bounty by day of year
  {
    const day = Math.floor(G.elapsed / 480) + 1;
    if (G.commissionDay !== day) {
      G.commissionDay = day;
      const kinds = ['Catch 3 fish', 'Defeat 2 golems', 'Fly 2 sky rings', 'Dig 1 treasure'];
      G.commission = kinds[day % kinds.length];
      banner(G, '📜 Daily commission', G.commission + ' · reward 120 coins');
    }
  }
  // Achievement rewards chain: 4 achievements grant a permanent lantern
  // companion light; 8 grant the Sovereign title and a coin fountain.
  if (G.achievements.size >= 4 && !G.lanternCompanion) {
    G.lanternCompanion = true;
    banner(G, '🏮 Lantern companion', 'A festival lantern now follows Pip');
  }
  if (G.achievements.size >= 8 && !G.sovereignTitle) {
    G.sovereignTitle = true;
    G.coins += 500;
    banner(G, '👑 SOVEREIGN OF AURELIA', 'All achievements complete · +500 coins');
  }
  if (G.lanternCompanion && Math.random() < dt * 6) {
    G.particles.push({
      x: G.fox.x, y: G.fox.y + 7 + Math.sin(G.elapsed * 3) * 1.2, z: G.fox.z,
      vx: 0, vy: 1.5, vz: 0, life: 0.9, maxLife: 0.9, size: 1.8,
      color: [1,0.72,0.36], gravity: 0, alpha: 0.9,
    });
  }
  // Achievements: milestones across every system
  {
    const checks = [
      ['first-flight', 'First Flight', p.inVehicle && p.inVehicle.kind === 'griffin'],
      ['unicorn-rider', 'Unicorn Rider', p.inVehicle && p.inVehicle.kind === 'unicorn'],
      ['sovereign', 'Atlas Sovereign', G.ultActive],
      ['rich', 'Festival Rich', G.coins >= 500],
      ['explorer', 'Atlas Explorer', G.discovered.size >= 8],
      ['golem-slayer', 'Golem Slayer', (G.stats.golems || 0) >= 3],
      ['angler', 'Master Angler', (G.stats.fish || 0) >= 5],
      ['perch-master', 'Perch Master', (G.griffinBond || 0) >= 3],
    ];
    for (const [id, name, done] of checks) {
      if (done && !G.achievements.has(id)) {
        G.achievements.add(id);
        G.coins += 50;
        banner(G, `🏆 ${name}`, `Achievement unlocked · +50 coins · ${G.achievements.size}/8`);
        G.sfx.push('quest');
      }
    }
  }
  // Sky lantern festival: at dusk, lanterns rise over Port Aurelia;
  // flying through them on griffin/ultimate collects wishes
  const dusk = G.timeOfDay > 17.8 && G.timeOfDay < 20.6;
  if (dusk && (!G.lanternAt || G.elapsed > G.lanternAt)) {
    G.lanternAt = G.elapsed + 1.6;
    G.particles.push({
      x: 180 + (Math.random() - 0.5) * 260, y: heightAt(180, 664) + 14,
      z: 664 + (Math.random() - 0.5) * 260,
      vx: (Math.random() - 0.5) * 2, vy: 5.5, vz: (Math.random() - 0.5) * 2,
      life: 14, maxLife: 14, size: 2.6,
      color: [[1,0.72,0.36],[1,0.52,0.42],[0.45,0.95,0.85]][Math.floor(Math.random()*3)],
      gravity: -0.4, alpha: 0.95,
    });
    if (!G.festivalAnnounced) {
      G.festivalAnnounced = true;
      banner(G, '🏮 Sky lantern festival', 'Lanterns rise over Port Aurelia at dusk');
    }
  }
  if (!dusk) G.festivalAnnounced = false;
  // Griffin dive: diving fast near ground creates a shockwave ring
  if (p.inVehicle && p.inVehicle.kind === 'griffin' && input.back &&
      Math.abs(p.inVehicle.speed) > 52 && p.y < heightAt(p.x, p.z) + 26 &&
      (!G.diveAt || G.elapsed > G.diveAt)) {
    G.diveAt = G.elapsed + 4;
    burst(G, p.x, p.y + 3, p.z, [1,0.84,0.48], 46, 20);
    for (const golem of G.golems || []) {
      if (golem.hp > 0 && dist2d(p.x, p.z, golem.x, golem.z) < 60) {
        golem.hp -= 2; golem.hurtAt = G.elapsed;
        if (golem.hp <= 0) { G.coins += 25; golem.respawnAt = G.elapsed + 100; }
      }
    }
    banner(G, '🦅 Griffin dive!', 'Shockwave cracks the ground');
    G.sfx.push('quest');
  }
  // Caravan escort: riding near the festival caravan earns guard pay
  if (G.caravan && G.caravan.carts && G.caravan.carts[0]) {
    const lead = G.caravan.carts[0];
    if (dist2d(p.x, p.z, lead.x, lead.z) < 70) {
      G.escortTime = (G.escortTime || 0) + dt;
      if (G.escortTime > 30) {
        G.escortTime = 0;
        G.coins += 35;
        banner(G, '🎪 Caravan guard', 'Escort pay +35 coins');
        G.sfx.push('quest');
      }
    }
  }
  // Living market: sell fish at Port Aurelia plaza for bonus coins
  if (dist2d(p.x, p.z, 180, 664) < 60 && (G.fishInv || 0) > 0 && !p.inVehicle) {
    if (!G.marketHintAt || G.elapsed > G.marketHintAt) {
      G.marketHintAt = G.elapsed + 20;
      toast(G, '🐟 Night market', `Press F at the plaza stalls to sell ${G.fishInv} fish`, 3);
    }
  }
  // Unicorn bond: galloping leaves a flower-light trail and charges ultimate
  if (p.inVehicle && p.inVehicle.kind === 'unicorn' && Math.abs(p.inVehicle.speed) > 30) {
    if (G.elapsed > (G.unicornTrailAt || 0)) {
      G.unicornTrailAt = G.elapsed + 0.12;
      G.particles.push({
        x: p.x + (Math.random() - 0.5) * 5, y: p.y + 1.2, z: p.z + (Math.random() - 0.5) * 5,
        vx: 0, vy: 2.4, vz: 0, life: 1.4, maxLife: 1.4, size: 1.5,
        color: [[1,0.62,0.78],[0.62,0.92,1],[1,0.88,0.52]][Math.floor(Math.random()*3)],
        gravity: -1, alpha: 0.9,
      });
      G.ultMeter = clamp((G.ultMeter || 0) + 0.0016, 0, 1);
    }
    if (input.jump && p.y <= heightAt(p.x, p.z) + 3) {
      p.inVehicle.y = (p.inVehicle.y || p.y) + 16;
      banner(G, '🦄 Unicorn leap', 'Crystal horn high jump');
    }
  }
  // Griffin perches: land the griffin near a perch spire to bond
  if (p.inVehicle && p.inVehicle.kind === 'griffin') {
    const perches = [
      ['Gullspire Perch', -520, 500], ['Castle Perch', 330, -330],
      ['Sky Island Perch', -260, 470], ['Eldertree Perch', -60, -60],
      ['Observatory Perch', 40, -560],
    ];
    for (const [name, px, pz] of perches) {
      if (dist2d(p.x, p.z, px, pz) < 55 && p.y < heightAt(px, pz) + 55) {
        if (!G.perchesFound.has(name)) {
          G.perchesFound.add(name);
          G.griffinBond = (G.griffinBond || 0) + 1;
          G.coins += 40;
          G.hearts = Math.min(5, G.hearts + 1);
          G.stamina = 1;
          banner(G, `🦅 ${name}`, `Griffin bond ${G.griffinBond}/5 · +40 coins · rested`);
          G.sfx.push('quest');
        }
      }
    }
  }
  // Veyrath sky events rotate every 60s: aurora freeze, storm updraft, rune gate
  const skyPhase = Math.floor(G.elapsed / 60) % 3;
  if (G.skyPhase !== skyPhase && G.elapsed > 5) {
    G.skyPhase = skyPhase;
    if (skyPhase === 0) banner(G, '🦌 Aurora freeze', 'The stag crown freezes Mirror Lake into an ice road');
    else if (skyPhase === 1) banner(G, '🦅 Storm updraft', 'The eagle crown lifts every glider over Aurelia');
    else banner(G, '🦁 Rune gate open', 'The lion crown opens a gate ring by the sky island — glide through it');
  }
  G.skyPhase = skyPhase;
  const lake = placeById('lake');
  const onFrozenLake = skyPhase === 0 && dist2d(p.x, p.z, lake.x, lake.z) < 150;
  p.swimming = !p.inVehicle && !onFrozenLake && groundHere < WATER_Y - 1.4 && p.y <= WATER_Y + 1.2;
  if (onFrozenLake && !p.inVehicle && p.y < WATER_Y + 1) p.y = WATER_Y + 1;
  if (skyPhase === 2 && p.gliding && !G.gateClaimed) {
    if (dist2d(p.x, p.z, -118, 448) < 42 && Math.abs(p.y - 150) < 34) {
      G.gateClaimed = true;
      G.coins += 50;
      G.sfx.push('quest');
      burst(G, p.x, p.y, p.z, [1,0.84,0.36], 60, 20);
      banner(G, 'Through the rune gate!', '+50 coins · Veyrath bows a crown');
    }
  }
  if (skyPhase !== 2) G.gateClaimed = false;
  const flyingNow = p.gliding || (p.inVehicle && p.inVehicle.kind === 'griffin' && p.y > heightAt(p.x, p.z) + 4);
  if (flyingNow) {
    for (const ring of G.skyRings || []) {
      if (G.elapsed - ring.hitAt < 45) continue;
      if (dist2d(p.x, p.z, ring.x, ring.z) < 24 && Math.abs(p.y - ring.y) < 24) {
        ring.hitAt = G.elapsed;
        G.coins += 20;
        G.ultMeter = clamp((G.ultMeter || 0) + 0.16, 0, 1);
        G.sfx.push('checkpoint');
        if (p.inVehicle && p.inVehicle.kind === 'griffin') p.inVehicle.speed = Math.min(p.inVehicle.speed + 26, 110);
        burst(G, ring.x, ring.y, ring.z, [0.52,0.94,0.86], 44, 16);
        banner(G, 'Sky ring!', '+20 coins · griffin boost');
      }
    }
  }

  if (p.inVehicle) {
    updateVehicle(G, dt, input, p.inVehicle);
    p.x = p.inVehicle.x; p.z = p.inVehicle.z; p.y = p.inVehicle.y;
    p.heading = p.inVehicle.heading;
    p.speed = Math.abs(p.inVehicle.speed);
  } else {
    let mx = 0, mz = 0;
    const sinY = Math.sin(G.camera.yaw), cosY = Math.cos(G.camera.yaw);
    if (input.forward) { mx += sinY; mz += cosY; }
    if (input.back) { mx -= sinY; mz -= cosY; }
    if (input.right) { mx += cosY; mz -= sinY; }
    if (input.left) { mx -= cosY; mz += sinY; }
    const moving = Math.hypot(mx, mz) > 0.01;
    const sprinting = input.sprint && moving && G.stamina > 0.02 && !p.swimming;
    const mealBoost = G.elapsed < (G.mealUntil || 0) ? 0.5 : 1;
    G.stamina = clamp(G.stamina + (sprinting ? -dt * 0.24 * mealBoost : p.gliding ? 0 : dt * 0.16), 0, 1);
    let targetSpeed = 0;
    if (moving) {
      const len = Math.hypot(mx, mz);
      mx /= len; mz /= len;
      const wantHeading = Math.atan2(mx, mz);
      p.heading = angleLerp(p.heading, wantHeading, clamp(dt * 11, 0, 1));
      targetSpeed = p.swimming ? 8.5 : sprinting ? 28 : 17.5;
      const road = nearestRoadPoint(p.x, p.z);
      if (road.d < 8 && !p.swimming) targetSpeed *= 1.14;
      const aheadGround = heightAt(p.x + mx * 9, p.z + mz * 9);
      const climb = (aheadGround - groundHere) / 9;
      if (climb > 0.55) targetSpeed *= clamp(1.25 - climb, 0.32, 1);
    }
    p.speed = lerp(p.speed, targetSpeed, clamp(dt * 8, 0, 1));
    if (p.speed > 0.4) {
      p.x += Math.sin(p.heading) * p.speed * dt;
      p.z += Math.cos(p.heading) * p.speed * dt;
      p.phase += dt * p.speed * 0.62;
      G.stats.distance += p.speed * dt;
      if (p.swimming && Math.random() < dt * 7) {
        G.particles.push({
          x: p.x, y: WATER_Y + 0.6, z: p.z, vx: (Math.random() - 0.5) * 5, vy: 4.5,
          vz: (Math.random() - 0.5) * 5, life: 0.55, maxLife: 0.55, size: 0.6,
          color: [0.75,0.92,1], gravity: 14, alpha: 0.8,
        });
      }
    }
    collide(G, p, 2.1);
    const r = Math.hypot(p.x, p.z);
    if (r > 1010) { p.x *= 1010 / r; p.z *= 1010 / r; }
    const ground = Math.max(heightAt(p.x, p.z), p.swimming ? WATER_Y - 0.6 : -50);
    const climbSpot = !p.swimming ? climbSpotNear(p) : null;
    p.climbing = !!(climbSpot && input.jump && input.forward && G.stamina > 0.02
      && p.y < climbSpot.topY - 1);
    if (p.climbing) {
      G.stamina = clamp(G.stamina - dt * 0.14, 0, 1);
      p.x = lerp(p.x, climbSpot.spot.x, clamp(dt * 1.6, 0, 1));
      p.z = lerp(p.z, climbSpot.spot.z, clamp(dt * 1.6, 0, 1));
      p.speed = 0;
      p.vy = 0;
      p.y = Math.min(climbSpot.topY, p.y + dt * 11);
      p.grounded = false;
      p.gliding = false;
      p.phase += dt * 7;
      if (p.y >= climbSpot.topY - 0.5 && !p.climbToastAt || G.elapsed - (p.climbToastAt || -99) > 30) {
        p.climbToastAt = G.elapsed;
        toast(G, 'You climb the ' + climbSpot.spot.name, 'Hold Space to glide off the top.', 3);
      }
    } else if (input.jump && p.grounded && !p.swimming) {
      p.vy = 25; p.grounded = false; G.sfx.push('jump');
    }
    p.gliding = !p.climbing && !p.grounded && !p.swimming && input.jump && p.vy < 3
      && p.y - ground > 7 && G.stamina > 0.02;
    if (p.gliding) {
      G.stamina = clamp(G.stamina - dt * 0.18 * (G.elapsed < (G.mealUntil || 0) ? 0.5 : 1), 0, 1);
      p.speed = lerp(p.speed, Math.max(p.speed, 29), clamp(dt * 6, 0, 1));
      p.vy = G.skyPhase === 1
        ? Math.min(p.vy + 30 * dt, 9)
        : Math.max(p.vy - 62 * dt, -6.5);
      if (Math.random() < dt * 9) {
        G.particles.push({
          x: p.x, y: p.y + 4, z: p.z, vx: -Math.sin(p.heading) * 9, vy: 1,
          vz: -Math.cos(p.heading) * 9, life: 0.5, maxLife: 0.5, size: 0.7,
          color: [1,0.92,0.78], gravity: 0, alpha: 0.65,
        });
      }
    } else if (!p.climbing) {
      p.vy -= 62 * dt;
    }
    if (!p.climbing) p.y += p.vy * dt;
    if (p.y <= ground) {
      if (!p.grounded && p.vy < -26) G.sfx.push('land');
      p.y = ground; p.vy = 0; p.grounded = true; p.gliding = false;
    } else if (p.y > ground + 0.4) p.grounded = false;
    if (p.swimming) p.y = WATER_Y - 0.6 + Math.sin(G.elapsed * 2.4) * 0.35;
  }

  if (!Number.isFinite(p.x + p.y + p.z) || p.y < heightAt(p.x, p.z) - 40) {
    const port = placeById('port');
    p.x = port.x + 4; p.z = port.z + 44;
    p.y = heightAt(p.x, p.z); p.vy = 0; p.gliding = false;
    toast(G, 'The Atlas catches you', 'Back on solid ground at Port Aurelia.', 2.6);
  }
  const biome = biomeAt(p.x, p.z, heightAt(p.x, p.z));
  if (biome === 'lava' && !p.inVehicle) {
    G.hearts = Math.max(0, G.hearts - dt * 0.55);
    if (Math.random() < dt * 3) toast(G, 'The crater floor burns!', 'Get off the lava, cartographer.', 1.6);
    if (G.hearts <= 0) {
      const camp = placeById('camp');
      p.x = camp.x; p.z = camp.z; p.y = heightAt(camp.x, camp.z);
      G.hearts = 5;
      banner(G, 'Gus drags you clear of the crater', 'Ember Camp, singed but standing.');
    }
  } else {
    G.hearts = Math.min(5, G.hearts + dt * 0.045);
  }

  updateNpcs(G, dt);
  updateGolems(G, dt);
  for (let i = (G.arrows || []).length - 1; i >= 0; i--) {
    const arrow = G.arrows[i];
    arrow.life -= dt;
    arrow.vy -= 26 * dt;
    arrow.x += arrow.vx * dt; arrow.y += arrow.vy * dt; arrow.z += arrow.vz * dt;
    let consumed = arrow.life <= 0 || arrow.y < heightAt(arrow.x, arrow.z);
    for (const head of G.veyrathHeads || []) {
      if (dist2d(arrow.x, arrow.z, head.x, head.z) < 26 && Math.abs(arrow.y - head.y) < 26) {
        G.coins += 30;
        G.sfx.push('quest');
        burst(G, head.x, head.y, head.z, [1,0.84,0.36], 40, 16);
        G.ultMeter = clamp((G.ultMeter || 0) + 0.25, 0, 1);
        const crowns = G.veyrathCrowns || (G.veyrathCrowns = { solar: 3, aurora: 3, storm: 3 });
        if (crowns[head.kind] > 0) crowns[head.kind]--;
        const left = crowns.solar + crowns.aurora + crowns.storm;
        if (left <= 0 && G.elapsed > (G.veyrathDownUntil || 0)) {
          G.veyrathDownUntil = G.elapsed + 240;
          G.coins += 300;
          G.ultMeter = 1;
          banner(G, 'VEYRATH YIELDS', 'All three crowns shattered · +300 coins · ultimate charged');
        } else {
          banner(G, 'Veyrath recoils!', `${head.kind} crown ${crowns[head.kind]}/3 · ${left} crown strikes remain`);
        }
        consumed = true;
        break;
      }
    }
    if (consumed) { G.arrows.splice(i, 1); continue; }
    for (const target of G.targets || []) {
      const ty = heightAt(target.x, target.z) + 7;
      if (dist2d(arrow.x, arrow.z, target.x, target.z) < 5.5 && Math.abs(arrow.y - ty) < 6) {
        target.hitAt = G.elapsed;
        G.coins += 15;
        G.sfx.push('checkpoint');
        burst(G, target.x, ty, target.z, [1,0.84,0.36], 26, 12);
        toast(G, 'Bullseye!', '+15 coins · the range master nods', 2.2);
        consumed = true;
        break;
      }
    }
    if (consumed) G.arrows.splice(i, 1);
  }
  updateFox(G, dt);
  if (G.fishing && G.fishing.state === 'cast' && G.elapsed >= G.fishing.biteAt) {
    G.fishing.state = 'bite';
    G.fishing.biteEnds = G.elapsed + 1.35;
    G.sfx.push('checkpoint');
    toast(G, 'BITE!', 'Press F now!', 1.3);
    burst(G, G.fishing.x, WATER_Y + 1.5, G.fishing.z, [0.85,0.95,1], 16, 9);
  } else if (G.fishing && G.fishing.state === 'bite' && G.elapsed > G.fishing.biteEnds) {
    G.fishing.state = 'idle';
    toast(G, 'It slipped away', 'Cast again, cartographer.', 2);
  }
  updateCaravan(G, dt);
  updateAnimals(G, dt);
  updateBirds(G);
  updateCollectibles(G);
  updateRace(G, dt);
  updateDiscovery(G);

  for (let i = G.particles.length - 1; i >= 0; i--) {
    const pt = G.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { G.particles.splice(i, 1); continue; }
    pt.vy -= (pt.gravity || 0) * dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
  }
  if (G.particles.length > 900) G.particles.splice(0, G.particles.length - 900);

  const nearVehicle = !p.inVehicle
    ? G.vehicles.find((v) => dist2d(p.x, p.z, v.x, v.z) < 30) : null;
  const nearGolem = !p.inVehicle
    && G.golems.some((g) => g.hp > 0 && dist2d(p.x, p.z, g.x, g.z) < 34);
  const inter = nearestInteractable(G);
  G.prompt = inter ? inter.label
    : nearGolem ? 'J — Swing at the golem'
    : nearVehicle ? (nearVehicle.kind === 'horse' ? 'E — Ride horse' : 'E — Drive')
    : p.inVehicle ? 'E — Hop off'
    : climbSpotNear(p) && p.grounded ? 'Hold W + Space — Climb'
    : null;
  G.routeTimer -= dt;
  if (G.routeTimer <= 0) {
    G.routeTimer = 0.6;
    const target = G.objective || G.waypoint;
    if (target) {
      G.routePoints = routeBetween(p, target);
      if (G.questIndex < QUESTS.length) {
        G.objective = questObjective(G);
        if (G.objective && G.objective.npc) {
          const npc = G.npcs.find((n) => n.id === G.objective.npc);
          if (npc) { G.objective.x = npc.x; G.objective.z = npc.z; }
        }
      }
    }
  }

  const ty = (p.inVehicle ? p.inVehicle.y : p.y) + 6;
  G.cameraTarget.x = lerp(G.cameraTarget.x, p.x, clamp(dt * 7, 0, 1));
  G.cameraTarget.z = lerp(G.cameraTarget.z, p.z, clamp(dt * 7, 0, 1));
  G.cameraTarget.y = lerp(G.cameraTarget.y, ty, clamp(dt * 7, 0, 1));

  G.saveTimer -= dt;
  if (G.saveTimer <= 0) { G.saveTimer = 6; saveGame(G); }
}

function updateVehicle(G, dt, input, v) {
  const accel = v.kind === 'cart' ? 30 : v.kind === 'griffin' ? 42 : v.kind === 'unicorn' ? 46 : v.kind === 'horse' ? 36 : 20;
  const maxSpeed = v.kind === 'cart' ? 62
    : v.kind === 'griffin' ? (input.sprint ? 96 : 68)
    : v.kind === 'unicorn' ? (input.sprint ? 74 : 54)
    : v.kind === 'horse' ? (input.sprint ? 56 : 42) : 44;
  if (input.forward) v.speed += accel * dt;
  else if (input.back) v.speed -= (v.speed > 2 ? 46 : 15) * dt;
  else v.speed = lerp(v.speed, 0, clamp(dt * (v.kind === 'boat' ? 0.35 : 0.55), 0, 1));
  if (v.kind === 'cart') {
    const ahead = heightAt(v.x + Math.sin(v.heading) * 14, v.z + Math.cos(v.heading) * 14);
    const climb = (ahead - heightAt(v.x, v.z)) / 14;
    v.speed -= climb * 26 * dt * Math.sign(v.speed || 1);
  }
  v.speed = clamp(v.speed, -17, maxSpeed);
  const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  if (Math.abs(v.speed) > 1.2) {
    v.heading += steer * dt * clamp(Math.abs(v.speed) / 26, 0.25, 1.25) * Math.sign(v.speed) * 0.92;
  }
  const nx = v.x + Math.sin(v.heading) * v.speed * dt;
  const nz = v.z + Math.cos(v.heading) * v.speed * dt;
  const groundNext = heightAt(nx, nz);
  const blocked = v.kind === 'boat' ? groundNext > WATER_Y + 1.1
    : v.kind === 'griffin' ? false
    : groundNext < WATER_Y + 0.4;
  if (blocked && Math.abs(v.speed) > 3) {
    v.speed *= -0.18;
    G.sfx.push('bump');
    toast(G, v.kind === 'cart' ? 'The sail-cart will not swim' : v.kind === 'horse' ? 'Your horse will not swim' : 'Too shallow for the skiff', '', 2.2);
  } else if (!blocked) {
    G.stats.distance += Math.abs(v.speed) * dt;
    v.x = nx; v.z = nz;
  }
  collide(G, v, 5.2);
  const r = Math.hypot(v.x, v.z);
  if (r > 1005) { v.x *= 1005 / r; v.z *= 1005 / r; }
  if (v.kind === 'griffin') {
    const groundY = Math.max(heightAt(v.x, v.z), WATER_Y) + 0.4;
    const flying = v.y > groundY + 2;
    if (input.jump) v.vy = Math.min((v.vy || 0) + 46 * dt, 26);
    else if (input.back && flying) v.vy = Math.max((v.vy || 0) - 40 * dt, -24);
    else v.vy = lerp(v.vy || 0, flying ? -2.5 : 0, clamp(dt * 2.2, 0, 1));
    if (G.skyPhase === 1 && flying) v.vy = Math.min(v.vy + 22 * dt, 18);
    v.y = clamp(v.y + v.vy * dt, groundY, 260);
    if (v.y <= groundY + 0.1) v.vy = Math.max(v.vy, 0);
    v.phase += dt * (flying ? 7.5 : Math.abs(v.speed) * 0.3);
  } else {
    v.y = v.kind === 'boat' ? WATER_Y : heightAt(v.x, v.z) + 0.4;
  }
  v.wheelSpin += (v.speed * dt) / 2.6;
  if (v.kind === 'horse' || v.kind === 'unicorn') v.phase += dt * Math.abs(v.speed) * 0.34;
  if (v.kind === 'unicorn' && Math.abs(v.speed) > 16 && Math.random() < dt * 26) {
    G.particles.push({
      x: v.x - Math.sin(v.heading) * 6, y: v.y + 1.4, z: v.z - Math.cos(v.heading) * 6,
      vx: 0, vy: 2.2, vz: 0, life: 1.1, maxLife: 1.1, size: 1.15,
      color: [[0.98,0.62,0.82], [0.52,0.94,0.86], [1,0.84,0.42]][Math.floor(Math.random() * 3)],
      gravity: -1, alpha: 0.85,
    });
  }
  if (Math.abs(v.speed) > 13 && Math.random() < dt * (v.kind === 'boat' ? 34 : 22)) {
    const back = v.kind === 'boat' ? 9 : 6;
    G.particles.push({
      x: v.x - Math.sin(v.heading) * back + (Math.random() - 0.5) * 5,
      y: v.y + (v.kind === 'boat' ? 0.5 : 1.2), z: v.z - Math.cos(v.heading) * back + (Math.random() - 0.5) * 5,
      vx: -Math.sin(v.heading) * 4, vy: v.kind === 'boat' ? 1.6 : 3.4 + Math.random() * 3,
      vz: -Math.cos(v.heading) * 4,
      life: v.kind === 'boat' ? 1.5 : 0.8, maxLife: v.kind === 'boat' ? 1.5 : 0.8,
      size: (v.kind === 'boat' ? 2.1 : 1.5) + Math.random(),
      color: v.kind === 'boat' ? [0.88,0.96,1] : [0.86,0.76,0.58],
      gravity: v.kind === 'boat' ? 1.5 : -2, alpha: 0.5,
    });
  }
  if (Math.abs(v.speed) > 6 && Math.random() < dt * 2.2) G.sfx.push('engine');
}

function wander(G, e, dt, radius, speed) {
  const d = dist2d(e.x, e.z, e.tx, e.tz);
  if (e.wait > 0) { e.wait -= dt; e.speed = lerp(e.speed, 0, dt * 6); return; }
  if (d < 4) {
    e.wait = 1.5 + Math.random() * 4;
    const a = Math.random() * Math.PI * 2, r = Math.random() * radius;
    e.tx = e.homeX + Math.cos(a) * r;
    e.tz = e.homeZ + Math.sin(a) * r;
    if (heightAt(e.tx, e.tz) < WATER_Y + 1) { e.tx = e.homeX; e.tz = e.homeZ; }
    return;
  }
  const want = Math.atan2(e.tx - e.x, e.tz - e.z);
  e.heading = angleLerp(e.heading, want, clamp(dt * 4, 0, 1));
  e.speed = lerp(e.speed, speed, clamp(dt * 3, 0, 1));
  e.x += Math.sin(e.heading) * e.speed * dt;
  e.z += Math.cos(e.heading) * e.speed * dt;
  e.phase += dt * e.speed * 0.66;
}
function updateNpcs(G, dt) {
  for (const n of G.npcs) {
    if (dist2d(n.x, n.z, G.player.x, G.player.z) > 520) continue;
    if (n.still) {
      n.speed = 0;
      if (dist2d(n.x, n.z, G.player.x, G.player.z) < 60) {
        n.heading = angleLerp(n.heading, Math.atan2(G.player.x - n.x, G.player.z - n.z), clamp(dt * 3, 0, 1));
      }
    } else {
      wander(G, n, dt, 62, 6.4);
    }
  }
}
function updateAnimals(G, dt) {
  for (const a of G.animals) {
    if (dist2d(a.x, a.z, G.player.x, G.player.z) > 560) continue;
    if (a.kind === 'deer') {
      const pd = dist2d(a.x, a.z, G.player.x, G.player.z);
      if (pd < 46) {
        const away = Math.atan2(a.x - G.player.x, a.z - G.player.z);
        a.heading = angleLerp(a.heading, away, clamp(dt * 6, 0, 1));
        a.speed = lerp(a.speed, 21, clamp(dt * 4, 0, 1));
        a.x += Math.sin(a.heading) * a.speed * dt;
        a.z += Math.cos(a.heading) * a.speed * dt;
        a.phase += dt * a.speed * 0.7;
        a.wait = 0; a.tx = a.x; a.tz = a.z;
        continue;
      }
    }
    a.grazing = a.wait > 0.6;
    wander(G, a, dt, a.kind === 'sheep' ? 40 : 130, a.kind === 'sheep' ? 4.2 : 7.5);
  }
}
function updateBirds(G) {
  const centers = [[-200,175,300], [320,195,-180], [60,160,-520]];
  for (const b of G.birds) {
    const [cx, cy, cz] = centers[b.flock];
    const t = G.elapsed * 0.045 + b.flock * 2.1;
    const ox = Math.cos(t) * 330, oz = Math.sin(t) * 330;
    const heading = t + Math.PI / 2;
    const back = b.offset * 13, side = (b.offset % 2 ? 1 : -1) * Math.ceil(b.offset / 2) * 11;
    b.x = cx + ox - Math.sin(heading) * back + Math.cos(heading) * side;
    b.z = cz + oz - Math.cos(heading) * back - Math.sin(heading) * side;
    b.y = cy + Math.sin(G.elapsed * 0.9 + b.phase) * 6 + b.offset * 1.3;
  }
}
function updateCollectibles(G) {
  const p = G.player;
  for (const c of G.collectibles) {
    if (c.taken) continue;
    const d = dist2d(p.x, p.z, c.x, c.z);
    if (d > 11) continue;
    c.taken = true;
    const gy = Math.max(heightAt(c.x, c.z), WATER_Y);
    if (c.kind === 'coin') {
      G.coins += 1; G.sfx.push('coin');
      burst(G, c.x, gy + 5, c.z, [1,0.82,0.30], 10, 9);
    } else if (c.kind === 'shard') {
      G.shards += 1; G.coins += 4; G.sfx.push('shard');
      burst(G, c.x, gy + 6, c.z, [0.42,0.92,1], 26, 14);
      if (G.questIndex === 1) {
        G.questData.count = (G.questData.count || 0) + 1;
        toast(G, `Sun shard (${Math.min(5, G.questData.count)}/5)`, '+4 coins');
        if (G.questData.count >= 5) {
          banner(G, 'The first corner mends', 'Mayor Ondine has a parcel waiting in Port Aurelia.');
          completeQuest(G);
        } else refreshObjective(G);
      } else {
        toast(G, `Sun shard found — ${G.shards} total`, '+4 coins');
      }
    } else if (c.kind === 'bloom' || c.kind === 'ember') {
      G.sfx.push('shard');
      burst(G, c.x, gy + 6, c.z, c.color, 26, 14);
      G.questData.count = (G.questData.count || 0) + 1;
      const need = c.kind === 'bloom' ? 4 : 6;
      toast(G, `${c.kind === 'bloom' ? 'Crystal bloom' : 'Ember stone'} (${Math.min(need, G.questData.count)}/${need})`);
      refreshObjective(G);
    }
  }
}
function updateRace(G, dt) {
  if (G.questIndex !== 4) return;
  const d = G.questData;
  const cp = RACE_CHECKPOINTS[d.cp || 0];
  if (!cp) return;
  if (d.raceTime == null && dist2d(G.player.x, G.player.z, cp.x, cp.z) < 90) {
    d.raceTime = 95;
    toast(G, 'The circuit clock starts!', 'Six rings around Mirror Lake — go, go, go.');
    G.sfx.push('race');
  }
  if (d.raceTime != null) {
    d.raceTime -= dt;
    if (d.raceTime <= 0) {
      d.raceTime = null; d.cp = 0;
      banner(G, 'Out of time', 'The rings reset. A sail-cart makes it kinder.');
      G.sfx.push('fail');
      refreshObjective(G);
      return;
    }
  }
  if (dist2d(G.player.x, G.player.z, cp.x, cp.z) < 30) {
    d.cp = (d.cp || 0) + 1;
    G.sfx.push('checkpoint');
    burst(G, cp.x, Math.max(heightAt(cp.x, cp.z), WATER_Y) + 10, cp.z, [1,0.82,0.30], 30, 16);
    if (d.cp >= 6) {
      toast(G, 'Circuit complete!', 'Report to Petra in Millbrook.');
      d.raceTime = null;
    } else {
      toast(G, `Checkpoint ${d.cp}/6`, `${Math.ceil(d.raceTime || 0)}s left`);
    }
    refreshObjective(G);
  }
}
function updateDiscovery(G) {
  for (const place of PLACES) {
    if (G.discovered.has(place.id)) continue;
    if (dist2d(G.player.x, G.player.z, place.x, place.z) < 125) {
      G.discovered.add(place.id);
      G.stats.landmarks = G.discovered.size;
      G.coins += 15;
      G.sfx.push('discover');
      banner(G, `${place.icon} ${place.name}`, `${place.desc} · +15 coins · ${G.discovered.size}/12 landmarks`);
      burst(G, G.player.x, G.player.y + 10, G.player.z, [1,0.9,0.5], 30, 16);
    }
  }
}
