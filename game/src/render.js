// Aurelia (terrain, towns, trees, people, the sail-cart) is projected,

import {
  WORLD_R, WATER_Y, PLACES, ROADS, heightAt, groundColor, biomeAt, placeById,
  clamp, lerp, hash2, mulberry32, dist2d,
} from './world.js';
import { HERO_POS, HERO_IDX, HERO_COL } from './hero-mesh.js';
import { ULT_POS, ULT_IDX, ULT_COL } from './ultimate-mesh.js';

const css = (c, a = 1) =>
  `rgba(${Math.round(clamp(c[0], 0, 1) * 255)},${Math.round(clamp(c[1], 0, 1) * 255)},${Math.round(clamp(c[2], 0, 1) * 255)},${a})`;
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const scaleC = (c, s) => [c[0] * s, c[1] * s, c[2] * s];

const SKY = [
  [0.0, [0.01,0.05,0.09], [0.03,0.20,0.22], [0.45,0.95,0.85], 0.40, [0.03,0.16,0.18]],
  [5.0, [0.02,0.07,0.13], [0.06,0.26,0.30], [0.55,0.95,0.85], 0.44, [0.05,0.20,0.22]],
  [6.6, [0.06,0.20,0.34], [0.98,0.52,0.26], [1.0,0.58,0.30], 0.66, [0.42,0.42,0.42]],
  [8.5, [0.10,0.38,0.62], [0.52,0.82,0.80], [1.0,0.90,0.72], 0.94, [0.48,0.74,0.74]],
  [13.0, [0.08,0.40,0.72], [0.56,0.86,0.84], [1.0,0.96,0.86], 1.0, [0.50,0.78,0.78]],
  [16.8, [0.08,0.30,0.54], [0.94,0.62,0.34], [1.0,0.72,0.42], 0.92, [0.52,0.58,0.54]],
  [18.6, [0.04,0.14,0.30], [0.98,0.44,0.20], [1.0,0.50,0.24], 0.74, [0.36,0.36,0.38]],
  [19.7, [0.02,0.09,0.20], [0.10,0.44,0.42], [0.45,0.95,0.82], 0.54, [0.05,0.26,0.28]],
  [21.0, [0.01,0.05,0.11], [0.04,0.26,0.28], [0.45,0.95,0.85], 0.42, [0.03,0.18,0.20]],
  [24.0, [0.01,0.05,0.09], [0.03,0.20,0.22], [0.45,0.95,0.85], 0.40, [0.03,0.16,0.18]],
];
export function skyAt(hour) {
  for (let i = 0; i < SKY.length - 1; i++) {
    const a = SKY[i], b = SKY[i + 1];
    if (hour >= a[0] && hour <= b[0]) {
      const t = (hour - a[0]) / (b[0] - a[0] || 1);
      return {
        zenith: mix(a[1], b[1], t), horizon: mix(a[2], b[2], t),
        sunTint: mix(a[3], b[3], t), ambient: lerp(a[4], b[4], t), fog: mix(a[5], b[5], t),
      };
    }
  }
  return skyAt(12);
}
export function sunDirection(hour) {
  const t = (hour - 6) / 12;                       // 6h sunrise -> 18h sunset
  const az = Math.PI * (1 - t);                    // east -> west
  const el = Math.sin(Math.PI * clamp(t, -0.25, 1.25)) * 1.05;
  return [Math.cos(az) * Math.cos(el), Math.sin(el), -Math.sin(az) * Math.cos(el) * 0.55 - 0.25];
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 1280, H = 720;
  const polys = [];
  const labels = [];
  let cam = { x: 0, y: 60, z: 700 };
  let fwd = [0,0,-1], right = [1,0,0], up = [0,1,0];
  let focal = 700, sky = skyAt(10), sunDir = [0.4,0.8,-0.3], night = 0, elapsed = 0;

  const terrain = [];
  {
    const step = 32, ext = WORLD_R + 40;
    const heights = new Map();
    const hAt = (x, z) => {
      const k = x + ',' + z;
      if (!heights.has(k)) heights.set(k, heightAt(x, z));
      return heights.get(k);
    };
    let seed = 0;
    for (let x = -ext; x < ext; x += step) {
      for (let z = -ext; z < ext; z += step) {
        const corners = [
          [x, hAt(x, z), z], [x + step, hAt(x + step, z), z],
          [x + step, hAt(x + step, z + step), z + step], [x, hAt(x, z + step), z + step],
        ];
        for (const tri of [[0,1,2], [0,2,3]]) {
          const pts = tri.map((i) => corners[i]);
          const cx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
          const cz = (pts[0][2] + pts[1][2] + pts[2][2]) / 3;
          const cy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
          const [p0, p1, p2] = pts;
          const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
          const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
          let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const nl = Math.hypot(nx, ny, nz) || 1;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
          terrain.push({ pts, cx, cy, cz, n: [nx / nl, Math.abs(ny) / nl, nz / nl], color: groundColor(cx, cz, cy, seed++) });
        }
      }
    }
  }
  const roadQuads = [];
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 22));
      for (let j = 0; j < n; j++) {
        const t0 = j / n, t1 = (j + 1) / n;
        const x0 = lerp(ax, bx, t0), z0 = lerp(az, bz, t0);
        const x1 = lerp(ax, bx, t1), z1 = lerp(az, bz, t1);
        const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1;
        const px = (-dz / len) * 5.6, pz = (dx / len) * 5.6;
        const pts = [
          [x0 - px, heightAt(x0 - px, z0 - pz) + 0.32, z0 - pz],
          [x0 + px, heightAt(x0 + px, z0 + pz) + 0.32, z0 + pz],
          [x1 + px, heightAt(x1 + px, z1 + pz) + 0.32, z1 + pz],
          [x1 - px, heightAt(x1 - px, z1 - pz) + 0.32, z1 - pz],
        ];
        const biome = biomeAt(x0, z0, heightAt(x0, z0));
        const color = biome === 'desert' ? [0.82,0.64,0.40]
          : biome === 'city' ? [0.55,0.54,0.56] : [0.78,0.68,0.50];
        roadQuads.push({ pts, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, color });
      }
    }
  }
  const stars = [];
  {
    const rand = mulberry32(4242);
    for (let i = 0; i < 420; i++) stars.push([rand() * Math.PI * 2, Math.asin(rand() * 0.98), 0.4 + rand() * 0.6]);
  }
  const clouds = [];
  {
    const rand = mulberry32(9911);
    for (let i = 0; i < 30; i++) {
      clouds.push({
        x: (rand() - 0.5) * 2400, z: (rand() - 0.5) * 2400,
        y: 215 + rand() * 90, s: 46 + rand() * 70, puffs: 4 + (rand() * 3 | 0), seed: rand() * 10,
      });
    }
  }

  let renderScale = 1;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.35) * renderScale;
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    focal = H * 0.98;
  }
  window.addEventListener('resize', resize);
  resize();

  function project(p) {
    const dx = p[0] - cam.x, dy = p[1] - cam.y, dz = p[2] - cam.z;
    const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
    if (cz < 2.5) return null;
    const cx = dx * right[0] + dy * right[1] + dz * right[2];
    const cy = dx * up[0] + dy * up[1] + dz * up[2];
    return [W / 2 + (cx / cz) * focal, H / 2 - (cy / cz) * focal, cz];
  }
  function pushPoly(pts, color, opts = {}) {
    const sp = [];
    let depth = 0;
    for (const p of pts) {
      const q = project(p);
      if (!q) return;
      sp.push(q); depth += q[2];
    }
    depth /= pts.length;
    let c = color;
    if (!opts.emissive && pts.length >= 3) {
      let nx, ny, nz;
      if (opts.n) { [nx, ny, nz] = opts.n; } else {
      const a = pts[0], b = pts[1], d = pts[2];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      if (ny < -0.92 && !opts.keepNormal) { nx = -nx; ny = -ny; nz = -nz; }
      }
      const rawDiff = nx * sunDir[0] + ny * sunDir[1] + nz * sunDir[2];
      const wrap = clamp(rawDiff * 0.62 + 0.38, 0, 1);
      const hemi = 0.5 + 0.5 * ny;
      const shade = sky.ambient * (0.34 + 0.52 * wrap + 0.30 * hemi)
        + night * 0.10 * Math.max(0, ny);
      c = scaleC(c, clamp(shade, 0.10, 1.30));
      const skyTint = mix([0.62,0.58,0.52], sky.horizon, hemi);
      c = [c[0] * (0.72 + 0.38 * skyTint[0]) * (0.86 + 0.20 * sky.sunTint[0]),
           c[1] * (0.72 + 0.38 * skyTint[1]) * (0.86 + 0.20 * sky.sunTint[1]),
           c[2] * (0.72 + 0.38 * skyTint[2]) * (0.86 + 0.20 * sky.sunTint[2])];
      const lum = c[0] * 0.35 + c[1] * 0.5 + c[2] * 0.15;
      c = [clamp(lum + (c[0] - lum) * 1.22, 0, 1),
           clamp(lum + (c[1] - lum) * 1.22, 0, 1),
           clamp(lum + (c[2] - lum) * 1.22, 0, 1)];
    }
    if (!opts.noFog) {
      const fogT = clamp((depth - 380) / 780, 0, 0.92);
      if (fogT > 0) c = mix(c, sky.fog, fogT);
    }
    polys.push({ sp, depth, fill: css(c, opts.alpha ?? 1) });
  }
  const rotY = (x, z, rot) => [x * Math.cos(rot) - z * Math.sin(rot), x * Math.sin(rot) + z * Math.cos(rot)];

  function box(cx, cy, cz, w, h, d, rot, color, opts = {}) {
    const hw = w / 2, hd = d / 2;
    const local = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    const base = local.map(([x, z]) => { const [rx, rz] = rotY(x, z, rot); return [cx + rx, cy, cz + rz]; });
    const top = base.map(([x, , z]) => [x, cy + h, z]);
    const topColor = opts.topColor || scaleC(color, 1.12);
    pushPoly([top[3], top[2], top[1], top[0]], topColor, opts);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      pushPoly([base[i], base[j], top[j], top[i]], scaleC(color, [0.82,0.94,0.72,1.0][i]), opts);
    }
  }
  function roofPrism(cx, cy, cz, w, h, d, rot, color) {
    const hw = w / 2, hd = d / 2;
    const L = (x, y, z) => { const [rx, rz] = rotY(x, z, rot); return [cx + rx, cy + y, cz + rz]; };
    const a = L(-hw, 0, -hd), b = L(hw, 0, -hd), c = L(hw, 0, hd), e = L(-hw, 0, hd);
    const r1 = L(-hw, h, 0), r2 = L(hw, h, 0);
    pushPoly([a, b, r2, r1], scaleC(color, 1.05));
    pushPoly([c, e, r1, r2], scaleC(color, 0.78));
    pushPoly([b, c, r2], scaleC(color, 0.9));
    pushPoly([e, a, r1], scaleC(color, 0.86));
  }
  function cone(cx, cy, cz, r, h, seg, color, opts = {}) {
    const apex = [cx + (opts.leanX || 0), cy + h, cz + (opts.leanZ || 0)];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      pushPoly([
        [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r],
        [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r],
        apex,
      ], scaleC(color, 0.86 + 0.24 * hash2(i, seg)), opts);
    }
  }
  function cylinder(cx, cy, cz, r0, r1, h, seg, color, opts = {}) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const band = opts.bands ? (Math.floor(cy / opts.bands) % 2 === 0 ? color : opts.bandColor) : color;
      pushPoly([
        [cx + Math.cos(a0) * r0, cy, cz + Math.sin(a0) * r0],
        [cx + Math.cos(a1) * r0, cy, cz + Math.sin(a1) * r0],
        [cx + Math.cos(a1) * r1, cy + h, cz + Math.sin(a1) * r1],
        [cx + Math.cos(a0) * r1, cy + h, cz + Math.sin(a0) * r1],
      ], scaleC(band, 0.84 + 0.28 * Math.abs(Math.sin(a0 + 0.6))), opts);
    }
    if (opts.cap) {
      const capPts = [];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        capPts.push([cx + Math.cos(a) * r1, cy + h, cz + Math.sin(a) * r1]);
      }
      pushPoly(capPts.reverse(), scaleC(color, 1.1), opts);
    }
  }
  function sphere(cx, cy, cz, rx, ry, rz, color, opts = {}) {
    const seg = opts.seg || 8, rings = opts.rings || 5;
    for (let j = 0; j < rings; j++) {
      const phi0 = (j / rings) * Math.PI, phi1 = ((j + 1) / rings) * Math.PI;
      for (let i = 0; i < seg; i++) {
        const th0 = (i / seg) * Math.PI * 2, th1 = ((i + 1) / seg) * Math.PI * 2;
        const P = (phi, th) => [
          cx + Math.sin(phi) * Math.cos(th) * rx,
          cy + Math.cos(phi) * ry,
          cz + Math.sin(phi) * Math.sin(th) * rz,
        ];
        pushPoly([P(phi0, th0), P(phi0, th1), P(phi1, th1), P(phi1, th0)],
          scaleC(color, 0.88 + 0.2 * hash2(i * 3, j * 7)), opts);
      }
    }
  }
  function beam(a, b, w, color, opts = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    let px = -dz / len, pz = dx / len;
    if (Math.abs(px) + Math.abs(pz) < 0.01) { px = 1; pz = 0; }
    const hw = w / 2;
    const a1 = [a[0] + px * hw, a[1], a[2] + pz * hw], a2 = [a[0] - px * hw, a[1], a[2] - pz * hw];
    const b1 = [b[0] + px * hw * 0.8, b[1], b[2] + pz * hw * 0.8], b2 = [b[0] - px * hw * 0.8, b[1], b[2] - pz * hw * 0.8];
    pushPoly([a1, a2, b2, b1], color, opts);
    pushPoly([[a[0], a[1] + hw, a[2]], [a[0], a[1] - hw, a[2]], [b[0], b[1] - hw, b[2]], [b[0], b[1] + hw, b[2]]],
      scaleC(color, 0.85), opts);
  }
  function shadowBlob(x, z, r, groundY) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      pts.push([x + Math.cos(a) * r, groundY + 0.35, z + Math.sin(a) * r]);
    }
    pushPoly(pts.reverse(), [0.05,0.10,0.08], { alpha: 0.30, emissive: true, noFog: true });
  }
  function glowDisc(x, y, z, r, color, alpha) {
    const p = project([x, y, z]);
    if (!p) return;
    labels.push({ glow: true, x: p[0], y: p[1], r: (r / p[2]) * focal, color, alpha, depth: p[2] });
  }

  const SKIN = [[0.98,0.80,0.62], [0.86,0.62,0.44], [0.62,0.42,0.30], [0.45,0.30,0.22]];
  function drawPerson(o) {
    const { x, z, y, heading, phase, speed } = o;
    const s = o.scale || 1;
    const sinH = Math.sin(heading), cosH = Math.cos(heading);
    const F = [sinH, cosH], R = [cosH, -sinH];           // forward / right on XZ
    const P = (r, up, f) => [x + (R[0] * r + F[0] * f) * s, y + up * s, z + (R[1] * r + F[1] * f) * s];
    const swing = Math.sin(phase) * clamp(speed / 14, 0, 1) * 1.5;
    const bob = Math.abs(Math.cos(phase)) * clamp(speed / 14, 0, 1) * 0.35;
    const tunic = o.tunic, pants = o.pants || scaleC(tunic, 0.55), skin = o.skin || SKIN[0];
    if (!o.sitting) {
      beam(P(-0.55, 2.6 + bob, 0), P(-0.55, 0.25, swing), 0.85, pants);
      beam(P(0.55, 2.6 + bob, 0), P(0.55, 0.25, -swing), 0.85, pants);
      box(...P(-0.55, 0, swing + 0.3), 0.9 * s, 0.5 * s, 1.5 * s, heading, [0.32,0.22,0.16]);
      box(...P(0.55, 0, -swing + 0.3), 0.9 * s, 0.5 * s, 1.5 * s, heading, [0.32,0.22,0.16]);
    } else {
      beam(P(-0.6, 2.4, 0.2), P(-0.6, 2.2, 1.9), 0.85, pants);
      beam(P(0.6, 2.4, 0.2), P(0.6, 2.2, 1.9), 0.85, pants);
      beam(P(-0.6, 2.2, 1.9), P(-0.6, 0.5, 2.1), 0.8, pants);
      beam(P(0.6, 2.2, 1.9), P(0.6, 0.5, 2.1), 0.8, pants);
    }
    if (o.dress) cone(x, y + 0.4 * s, z, 1.9 * s, 4.4 * s, 9, tunic);
    if (o.robe) {
      cone(x, y + 0.15 * s, z, 2.35 * s, 5.1 * s, 10, tunic);
      cone(x, y + 0.15 * s, z, 2.5 * s, 1.1 * s, 10, [0.92,0.68,0.26], { emissive: true, alpha: 0.92 });
      const hairFlow = Math.sin(elapsed * 5.2 + phase) * 0.35;
      pushPoly([P(-0.85, 7.0 + bob, -0.7), P(0.85, 7.0 + bob, -0.7),
        P(0.55 + hairFlow, 2.6 + bob, -2.6 - speed * 0.05), P(-0.55 + hairFlow, 2.6 + bob, -2.6 - speed * 0.05)],
        [0.30,0.19,0.11], { alpha: 0.98 });
    }
    box(...P(0, 2.7 + bob, 0), 2.1 * s, 2.6 * s, 1.25 * s, heading, tunic);
    box(...P(0, 2.7 + bob, 0), 2.2 * s, 0.55 * s, 1.35 * s, heading, o.belt || [0.42,0.28,0.16]);
    const armSwing = o.sitting ? 0.7 : -swing * 0.8;
    beam(P(-1.25, 5.0 + bob, 0), P(-1.55, 2.9 + bob, armSwing), 0.72, o.sleeve || tunic);
    beam(P(1.25, 5.0 + bob, 0), P(1.55, 2.9 + bob, -armSwing), 0.72, o.sleeve || tunic);
    const detail = o.detail !== false;
    sphere(...P(0, 6.35 + bob, 0), 1.02 * s, 1.12 * s, 1.02 * s, skin,
      detail ? { seg: 8, rings: 4 } : { seg: 6, rings: 3 });
    if (o.hair && detail) sphere(...P(0, 6.75 + bob, -0.28), 1.06 * s, 0.95 * s, 1.06 * s, o.hair, { seg: 7, rings: 3 });
    if (o.hat === 'explorer') {
      cylinder(x, y + (7.05 + bob) * s, z, 1.58 * s, 1.58 * s, 0.2 * s, 10, [0.62,0.44,0.24]);
      cylinder(x, y + (7.18 + bob) * s, z, 1.08 * s, 0.88 * s, 1.25 * s, 10, [0.70,0.50,0.28], { cap: true });
    } else if (o.hat === 'cap') {
      sphere(...P(0, 6.8 + bob, 0), 1.1 * s, 0.8 * s, 1.1 * s, o.hatColor || [0.8,0.3,0.3], { seg: 8, rings: 3 });
    } else if (o.hat === 'hood') {
      cone(x, y + (5.9 + bob) * s, z, 1.45 * s, 2.4 * s, 8, o.hatColor || tunic);
    }
    if (o.scarf) {
      const flutter = Math.sin(elapsed * 6 + phase) * 0.4;
      pushPoly([P(-0.7, 5.6 + bob, -0.5), P(0.7, 5.6 + bob, -0.5),
        P(0.4, 4.6 + bob + flutter, -3.4 - speed * 0.06), P(-0.9, 4.9 + bob - flutter, -3.2 - speed * 0.06)],
        o.scarf, { alpha: 0.96 });
      box(...P(0, 5.35 + bob, 0), 1.7 * s, 0.6 * s, 1.5 * s, heading, o.scarf);
    }
    if (o.pack) box(...P(0, 3.4 + bob, -1.05), 1.7 * s, 2.2 * s, 0.9 * s, heading, o.pack);
    if (o.hero) {
      const flow = clamp(speed / 22, 0.25, 1.5);
      for (const side of [-1,1]) {
        const wave = Math.sin(elapsed * 7 + side * 2.1 + phase) * 0.55;
        pushPoly([
          P(side * 0.55, 5.7 + bob, -0.6), P(side * 1.05, 5.5 + bob, -0.7),
          P(side * (1.5 + wave * 0.4), 4.3 + bob + wave, -4.6 - flow * 2.6),
          P(side * (0.7 + wave * 0.3), 4.7 + bob - wave, -4.2 - flow * 2.6),
        ], side < 0 ? [0.88,0.32,0.24] : [0.96,0.62,0.26], { alpha: 0.97 });
      }
      const swingAge = o.swingAt === undefined ? 9 : elapsed - o.swingAt;
      const hand = P(1.55, 2.9 + bob, -armSwing);
      if (swingAge < 0.32) {
        const arc = -1.5 + (swingAge / 0.32) * 2.6;
        const tip = [hand[0] + Math.sin(heading + arc) * 6.4 * s, hand[1] + 2.2 * s,
          hand[2] + Math.cos(heading + arc) * 6.4 * s];
        beam(hand, tip, 0.42, [0.45,1,0.90], { emissive: true });
        glowDisc(tip[0], tip[1], tip[2], 5.4, [0.30,0.98,0.85], 0.6);
      } else {
        beam(hand, [hand[0] + Math.sin(heading - 0.5) * 4.6 * s, hand[1] - 1.7 * s,
          hand[2] + Math.cos(heading - 0.5) * 4.6 * s], 0.36, [0.45,1,0.90], { emissive: true });
      }
      glowDisc(x, y + 6.2 * s, z, 6.4, [0.25,0.95,0.82], 0.30);
    }
    if (o.gliding) {
      const flap = Math.sin(elapsed * 9) * 0.55;
      for (const side of [-1,1]) {
        pushPoly([P(0, 5.7 + bob, -0.4), P(side * 7.6, 6.3 + bob + flap, -2.6),
          P(side * 6.4, 5.1 + bob + flap * 0.6, -5.2), P(0, 4.4 + bob, -3.4)],
          o.scarf || [0.92,0.36,0.28], { alpha: 0.97 });
      }
    }
    if (o.label) {
      const p = project([x, y + 9.4 * s, z]);
      if (p && p[2] < 130) labels.push({ text: o.label, x: p[0], y: p[1], depth: p[2], small: true });
    }
    if (o.questMark) {
      const bobY = Math.sin(elapsed * 3.2) * 0.7;
      const p = project([x, y + 11 + bobY, z]);
      if (p) labels.push({ text: '!', x: p[0], y: p[1], depth: p[2], quest: true });
      glowDisc(x, y + 10.6 + bobY, z, 3.4, [1,0.82,0.25], 0.35);
    }
  }

  function drawCart(v, G) {
    const { x, z, heading } = v;
    const y = v.y;
    const sinH = Math.sin(heading), cosH = Math.cos(heading);
    const F = [sinH, cosH], R = [cosH, -sinH];
    const P = (r, up, f) => [x + R[0] * r + F[0] * f, y + up, z + R[1] * r + F[1] * f];
    shadowBlob(x, z, 7.5, heightAt(x, z));
    box(...P(0, 1.7, 0), 6.4, 1.5, 10.5, heading, [0.55,0.36,0.20]);
    box(...P(0, 3.1, -0.4), 5.6, 1.1, 8.6, heading, v.color);
    box(...P(0, 4.0, 4.6), 5.8, 2.6, 0.7, heading, scaleC(v.color, 0.8));       // prow board
    box(...P(0, 3.6, -3.4), 4.6, 1.0, 2.6, heading, [0.42,0.28,0.16]);        // bench
    for (const [r, f, rad] of [[-3.6,3.2,2.2], [3.6,3.2,2.2], [-3.9,-3.4,2.9], [3.9,-3.4,2.9]]) {
      const wp = P(r, rad, f);
      const spin = v.wheelSpin || 0;
      for (let i = 0; i < 8; i++) {
        const a0 = spin + (i / 8) * Math.PI * 2, a1 = spin + ((i + 1) / 8) * Math.PI * 2;
        const q = (a, side) => [wp[0] + R[0] * side + F[0] * Math.cos(a) * rad,
          wp[1] + Math.sin(a) * rad, wp[2] + R[1] * side + F[1] * Math.cos(a) * rad];
        pushPoly([q(a0, -0.45), q(a0, 0.45), q(a1, 0.45), q(a1, -0.45)], [0.30,0.20,0.13]);
      }
      sphere(wp[0], wp[1], wp[2], 0.85, 0.85, 0.85, [0.72,0.55,0.34], { seg: 6, rings: 3 });
    }
    const mastTop = P(0, 19.5, 1.4), mastBase = P(0, 3.6, 1.4);
    beam(mastBase, mastTop, 0.55, [0.45,0.32,0.20]);
    const flutter = Math.sin(elapsed * 5 + x * 0.01) * (0.6 + Math.abs(v.speed) * 0.03);
    const sailBack = P(flutter, 5.0, -7.2);
    pushPoly([P(0, 18.8, 1.4), P(0, 5.2, 1.4), sailBack], [0.98,0.94,0.84], { alpha: 0.97 });
    pushPoly([P(0, 14.6, 1.4), P(0, 11.2, 1.4),
      [lerp(P(0, 11.2, 1.4)[0], sailBack[0], 0.55), 11.5, lerp(P(0, 11.2, 1.4)[2], sailBack[2], 0.55)],
      [lerp(P(0, 14.6, 1.4)[0], sailBack[0], 0.38), 14.8, lerp(P(0, 14.6, 1.4)[2], sailBack[2], 0.38)]],
      v.color, { alpha: 0.97 });
    pushPoly([mastTop, P(0, 16.2, 1.2), P(1.8 + flutter * 0.4, 16.9, -0.6)], [0.92,0.30,0.28]);
    const lp = P(2.6, 6.4, 4.8);
    beam(P(2.6, 3.8, 4.6), lp, 0.3, [0.3,0.22,0.16]);
    sphere(lp[0], lp[1], lp[2], 0.85, 1.0, 0.85, [1,0.78,0.34], { emissive: true, seg: 7, rings: 4 });
    if (night > 0.25) glowDisc(lp[0], lp[1], lp[2], 7, [1,0.72,0.3], 0.30 * night);
    if (v.driver) {
      const dp = P(0, 4.1, -3.2);
      drawPerson({ ...(v.driverLook || G.playerLook), x: dp[0], z: dp[2], y: dp[1], heading, phase: 0, speed: 0, sitting: true });
    }
  }
  function drawBoat(v, G) {
    const { x, z, heading } = v;
    const y = WATER_Y + Math.sin(elapsed * 1.4 + x * 0.02) * 0.35;
    const sinH = Math.sin(heading), cosH = Math.cos(heading);
    const F = [sinH, cosH], R = [cosH, -sinH];
    const P = (r, up, f) => [x + R[0] * r + F[0] * f, y + up, z + R[1] * r + F[1] * f];
    pushPoly([P(-3.4, 1.6, -6), P(3.4, 1.6, -6), P(2.2, 1.9, 4), P(0, 3.4, 8.6), P(-2.2, 1.9, 4)], [0.58,0.38,0.22]);
    pushPoly([P(-3.4, 1.6, -6), P(-2.2, 1.9, 4), P(0, 3.4, 8.6), P(0, 0.2, 6.4), P(-1.8, -0.4, -5)], scaleC(v.color, 0.9));
    pushPoly([P(3.4, 1.6, -6), P(1.8, -0.4, -5), P(0, 0.2, 6.4), P(0, 3.4, 8.6), P(2.2, 1.9, 4)], v.color);
    box(...P(0, 1.7, -2.6), 4.8, 0.7, 2.2, heading, [0.72,0.54,0.34]);
    beam(P(0, 1.8, 0.6), P(0, 15.5, 0.6), 0.5, [0.45,0.32,0.2]);
    const flutter = Math.sin(elapsed * 4) * 0.5;
    pushPoly([P(0, 15, 0.6), P(0, 4.4, 0.6), P(flutter, 4.8, -6.4)], [0.97,0.95,0.90], { alpha: 0.97 });
    pushPoly([P(0, 12.6, 0.6), P(0, 10.2, 0.6), P(flutter * 0.6, 10.4, -3.6)], [0.24,0.52,0.72], { alpha: 0.97 });
    if (v.driver) {
      const dp = P(0, 2.2, -2.8);
      drawPerson({ ...G.playerLook, x: dp[0], z: dp[2], y: dp[1], heading, phase: 0, speed: 0, sitting: true });
    }
  }
  function drawAnimal(a) {
    const y = heightAt(a.x, a.z);
    const sinH = Math.sin(a.heading), cosH = Math.cos(a.heading);
    const F = [sinH, cosH], R = [cosH, -sinH];
    const P = (r, up, f) => [a.x + R[0] * r + F[0] * f, y + up, a.z + R[1] * r + F[1] * f];
    shadowBlob(a.x, a.z, 3.2, y);
    if (a.kind === 'sheep') {
      sphere(a.x, y + 2.6, a.z, 2.5, 2.1, 3.1, [0.96,0.94,0.90], { seg: 8, rings: 5 });
      const hp = P(0, a.grazing ? 1.6 : 3.4, 3.6);
      sphere(hp[0], hp[1], hp[2], 1.0, 1.05, 1.25, [0.30,0.26,0.28], { seg: 7, rings: 4 });
      for (const [r, f] of [[-1.2,1.6], [1.2,1.6], [-1.2,-1.8], [1.2,-1.8]]) {
        beam(P(r, 1.8, f), P(r, 0.1, f), 0.55, [0.30,0.26,0.28]);
      }
    } else if (a.kind === 'deer') {
      const body = [0.72,0.50,0.32];
      sphere(a.x, y + 3.6, a.z, 1.9, 1.8, 3.3, body, { seg: 8, rings: 5 });
      beam(P(0, 4.4, 2.8), P(0, 6.6, 4.0), 1.15, body);
      sphere(...P(0, 7.0, 4.6), 0.95, 1.0, 1.35, body, { seg: 7, rings: 4 });
      for (const side of [-1,1]) {
        beam(P(side * 0.5, 7.8, 4.2), P(side * 1.5, 9.6, 3.6), 0.28, [0.85,0.78,0.62]);
        beam(P(side * 1.1, 8.9, 3.8), P(side * 1.9, 9.9, 4.4), 0.22, [0.85,0.78,0.62]);
      }
      const trot = Math.sin(a.phase) * clamp(a.speed / 8, 0, 1) * 1.1;
      for (const [r, f, ph] of [[-1, 2, trot], [1, 2, -trot], [-1, -2.2, -trot], [1, -2.2, trot]]) {
        beam(P(r, 3.0, f), P(r, 0.1, f + ph), 0.5, scaleC(body, 0.85));
      }
      sphere(...P(0, 4.6, -3.4), 0.7, 0.9, 0.7, [0.97,0.95,0.92], { seg: 6, rings: 4 });
    }
  }

  function drawHorse(v, G) {
    const y = heightAt(v.x, v.z) + 0.4;
    const sinH = Math.sin(v.heading), cosH = Math.cos(v.heading);
    const F = [sinH, cosH], R = [cosH, -sinH];
    const P = (r, up, f) => [v.x + R[0] * r + F[0] * f, y + up, v.z + R[1] * r + F[1] * f];
    const gallop = clamp(Math.abs(v.speed) / 40, 0, 1);
    const bob = Math.sin(v.phase * 2) * 0.55 * gallop;
    shadowBlob(v.x, v.z, 5.2, y);
    sphere(v.x, y + 6.4 + bob, v.z, 2.5, 2.5, 5.4, v.color, { seg: 9, rings: 6 });
    beam(P(0, 7.4 + bob, 4.4), P(0, 10.6 + bob, 6.6), 1.7, v.color);
    sphere(...P(0, 11.0 + bob, 7.8), 1.25, 1.35, 2.3, v.color, { seg: 8, rings: 5 });
    if (v.kind === 'unicorn') {
      cone(...P(0, 13.2 + bob, 8.4), 0.62, 4.6, 6, [0.82,0.92,1], { emissive: true });
      glowDisc(...P(0, 14.6 + bob, 8.4), 5.5, [0.62,0.94,0.90], 0.55);
      for (let mane = 0; mane < 6; mane++) {
        sphere(...P(0, 12.4 - mane * 0.85 + bob, 5.6 - mane * 0.55), 0.95, 1.25, 0.95,
          [[0.98,0.62,0.82], [0.52,0.94,0.86], [0.62,0.78,1], [1,0.84,0.42]][mane % 4],
          { seg: 7, rings: 5, emissive: true, alpha: 0.94 });
      }
    } else {
      beam(P(0, 12.2 + bob, 5.4), P(0, 8.6 + bob, 3.4), 0.85, [0.22,0.16,0.12]);
    }
    for (const side of [-1,1]) {
      cone(...P(side * 0.8, 12.3 + bob, 6.6), 0.42, 1.5, 4, scaleC(v.color, 0.85));
      sphere(...P(side * 1.05, 11.3 + bob, 8.6), 0.34, 0.34, 0.34, [0.10,0.08,0.08], { seg: 6, rings: 4 });
    }
    const swing = Math.sin(v.phase) * (0.4 + gallop * 2.6);
    for (const [r, f, ph] of [[-1.4, 3.6, swing], [1.4, 3.6, -swing], [-1.4, -3.8, -swing], [1.4, -3.8, swing]]) {
      beam(P(r, 5.2 + bob, f), P(r, 0.2, f + ph), 0.72, scaleC(v.color, 0.88));
    }
    beam(P(0, 7.6 + bob, -5.2), P(0, 3.4 + bob, -7.0), 0.8, [0.22,0.16,0.12]);
    box(...P(0, 8.9 + bob, -0.4), 4.4, 1.1, 4.6, v.heading, [0.72,0.30,0.26]);
    box(...P(0, 9.6 + bob, -0.4), 3.4, 0.9, 3.2, v.heading, [0.48,0.32,0.18]);
    if (v.driver) {
      const dp = P(0, 10.0 + bob, -0.4);
      drawPerson({ ...G.playerLook, x: dp[0], z: dp[2], y: dp[1], heading: v.heading, phase: v.phase, speed: Math.abs(v.speed), sitting: true });
    }
  }

  function drawGriffin(v, G) {
    const y = v.y;
    const sinH = Math.sin(v.heading), cosH = Math.cos(v.heading);
    const F = [sinH, cosH], R = [cosH, -sinH];
    const P = (r, up, f) => [v.x + R[0] * r + F[0] * f, y + up, v.z + R[1] * r + F[1] * f];
    const flying = y > heightAt(v.x, v.z) + 3;
    const flap = Math.sin(v.phase) * (flying ? 5.5 : 1.2);
    const bob = Math.sin(v.phase * 0.5) * 0.5;
    shadowBlob(v.x, v.z, 6.5, Math.max(heightAt(v.x, v.z), WATER_Y));
    sphere(v.x, y + 6.6 + bob, v.z, 2.9, 2.8, 6.2, [0.88,0.68,0.42], { seg: 10, rings: 6 });
    sphere(v.x, y + 5.4 + bob, v.z, 2.4, 2.0, 5.2, [0.96,0.90,0.78], { seg: 9, rings: 5 });
    beam(P(0, 7.8 + bob, 4.8), P(0, 11.4 + bob, 7.0), 1.9, [0.96,0.93,0.88]);
    sphere(...P(0, 12.0 + bob, 8.2), 1.7, 1.8, 2.4, [0.98,0.96,0.92], { seg: 9, rings: 6 });
    cone(...P(0, 10.8 + bob, 10.6), 1.05, 3.6, 5, [0.98,0.72,0.24], { emissive: true });
    for (const side of [-1,1]) {
      sphere(...P(side * 1.35, 12.6 + bob, 9.0), 0.42, 0.42, 0.42, [0.98,0.62,0.16], { emissive: true, seg: 6, rings: 4 });
      cone(...P(side * 1.1, 13.8 + bob, 6.8), 0.55, 2.6, 4, [0.96,0.93,0.88]);
      pushPoly([P(side * 2.2, 8.6 + bob, 3.4), P(side * 17, 12.5 + flap + bob, -1.5),
        P(side * 14.5, 8.8 + flap * 0.7 + bob, -7.5), P(side * 2.4, 6.8 + bob, -4.6)],
        [0.94,0.88,0.76], { alpha: 0.98 });
      for (let feather = 0; feather < 4; feather++) {
        const fx = side * (7 + feather * 3.4);
        pushPoly([P(fx, 10.4 + flap * 0.85 + bob, -3.4 - feather * 0.9),
          P(fx + side * 2.2, 7.4 + flap * 0.65 + bob, -8.6 - feather * 0.8),
          P(fx - side * 1.6, 8.2 + flap * 0.7 + bob, -7.8 - feather * 0.8)],
          feather % 2 ? [0.98,0.78,0.38] : [0.90,0.82,0.68], { alpha: 0.97 });
      }
      beam(P(side * 1.6, 5.4 + bob, 3.8), P(side * 1.9, flying ? 3.2 : 0.2, 5.2), 0.85, [0.98,0.72,0.24]);
      beam(P(side * 1.6, 5.2 + bob, -4.0), P(side * 1.8, flying ? 3.4 : 0.2, -5.4), 0.95, [0.88,0.68,0.42]);
    }
    beam(P(0, 7.4 + bob, -6.0), P(0, 5.2 + bob, -10.5), 0.8, [0.88,0.68,0.42]);
    sphere(...P(0, 5.0 + bob, -11.4), 1.5, 1.5, 1.5, [0.52,0.94,0.86], { emissive: true, seg: 8, rings: 5 });
    glowDisc(...P(0, 5.0 + bob, -11.4), 6, [0.52,0.94,0.86], 0.5);
    box(...P(0, 9.4 + bob, -0.4), 4.8, 1.1, 5.0, v.heading, [0.62,0.30,0.62]);
    box(...P(0, 10.1 + bob, -0.4), 3.6, 0.9, 3.4, v.heading, [0.98,0.72,0.24]);
    if (v.driver) {
      const dp = P(0, 10.5 + bob, -0.4);
      drawPerson({ ...G.playerLook, x: dp[0], z: dp[2], y: dp[1], heading: v.heading, phase: v.phase, speed: Math.abs(v.speed), sitting: true });
    }
  }
  function drawGolem(g, G) {
    if (g.hp <= 0) return;
    const y = heightAt(g.x, g.z);
    const sinH = Math.sin(g.heading), cosH = Math.cos(g.heading);
    const F = [sinH, cosH], R = [cosH, -sinH];
    const P = (r, up, f) => [g.x + R[0] * r + F[0] * f, y + up, g.z + R[1] * r + F[1] * f];
    const rock = G.elapsed - g.hurtAt < 0.18 ? [0.96,0.62,0.42] : [0.46,0.47,0.50];
    const dark = scaleC(rock, 0.78);
    const stomp = Math.sin(g.phase) * clamp(g.speed / 10, 0, 1);
    const slam = clamp(1 - (G.elapsed - g.slamAt) * 2.4, 0, 1);
    shadowBlob(g.x, g.z, 7.5, y);
    for (const side of [-1,1]) {
      beam(P(side * 2.6, 6.5, stomp * side * 1.6), P(side * 3.0, 0.2, stomp * side * 3.2), 2.5, dark);
      sphere(...P(side * 3.0, 0.9, stomp * side * 3.2 + 0.8), 2.1, 1.1, 2.6, dark, { seg: 7, rings: 4 });
    }
    sphere(g.x, y + 10.5, g.z, 5.6, 5.2, 4.6, rock, { seg: 9, rings: 6 });
    sphere(...P(0, 16.8, 0.4), 3.1, 2.9, 3.0, rock, { seg: 8, rings: 5 });
    for (const side of [-1,1]) {
      sphere(...P(side * 1.25, 17.3, 3.0), 0.52, 0.52, 0.52, [1,0.55,0.16], { emissive: true, seg: 6, rings: 4 });
      const raise = slam * 7 - stomp * side * 1.8;
      beam(P(side * 5.6, 13.5, 0), P(side * 8.2, 8.5 + raise, 1.6), 2.7, rock);
      sphere(...P(side * 8.4, 7.6 + raise, 1.9), 2.5, 2.5, 2.5, dark, { seg: 7, rings: 5 });
      cone(...P(side * 3.4, 15.6, -1.4), 1.5, 4.6, 5, dark);
    }
    sphere(...P(0, 11.2, 4.3), 1.5, 1.5, 0.8, [1,0.62,0.18], { emissive: true, seg: 8, rings: 5 });
    glowDisc(g.x, y + 11.2, g.z, 8, [1,0.60,0.20], 0.30);
    for (let i = 0; i < 3; i++) {
      sphere(...P((i - 1) * 2.2, 21.6, 0), 0.72, 0.72, 0.72,
        i < g.hp ? [1,0.72,0.26] : [0.30,0.30,0.32], { emissive: i < g.hp, seg: 6, rings: 4 });
    }
  }

  function drawBuilding(b) {
    const y = (b.y ?? heightAt(b.x, b.z)) - 1.2;
    const d = dist2d(b.x, b.z, cam.x, cam.z);
    box(b.x, y, b.z, b.w, b.h, b.d, b.rot, b.wall);
    if (b.kind === 'tower') {
      cone(b.x, y + b.h, b.z, Math.max(b.w, b.d) * 0.72, b.h * 0.42 + 5, 4, b.roof);
    } else {
      roofPrism(b.x, y + b.h, b.z, b.w + 2.4, Math.min(9, b.w * 0.42), b.d + 2.4, b.rot, b.roof);
    }
    if (d > 340) return;
    const sinR = Math.sin(b.rot), cosR = Math.cos(b.rot);
    const face = (side) => {
      const normals = [[sinR, cosR], [cosR, -sinR], [-sinR, -cosR], [-cosR, sinR]];
      const tangents = [[cosR, -sinR], [-sinR, -cosR], [-cosR, sinR], [sinR, cosR]];
      const n = normals[side], t = tangents[side];
      const toCamX = cam.x - b.x, toCamZ = cam.z - b.z;
      if (n[0] * toCamX + n[1] * toCamZ < 0) return;
      const off = (side % 2 === 0 ? b.d : b.w) / 2 + 0.14;
      const span = (side % 2 === 0 ? b.w : b.d);
      const rows = Math.max(1, Math.floor(b.h / 8));
      const cols = Math.max(1, Math.floor(span / 7));
      for (let rI = 0; rI < rows; rI++) for (let cI = 0; cI < cols; cI++) {
        if (hash2(b.x * 3 + rI * 17, b.z * 5 + cI * 29 + side) < 0.24) continue;
        const along = (cI - (cols - 1) / 2) * 6.4;
        const wx = b.x + n[0] * off + t[0] * along;
        const wz = b.z + n[1] * off + t[1] * along;
        const wy = y + 5 + rI * 8;
        const lit = night > 0.3 && hash2(rI * 31 + cI, b.x) > 0.35;
        const wc = lit ? [1,0.78,0.36] : [0.16,0.30,0.44];
        pushPoly([
          [wx - t[0] * 1.15, wy, wz - t[1] * 1.15], [wx + t[0] * 1.15, wy, wz + t[1] * 1.15],
          [wx + t[0] * 1.15, wy + 3.1, wz + t[1] * 1.15], [wx - t[0] * 1.15, wy + 3.1, wz - t[1] * 1.15],
        ], wc, { emissive: lit });
      }
    };
    face(0); face(1); face(2); face(3);
    const dx = b.x + sinR * (b.d / 2 + 0.16), dz = b.z + cosR * (b.d / 2 + 0.16);
    pushPoly([
      [dx - cosR * 1.7, y + 1.2, dz + sinR * 1.7], [dx + cosR * 1.7, y + 1.2, dz - sinR * 1.7],
      [dx + cosR * 1.7, y + 6.4, dz - sinR * 1.7], [dx - cosR * 1.7, y + 6.4, dz + sinR * 1.7],
    ], [0.40,0.26,0.16]);
  }

  const PROP_VIEW = {
    flowers: 200, grass: 200, hay: 520, signpost: 440, stall: 540, lamp: 580,
    rock: 620, cactus: 660, palm: 700, crystal: 720, pine: 740, snowpine: 740, roundtree: 740,
  };
  function drawProp(p, G) {
    const d = dist2d(p.x, p.z, cam.x, cam.z);
    if (d > (PROP_VIEW[p.kind] || 1250)) return;
    const y = p.y ?? heightAt(p.x, p.z);
    const s = p.scale || 1;
    if (d < 300 && ['pine', 'snowpine', 'roundtree', 'palm', 'cactus'].includes(p.kind)) {
      shadowBlob(p.x + 2.2, p.z + 1.4, 6.4 * s, y);
    }
    switch (p.kind) {
      case 'pine': case 'snowpine': {
        const green = p.kind === 'snowpine' ? [0.20,0.42,0.40] : [0.16,0.46,0.28];
        if (d > 500) {           // far LOD: one silhouette cone
          cone(p.x, y + 2 * s, p.z, 5.4 * s, 17 * s, 7, green);
          break;
        }
        cylinder(p.x, y - 0.5, p.z, 0.9 * s, 0.6 * s, 5 * s, 5, [0.42,0.30,0.20]);
        cone(p.x, y + 3.4 * s, p.z, 5.2 * s, 9 * s, 7, green);
        cone(p.x, y + 8.2 * s, p.z, 4.0 * s, 8 * s, 7, scaleC(green, 1.1));
        cone(p.x, y + 12.6 * s, p.z, 2.7 * s, 6.4 * s, 7, scaleC(green, 1.2));
        if (p.kind === 'snowpine') cone(p.x, y + 15.4 * s, p.z, 1.7 * s, 3.6 * s, 7, [0.96,0.98,1]);
        break;
      }
      case 'roundtree': {
        const greens = [[0.30,0.62,0.28], [0.42,0.70,0.30], [0.24,0.56,0.34], [0.55,0.68,0.26]];
        const g = greens[p.variant % 4];
        if (d > 460) {           // far LOD: canopy blob on a trunk stub
          cylinder(p.x, y - 0.5, p.z, 1.0 * s, 0.8 * s, 6 * s, 5, [0.46,0.33,0.22]);
          sphere(p.x, y + 10 * s, p.z, 6.4 * s, 5.6 * s, 6.4 * s, g, { seg: 7, rings: 4 });
          break;
        }
        cylinder(p.x, y - 0.5, p.z, 1.1 * s, 0.7 * s, 6.5 * s, 5, [0.46,0.33,0.22]);
        sphere(p.x, y + 10.5 * s, p.z, 6.2 * s, 5.4 * s, 6.2 * s, g, { seg: 8, rings: 4 });
        if (d < 280) {
          sphere(p.x + 3.4 * s, y + 8.2 * s, p.z + 1.6 * s, 4.2 * s, 3.8 * s, 4.2 * s, scaleC(g, 1.1), { seg: 7, rings: 4 });
          sphere(p.x - 3.6 * s, y + 8.6 * s, p.z - 1.2 * s, 3.8 * s, 3.5 * s, 3.8 * s, scaleC(g, 0.92), { seg: 7, rings: 4 });
        }
        break;
      }
      case 'palm': {
        if (d > 760) return;
        const lean = Math.sin(p.rot) * 3.2;
        beam([p.x, y - 0.5, p.z], [p.x + lean, y + 13 * s, p.z + Math.cos(p.rot) * 2], 1.1 * s, [0.58,0.44,0.30]);
        const tx = p.x + lean, tz = p.z + Math.cos(p.rot) * 2, ty = y + 13.4 * s;
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + p.rot;
          pushPoly([[tx, ty, tz],
            [tx + Math.cos(a) * 7.5 * s, ty - 2.6 * s, tz + Math.sin(a) * 7.5 * s],
            [tx + Math.cos(a + 0.35) * 5.4 * s, ty - 0.6 * s, tz + Math.sin(a + 0.35) * 5.4 * s]],
            [0.24,0.64,0.34], { alpha: 0.96 });
        }
        sphere(tx, ty - 0.8, tz, 1.1 * s, 1.1 * s, 1.1 * s, [0.52,0.38,0.22], { seg: 6, rings: 4 });
        break;
      }
      case 'cactus': {
        if (d > 700) return;
        const g = [0.30,0.58,0.36];
        cylinder(p.x, y - 0.4, p.z, 1.5 * s, 1.3 * s, 9 * s, 7, g, { cap: true });
        beam([p.x, y + 5.4 * s, p.z], [p.x + 3.4 * s, y + 5.4 * s, p.z], 1.5 * s, g);
        cylinder(p.x + 3.4 * s, y + 5.4 * s, p.z, 1.0 * s, 0.9 * s, 4.4 * s, 7, g, { cap: true });
        beam([p.x, y + 6.8 * s, p.z], [p.x - 3.0 * s, y + 6.8 * s, p.z], 1.4 * s, g);
        cylinder(p.x - 3.0 * s, y + 6.8 * s, p.z, 0.95 * s, 0.85 * s, 3.6 * s, 7, g, { cap: true });
        sphere(p.x, y + 9.2 * s, p.z, 0.9 * s, 0.9 * s, 0.9 * s, [0.96,0.44,0.52], { seg: 6, rings: 4 });
        break;
      }
      case 'crystal': {
        if (d > 760) return;
        const cols = [[0.45,0.90,1], [0.78,0.55,1], [0.45,1,0.82]];
        const c = cols[p.variant % 3];
        cone(p.x, y - 0.6, p.z, 2.6 * s, 11 * s, 6, c, { alpha: 0.92, emissive: night > 0.3, leanX: Math.sin(p.rot) * 2.2 });
        cone(p.x + 2.6 * s, y - 0.6, p.z + 1.4 * s, 1.7 * s, 7 * s, 6, scaleC(c, 1.1), { alpha: 0.9, leanX: 1.6 });
        if (night > 0.3) glowDisc(p.x, y + 6 * s, p.z, 9 * s, c, 0.22 * night);
        break;
      }
      case 'rock': {
        if (d > 680) return;
        const grey = [0.52,0.52,0.56];
        sphere(p.x, y + 0.6 * s, p.z, 3.4 * s, 2.5 * s, 2.9 * s, grey, { seg: 7, rings: 3 });
        if (d < 300) sphere(p.x + 2.2 * s, y + 0.2 * s, p.z + 1.2 * s, 2.0 * s, 1.6 * s, 1.8 * s, scaleC(grey, 0.88), { seg: 6, rings: 3 });
        break;
      }
      case 'flowers': case 'grass': {
        if (d > 210) return;
        const cols = [[0.96,0.45,0.55], [0.98,0.80,0.30], [0.72,0.55,0.98], [0.98,0.96,0.92], [0.98,0.55,0.30]];
        for (let i = 0; i < 6; i++) {
          const ox = (hash2(p.x + i * 13, p.z) - 0.5) * 11, oz = (hash2(p.x, p.z + i * 17) - 0.5) * 11;
          cone(p.x + ox, y, p.z + oz, 0.85 * s, 2.3 * s, 4, [0.34,0.66,0.30]);
          if (p.kind === 'flowers') {
            cone(p.x + ox, y + 1.9 * s, p.z + oz, 0.85 * s, 1.3 * s, 5,
              cols[(p.variant + i) % 5], { emissive: night > 0.5 });
          }
        }
        break;
      }
      case 'lamp': {
        if (d > 620) return;
        cylinder(p.x, y, p.z, 0.32, 0.26, 7.6, 6, [0.22,0.24,0.30]);
        sphere(p.x, y + 8.3, p.z, 1.05, 1.25, 1.05, night > 0.25 ? [1,0.80,0.40] : [0.92,0.90,0.80],
          { emissive: night > 0.25, seg: 7, rings: 4 });
        cone(p.x, y + 9.3, p.z, 1.7, 1.5, 6, [0.22,0.24,0.30]);
        if (night > 0.25) glowDisc(p.x, y + 8.3, p.z, 8, [1,0.74,0.34], 0.30 * night);
        break;
      }
      case 'stall': {
        if (d > 560) return;
        const cols = [[0.88,0.34,0.30], [0.24,0.52,0.72], [0.96,0.66,0.24], [0.36,0.66,0.44]];
        box(p.x, y, p.z, 7, 3.4, 4.6, p.rot, [0.62,0.45,0.30]);
        const sinR = Math.sin(p.rot), cosR = Math.cos(p.rot);
        for (let i = 0; i < 4; i++) {
          const t = -3 + i * 2;
          pushPoly([
            [p.x + cosR * t - sinR * 3.4, y + 7.4, p.z - sinR * t - cosR * 3.4],
            [p.x + cosR * (t + 2) - sinR * 3.4, y + 7.4, p.z - sinR * (t + 2) - cosR * 3.4],
            [p.x + cosR * (t + 2) + sinR * 3.4, y + 6.2, p.z - sinR * (t + 2) + cosR * 3.4],
            [p.x + cosR * t + sinR * 3.4, y + 6.2, p.z - sinR * t + cosR * 3.4],
          ], i % 2 ? [0.97,0.94,0.88] : cols[p.variant % 4]);
        }
        for (let i = 0; i < 5; i++) {
          sphere(p.x + (hash2(i, p.x) - 0.5) * 5, y + 4.1, p.z + (hash2(p.z, i) - 0.5) * 3,
            0.95, 0.95, 0.95, cols[(p.variant + i) % 4], { seg: 6, rings: 4 });
        }
        break;
      }
      case 'fountain': {
        cylinder(p.x, y, p.z, 9, 9.6, 2.2, 12, [0.78,0.80,0.84], { cap: true });
        cylinder(p.x, y + 1.9, p.z, 8.2, 8.2, 0.5, 12, [0.35,0.78,0.92], { cap: true, alpha: 0.9 });
        cylinder(p.x, y + 2, p.z, 1.1, 0.8, 6.5, 8, [0.84,0.86,0.90]);
        sphere(p.x, y + 10.2, p.z, 1.7, 2.1, 1.7, [0.55,0.88,0.98], { seg: 8, rings: 5, alpha: 0.92, emissive: night > 0.4 });
        break;
      }
      case 'clocktower': {
        box(p.x, y - 1, p.z, 13, 52, 13, p.rot, [0.94,0.88,0.78]);
        cone(p.x, y + 51, p.z, 11, 17, 4, [0.24,0.44,0.62]);
        const sinR = Math.sin(p.rot), cosR = Math.cos(p.rot);
        const fx = p.x + sinR * 6.7, fz = p.z + cosR * 6.7;
        cylinder(fx, y + 38, fz, 4.6, 4.6, 0.6, 14, [0.98,0.96,0.90], { emissive: night > 0.3 });
        const hourA = (G.timeOfDay / 12) * Math.PI * 2;
        beam([fx + sinR * 0.5, y + 41.6, fz + cosR * 0.5],
          [fx + sinR * 0.5 + Math.cos(hourA) * 3.4, y + 41.6 + Math.sin(hourA) * 3.4, fz + cosR * 0.5], 0.45, [0.16,0.18,0.26]);
        break;
      }
      case 'dock': {
        box(p.x, WATER_Y + 0.7, p.z, 7, 1.1, 34, p.rot, [0.55,0.40,0.27]);
        for (const [ox, oz] of [[-3,-14], [3,-14], [-3,14], [3,14]]) {
          const [rx, rz] = rotY(ox, oz, p.rot);
          cylinder(p.x + rx, WATER_Y - 3, p.z + rz, 0.7, 0.7, 5.5, 6, [0.42,0.30,0.20]);
        }
        break;
      }
      case 'boat': {
        drawBoat({ x: p.x, z: p.z, heading: p.rot, color: [[0.80,0.32,0.28], [0.24,0.52,0.72], [0.30,0.64,0.46], [0.92,0.62,0.22]][p.variant % 4], driver: false }, G);
        break;
      }
      case 'crate': {
        box(p.x, y, p.z, 3.4 * s, 3.4 * s, 3.4 * s, p.rot, [0.66,0.50,0.33]);
        break;
      }
      case 'beacon': {
        const lit = G.beaconLit && G.beaconLit.some((b) => dist2d(b.x, b.z, p.x, p.z) < 4);
        cylinder(p.x, y - 1, p.z, 3.4, 2.6, 15, 8, [0.72,0.70,0.68]);
        cylinder(p.x, y + 14, p.z, 2.2, 2.2, 3.6, 8, lit ? [1,0.72,0.26] : [0.55,0.62,0.68], { emissive: lit });
        cone(p.x, y + 17.6, p.z, 3.2, 3.4, 8, [0.30,0.34,0.44]);
        if (lit) {
          glowDisc(p.x, y + 15.8, p.z, 15, [1,0.70,0.26], 0.4);
          cone(p.x, y + 18, p.z, 5.5, 46, 8, [1,0.78,0.34], { alpha: 0.13, emissive: true, noFog: true });
        }
        break;
      }
      case 'windmill': {
        cylinder(p.x, y - 1, p.z, 8.5, 6.2, 30, 10, [0.95,0.90,0.80]);
        cone(p.x, y + 29, p.z, 8.2, 10, 10, [0.72,0.34,0.26]);
        const sinR = Math.sin(p.rot), cosR = Math.cos(p.rot);
        const hub = [p.x + sinR * 7.6, y + 31, p.z + cosR * 7.6];
        const spin = elapsed * 0.55;
        for (let i = 0; i < 4; i++) {
          const a = spin + (i / 4) * Math.PI * 2;
          const tip = [hub[0] + cosR * Math.cos(a) * 17, hub[1] + Math.sin(a) * 17, hub[2] - sinR * Math.cos(a) * 17];
          beam(hub, tip, 0.7, [0.50,0.38,0.26]);
          const side = [cosR * Math.cos(a + Math.PI / 2) * 4.6, Math.sin(a + Math.PI / 2) * 4.6, -sinR * Math.cos(a + Math.PI / 2) * 4.6];
          pushPoly([hub,
            [lerp(hub[0], tip[0], 0.96), lerp(hub[1], tip[1], 0.96), lerp(hub[2], tip[2], 0.96)],
            [tip[0] + side[0], tip[1] + side[1], tip[2] + side[2]],
            [hub[0] + side[0] * 0.4, hub[1] + side[1] * 0.4, hub[2] + side[2] * 0.4]],
            [0.97,0.94,0.86], { alpha: 0.95 });
        }
        sphere(hub[0], hub[1], hub[2], 1.6, 1.6, 1.6, [0.42,0.30,0.20], { seg: 7, rings: 4 });
        break;
      }
      case 'well': {
        cylinder(p.x, y, p.z, 4.4, 4.8, 3.2, 10, [0.66,0.64,0.62], { cap: true });
        cylinder(p.x, y + 2.9, p.z, 3.8, 3.8, 0.4, 10, [0.30,0.62,0.80], { cap: true });
        beam([p.x - 4, y + 3, p.z], [p.x - 4, y + 10, p.z], 0.7, [0.50,0.38,0.26]);
        beam([p.x + 4, y + 3, p.z], [p.x + 4, y + 10, p.z], 0.7, [0.50,0.38,0.26]);
        roofPrism(p.x, y + 10, p.z, 11, 3.6, 8, 0, [0.72,0.34,0.26]);
        break;
      }
      case 'fence': {
        box(p.x, y, p.z, 9.5, 0.55, 0.4, p.rot, [0.60,0.46,0.32]);
        const [rx, rz] = rotY(-4.4, 0, p.rot);
        box(p.x + rx, y, p.z + rz, 0.7, 3.4, 0.7, p.rot, [0.54,0.40,0.28]);
        break;
      }
      case 'hay': {
        if (d > 560) return;
        cylinder(p.x, y + 0.2, p.z, 3.1 * s, 3.1 * s, 4.4 * s, 9, [0.92,0.76,0.36], { cap: true });
        break;
      }
      case 'castle': {
        const stone = [0.82,0.80,0.78], stoneD = [0.68,0.67,0.68];
        box(p.x, y - 2, p.z, 64, 34, 52, p.rot, stone);
        box(p.x, y + 32, p.z, 44, 26, 38, p.rot, scaleC(stone, 1.04));
        for (const [ox, oz] of [[-32,-26], [32,-26], [32,26], [-32,26]]) {
          const [rx, rz] = rotY(ox, oz, p.rot);
          cylinder(p.x + rx, y - 2, p.z + rz, 10, 8.6, 52, 10, stoneD);
          cone(p.x + rx, y + 50, p.z + rz, 11.5, 19, 10, [0.30,0.34,0.66]);
          pushPoly([[p.x + rx, y + 69, p.z + rz], [p.x + rx, y + 64.5, p.z + rz],
            [p.x + rx + 9 + Math.sin(elapsed * 3 + ox) * 1.4, y + 67, p.z + rz + 3]], [0.86,0.30,0.34]);
        }
        cylinder(p.x, y + 56, p.z, 13, 11, 30, 10, stone);
        cone(p.x, y + 86, p.z, 15, 24, 10, [0.34,0.38,0.72]);
        sphere(p.x, y + 112, p.z, 2.6, 2.6, 2.6, [1,0.84,0.36], { emissive: true, seg: 8, rings: 5 });
        if (night > 0.25) glowDisc(p.x, y + 112, p.z, 17, [1,0.80,0.34], 0.4 * night);
        for (let i = 0; i < 9; i++) {
          const [rx, rz] = rotY(-28 + i * 7, 26.5, p.rot);
          box(p.x + rx, y + 32, p.z + rz, 4, 4.6, 2.4, p.rot, stoneD);
        }
        const [gx, gz] = rotY(0, 26.4, p.rot);
        box(p.x + gx, y - 1, p.z + gz, 13, 19, 2.2, p.rot, [0.34,0.24,0.18]);
        for (const side of [-13,13]) {
          const [rx, rz] = rotY(side, 26.6, p.rot);
          pushPoly([[p.x + rx - 3, y + 30, p.z + rz], [p.x + rx + 3, y + 30, p.z + rz],
            [p.x + rx + 3, y + 17, p.z + rz], [p.x + rx, y + 13.5, p.z + rz], [p.x + rx - 3, y + 17, p.z + rz]],
            [0.30,0.38,0.78]);
        }
        break;
      }
      case 'lighthouse': {
        for (let i = 0; i < 6; i++) {
          cylinder(p.x, y - 1 + i * 11, p.z, 8.6 - i * 0.75, 7.9 - i * 0.75, 11, 12,
            i % 2 ? [0.94,0.94,0.92] : [0.86,0.30,0.28]);
        }
        cylinder(p.x, y + 65, p.z, 6.4, 6.4, 2.2, 12, [0.26,0.30,0.40], { cap: true });
        const lampOn = night > 0.22 || G.lighthouseLit;
        cylinder(p.x, y + 67.2, p.z, 4.6, 4.6, 7.5, 10, lampOn ? [1,0.84,0.42] : [0.62,0.76,0.84], { emissive: lampOn });
        cone(p.x, y + 74.7, p.z, 6.2, 7.5, 10, [0.26,0.30,0.44]);
        if (lampOn) {
          const a = elapsed * 0.45;
          for (const dir of [0, Math.PI]) {
            const bx = p.x + Math.cos(a + dir) * 330, bz = p.z + Math.sin(a + dir) * 330;
            pushPoly([[p.x, y + 71, p.z],
              [bx, y + 42, bz + 42], [bx, y + 100, bz - 42]],
              [1,0.86,0.48], { alpha: 0.23, emissive: true, noFog: true });
          }
          glowDisc(p.x, y + 71, p.z, 26, [1,0.82,0.40], 0.5);
        }
        break;
      }
      case 'observatory': {
        cylinder(p.x, y - 2, p.z, 17, 15, 26, 12, [0.88,0.86,0.84]);
        sphere(p.x, y + 26, p.z, 15.5, 12, 15.5, [0.36,0.52,0.72], { seg: 12, rings: 6 });
        beam([p.x, y + 34, p.z], [p.x + 26, y + 52, p.z - 14], 4.6, [0.78,0.62,0.34]);
        beam([p.x + 22, y + 49, p.z - 12], [p.x + 30, y + 55, p.z - 16], 5.6, [0.62,0.48,0.28]);
        box(p.x + 24, y - 1, p.z + 18, 15, 10, 12, 0.5, [0.94,0.88,0.78]);
        roofPrism(p.x + 24, y + 9, p.z + 18, 17, 5, 14, 0.5, [0.72,0.34,0.26]);
        break;
      }
      case 'eldertree': {
        cylinder(p.x, y - 2, p.z, 9.5, 6.4, 34, 9, [0.48,0.36,0.26]);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + 0.4;
          beam([p.x, y + 26, p.z],
            [p.x + Math.cos(a) * 24, y + 44 + hash2(i, 3) * 8, p.z + Math.sin(a) * 24], 3.6, [0.50,0.38,0.27]);
          sphere(p.x + Math.cos(a) * 27, y + 50 + hash2(i, 3) * 8, p.z + Math.sin(a) * 27,
            15, 11, 15, i % 2 ? [0.30,0.62,0.30] : [0.38,0.70,0.32], { seg: 9, rings: 5 });
        }
        sphere(p.x, y + 62, p.z, 21, 15, 21, [0.34,0.68,0.32], { seg: 10, rings: 6 });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + elapsed * 0.02;
          const lx = p.x + Math.cos(a) * 20, lz = p.z + Math.sin(a) * 20;
          const ly = y + 40 + Math.sin(elapsed * 1.6 + i) * 1.4;
          sphere(lx, ly, lz, 1.15, 1.45, 1.15, [1,0.76,0.36], { emissive: night > 0.2, seg: 6, rings: 4 });
          if (night > 0.2) glowDisc(lx, ly, lz, 6, [1,0.72,0.32], 0.3 * night);
        }
        box(p.x, y - 0.5, p.z + 8.6, 6, 10, 1.6, 0, [0.36,0.25,0.17]);
        break;
      }
      case 'column': {
        cylinder(p.x, y - 1, p.z, 3.6, 3.2, 26 * s, 9, [0.90,0.84,0.72]);
        box(p.x, y + 26 * s, p.z, 8.4, 2.6, 8.4, p.rot, [0.86,0.80,0.68]);
        box(p.x, y - 1.4, p.z, 9, 2.4, 9, p.rot, [0.84,0.78,0.66]);
        break;
      }
      case 'pyramid': {
        cone(p.x, y - 2, p.z, 44, 40, 4, [0.90,0.78,0.56]);
        cone(p.x, y + 30, p.z, 13, 12, 4, [0.98,0.82,0.36], { emissive: night > 0.4 });
        box(p.x, y - 1, p.z + 30, 10, 14, 3, 0, [0.30,0.22,0.16]);
        break;
      }
      case 'tent': {
        const cols = [[0.88,0.52,0.30], [0.36,0.58,0.66], [0.76,0.66,0.44], [0.66,0.38,0.48]];
        cone(p.x, y - 0.4, p.z, 7.5 * s, 9.5 * s, 7, cols[p.variant % 4]);
        sphere(p.x, y + 9.8 * s, p.z, 0.9, 0.9, 0.9, [0.96,0.80,0.36], { seg: 6, rings: 4 });
        break;
      }
      case 'campfire': {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          sphere(p.x + Math.cos(a) * 3.4, y + 0.6, p.z + Math.sin(a) * 3.4, 1.3, 1.0, 1.3, [0.5,0.5,0.54], { seg: 6, rings: 4 });
        }
        const flick = 1 + Math.sin(elapsed * 11) * 0.16;
        cone(p.x, y + 0.6, p.z, 2.5 * flick, 6.4 * flick, 7, [0.98,0.52,0.16], { emissive: true, alpha: 0.94 });
        cone(p.x, y + 0.8, p.z, 1.5 * flick, 4.4 * flick, 7, [1,0.84,0.34], { emissive: true, alpha: 0.96 });
        glowDisc(p.x, y + 3.4, p.z, 13, [1,0.60,0.22], 0.34 + night * 0.3);
        break;
      }
      case 'bridge': {
        const sinR = Math.sin(p.rot), cosR = Math.cos(p.rot);
        for (let i = 0; i < 12; i++) {
          const t = -1 + (i / 11) * 2;
          const bx = p.x + sinR * t * 105, bz = p.z + cosR * t * 105;
          const by = WATER_Y + 4.6 + (1 - t * t) * 7;
          box(bx, by, bz, 15, 1.6, 19, p.rot, [0.62,0.47,0.32]);
          for (const side of [-7,7]) {
            const [rx, rz] = rotY(side, 0, p.rot);
            box(bx + rx, by + 1.6, bz + rz, 0.8, 3.4, 18, p.rot, [0.54,0.40,0.28]);
          }
          if (i % 3 === 0) {
            cylinder(bx, WATER_Y - 4, bz, 2.2, 2.2, by - WATER_Y + 4, 7, [0.50,0.40,0.30]);
          }
        }
        break;
      }
      case 'signpost': {
        if (d > 480) return;
        cylinder(p.x, y, p.z, 0.45, 0.4, 8.6, 6, [0.52,0.40,0.28]);
        box(p.x + 2.6, y + 6.6, p.z, 7.4, 1.7, 0.5, p.rot, [0.72,0.56,0.38]);
        box(p.x - 2.4, y + 4.8, p.z, 6.6, 1.7, 0.5, p.rot + 1.2, [0.66,0.50,0.34]);
        break;
      }
      default: break;
    }
  }

  function drawSkyAndSea(G) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, css(scaleC(sky.zenith, 0.82)));
    grad.addColorStop(0.34, css(sky.zenith));
    grad.addColorStop(0.55, css(mix(sky.zenith, sky.horizon, 0.62)));
    grad.addColorStop(0.68, css(mix(sky.horizon, sky.sunTint, 0.38)));
    grad.addColorStop(0.76, css(sky.horizon));
    grad.addColorStop(0.86, css(mix(sky.horizon, [0.16,0.44,0.58], 0.62)));
    grad.addColorStop(1, css(mix(sky.horizon, [0.07,0.30,0.48], 0.78)));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    if (night > 0.12) {
      ctx.fillStyle = '#ffffff';
      for (const [az, el, bright] of stars) {
        const dir = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
        const p = project([cam.x + dir[0] * 4000, cam.y + dir[1] * 4000, cam.z + dir[2] * 4000]);
        if (!p) continue;
        ctx.globalAlpha = night * bright * (0.65 + 0.35 * Math.sin(elapsed * 2 + az * 9));
        ctx.fillRect(p[0], p[1], bright > 0.82 ? 2.4 : 1.4, bright > 0.82 ? 2.4 : 1.4);
      }
      ctx.globalAlpha = 1;
    }
    const sunP = project([cam.x + sunDir[0] * 4200, cam.y + sunDir[1] * 4200, cam.z + sunDir[2] * 4200]);
    if (sunP && sunDir[1] > -0.12) {
      const glow = ctx.createRadialGradient(sunP[0], sunP[1], 4, sunP[0], sunP[1], 190);
      glow.addColorStop(0, css(sky.sunTint, 0.85));
      glow.addColorStop(0.22, css(sky.sunTint, 0.34));
      glow.addColorStop(1, css(sky.sunTint, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(sunP[0] - 200, sunP[1] - 200, 400, 400);
      ctx.fillStyle = css(mix(sky.sunTint, [1,1,1], 0.55));
      ctx.beginPath(); ctx.arc(sunP[0], sunP[1], 30, 0, Math.PI * 2); ctx.fill();
    }
    const moonDir = [-sunDir[0], Math.max(0.22, -sunDir[1] + 0.35), -sunDir[2]];
    const moonP = project([cam.x + moonDir[0] * 4200, cam.y + moonDir[1] * 4200, cam.z + moonDir[2] * 4200]);
    if (moonP && night > 0.2) {
      ctx.globalAlpha = night;
      ctx.fillStyle = '#f4f6ff';
      ctx.beginPath(); ctx.arc(moonP[0], moonP[1], 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = css(sky.zenith);
      ctx.beginPath(); ctx.arc(moonP[0] + 11, moonP[1] - 6, 20, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    const glint = clamp(sunDir[1], 0, 1) * 0.5 + night * 0.16;
    if (glint > 0.04) {
      ctx.strokeStyle = css(mix(sky.sunTint, [1,1,1], 0.4), glint);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 130; i++) {
        const a = hash2(i, 71) * Math.PI * 2;
        const r = 820 + hash2(i, 97) * 900;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (dist2d(x, z, cam.x, cam.z) > 1500) continue;
        const p = project([x + Math.sin(elapsed * 1.3 + i) * 6, WATER_Y + 0.4, z]);
        if (!p) continue;
        const len = clamp(2600 / p[2], 3, 26);
        ctx.moveTo(p[0] - len / 2, p[1]);
        ctx.lineTo(p[0] + len / 2, p[1]);
      }
      ctx.stroke();
    }
  }
  function drawClouds(G) {
    const dark = G.weather === 'rain' ? 0.55 : 1;
    const base = scaleC(mix([1,1,1], sky.horizon, 0.34), (0.34 + sky.ambient * 0.72) * dark);
    for (const c of clouds) {
      const x = ((c.x + elapsed * 7 + 1500) % 3000) - 1500;
      const p = project([x, c.y, c.z]);
      if (!p || p[2] > 2100) continue;
      const scale = focal / p[2];
      for (let layer = 0; layer < 3; layer++) {
        const shadeC = layer === 0 ? scaleC(base, 0.72)
          : layer === 1 ? base : mix(base, sky.sunTint, 0.42);
        ctx.fillStyle = css(shadeC, layer === 0 ? 0.62 : 0.86);
        for (let i = 0; i < c.puffs; i++) {
          const ox = (hash2(c.seed * 10 + i, 1) - 0.5) * c.s * 1.9 * scale;
          const oy = (hash2(i, c.seed * 7) - 0.5) * c.s * 0.36 * scale
            + (1 - layer) * c.s * 0.16 * scale;
          const rx = c.s * (0.55 + hash2(i, 9) * 0.45) * scale * (1 - layer * 0.13);
          ctx.beginPath();
          ctx.ellipse(p[0] + ox, p[1] + oy, rx, rx * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  function drawAirship(G) {
    const t = elapsed * 0.016 + 1.2;
    const x = Math.cos(t) * 640, z = Math.sin(t) * 640;
    const y = 238 + Math.sin(elapsed * 0.24) * 9;
    const heading = t + Math.PI / 2;
    const sinH = Math.sin(heading), cosH = Math.cos(heading);
    const F = [sinH, cosH], R = [cosH, -sinH];
    const P = (r, up, f) => [x + R[0] * r + F[0] * f, y + up, z + R[1] * r + F[1] * f];
    for (let i = 0; i < 6; i++) {
      const f0 = -46 + i * 15.5;
      sphere(...P(0, 0, f0 + 7), 15.5 - Math.abs(i - 2.5) * 1.7, 15.5 - Math.abs(i - 2.5) * 1.7, 10.5,
        i % 2 ? [0.96,0.92,0.84] : [0.86,0.36,0.30], { seg: 10, rings: 6 });
    }
    cone(...P(0, 2, -58), 9, 16, 6, [0.30,0.44,0.66]);
    box(...P(0, -21, 0), 11, 7.5, 34, heading, [0.52,0.37,0.24]);
    box(...P(0, -17.5, 4), 11.6, 3.4, 20, heading, night > 0.3 ? [1,0.80,0.42] : [0.55,0.78,0.90],
      { emissive: night > 0.3 });
    for (const side of [-8.5,8.5]) {
      beam(P(side, -18, -13), P(side, -18, -17), 0.8, [0.3,0.24,0.2]);
      const pp = P(side, -18, -17.6);
      const spin = elapsed * 22;
      beam([pp[0], pp[1] - 5, pp[2]], [pp[0], pp[1] + 5, pp[2]], 1.1, [0.85,0.80,0.72]);
      beam([pp[0] + Math.cos(spin) * 5, pp[1], pp[2] + Math.sin(spin) * 5],
        [pp[0] - Math.cos(spin) * 5, pp[1], pp[2] - Math.sin(spin) * 5], 1.1, [0.85,0.80,0.72]);
    }
    const wave = Math.sin(elapsed * 2.4) * 2.4;
    pushPoly([P(0, -24, -18), P(0, -30, -18), P(wave, -29, -52), P(wave, -23, -52)],
      [0.24,0.52,0.72], { alpha: 0.96 });
  }
  function drawAtmosphere(G) {
    const dusk = clamp(1 - Math.abs(G.timeOfDay - 18.1) / 2.6, 0, 1);
    if (dusk > 0.08) {
      const sunP = project([cam.x + sunDir[0] * 1600, 240, cam.z + sunDir[2] * 1600]);
      if (sunP) {
        for (let i = 0; i < 7; i++) {
          const spread = (i - 3) * 0.16 + Math.sin(elapsed * 0.3 + i) * 0.02;
          ctx.beginPath();
          ctx.moveTo(sunP[0], sunP[1]);
          ctx.lineTo(sunP[0] + Math.cos(spread + 2.2) * W * 0.85, sunP[1] + Math.sin(spread + 2.2) * H * 0.85);
          ctx.lineTo(sunP[0] + Math.cos(spread + 2.34) * W * 0.85, sunP[1] + Math.sin(spread + 2.34) * H * 0.85);
          ctx.closePath();
          ctx.fillStyle = css([1,0.76,0.42], 0.055 * dusk);
          ctx.fill();
        }
      }
    }
    for (let band = 0; band < 4; band++) {
      const y = H * (0.52 + band * 0.11) + Math.sin(elapsed * 0.18 + band * 2.2) * 7;
      const grad = ctx.createLinearGradient(0, y - 34, 0, y + 34);
      grad.addColorStop(0, css(sky.fog, 0));
      grad.addColorStop(0.5, css(mix(sky.fog, [0.02,0.20,0.22], 0.55), 0.20 + band * 0.05));
      grad.addColorStop(1, css(sky.fog, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, y - 34, W, 68);
    }
    for (let i = 0; i < 42; i++) {
      const drift = (elapsed * (7 + (i % 5)) + i * 47) % 340;
      const fx = G.player.x - 170 + drift;
      const fz = G.player.z - 150 + ((i * 83) % 300) + Math.sin(elapsed * 1.7 + i * 2.9) * 9;
      const fy = heightAt(fx, fz) + 4 + ((i * 29) % 17) + Math.sin(elapsed * 2.3 + i) * 2.4;
      const p = project([fx, fy, fz]);
      if (!p) continue;
      const firefly = night > 0.12 || G.timeOfDay > 17.4;
      ctx.beginPath();
      ctx.arc(p[0], p[1], firefly ? 2.6 : 3.1, 0, Math.PI * 2);
      ctx.fillStyle = firefly
        ? css(i % 3 ? [0.35,0.98,0.86] : [1,0.80,0.40], 0.55 + Math.sin(elapsed * 3.4 + i * 4) * 0.4)
        : css([0.99,0.78,0.86], 0.72);
      ctx.fill();
    }
    const px = G.player.x, pz = G.player.z;
    const cell = 17;
    for (let gx = -6; gx <= 6; gx++) for (let gz = -6; gz <= 6; gz++) {
      const cx = Math.round(px / cell) * cell + gx * cell;
      const cz = Math.round(pz / cell) * cell + gz * cell;
      const h1 = hash2(cx * 0.37, cz * 0.41);
      if (h1 < 0.42) continue;
      const d = dist2d(cx, cz, px, pz);
      if (d > 118 || d < 7) continue;
      const gy = heightAt(cx, cz);
      if (gy < WATER_Y + 0.4) continue;
      const biome = biomeAt(cx, cz, gy);
      if (biome === 'lava' || biome === 'shallows') continue;
      const sway = Math.sin(elapsed * 2.6 + cx * 0.2 + cz * 0.13) * 0.5;
      if (h1 > 0.93) {
        sphere(cx, gy + 1.1, cz, 2.1, 1.5, 2.1, [0.56,0.54,0.52], { seg: 6, rings: 4 });
      } else if (h1 > 0.84) {
        for (let f = 0; f < 3; f++) {
          sphere(cx + (f - 1) * 1.7 + sway * 0.4, gy + 1.9, cz + (f % 2) * 1.6,
            0.72, 0.72, 0.72,
            [[0.98,0.62,0.72], [0.98,0.86,0.40], [0.78,0.62,0.98]][f],
            { seg: 6, rings: 4, emissive: night > 0.5 });
        }
      } else {
        cone(cx + sway, gy, cz, 1.55, 4.6 + h1 * 2.6, 5,
          biome === 'desert' || biome === 'beach' ? [0.78,0.72,0.42]
            : biome === 'snow' ? [0.88,0.93,0.99] : [0.34,0.70,0.32]);
      }
    }
  }
  function drawAuroraRainbow(G) {
    if (night > 0.45) {
      for (let band = 0; band < 3; band++) {
        const cols = [[0.35,0.98,0.62], [0.40,0.85,0.95], [0.72,0.50,0.98]];
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          const x = -1500 + t * 3000;
          const y = 430 + Math.sin(t * 5.2 + elapsed * 0.22 + band * 1.4) * 80 + band * 58;
          const p = project([x, y, -1450 - band * 140]);
          if (!p) continue;
          if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        }
        ctx.strokeStyle = css(cols[band], 0.30 * night);
        ctx.lineWidth = 42 - band * 9;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.strokeStyle = css(cols[band], 0.55 * night);
        ctx.lineWidth = 13 - band * 3;
        ctx.stroke();
      }
    }
    const rainbowAlpha = G.coverSpectacle ? 0.14 : (G.weather === 'rain' ? 0.16 : 0.52);
    const cx = -118, cz = 448, baseY = WATER_Y + 4;
    const bands = [[0.96,0.36,0.32], [0.98,0.66,0.26], [0.98,0.90,0.36], [0.42,0.82,0.48], [0.36,0.62,0.96], [0.66,0.46,0.92]];
    bands.forEach((col, band) => {
      ctx.beginPath();
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI;
        const r = 235 - band * 13;
        const p = project([cx + Math.cos(a) * r, baseY + Math.sin(a) * r * 0.92, cz - 130]);
        if (!p) continue;
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
      ctx.strokeStyle = css(col, rainbowAlpha);
      ctx.lineWidth = 11;
      ctx.stroke();
    });
  }
  function drawEruptionWhale(G) {
    const volcano = placeById('volcano');
    const vy = heightAt(volcano.x, volcano.z);
    const cycle = (elapsed % 90) / 90;
    const erupting = cycle < 0.22 ? Math.sin((cycle / 0.22) * Math.PI) : 0;
    if (erupting > 0.03) {
      for (let i = 0; i < 26; i++) {
        const ph = (elapsed * 0.55 + i / 26) % 1;
        const spread = ph * 46;
        sphere(volcano.x + Math.sin(i * 7.3) * spread, vy + 8 + ph * 150 * erupting,
          volcano.z + Math.cos(i * 5.1) * spread,
          4 + ph * 15, 4 + ph * 13, 4 + ph * 15,
          ph < 0.4 ? [1,0.52,0.20] : [0.42,0.40,0.44],
          { seg: 6, rings: 4, alpha: (0.85 - ph * 0.55) * erupting, emissive: ph < 0.4 });
      }
      glowDisc(volcano.x, vy + 26, volcano.z, 90, [1,0.52,0.18], 0.55 * erupting);
      const p = project([volcano.x, vy + 175, volcano.z]);
      if (p && p[2] < 1700) labels.push({ text: '🌋 Cindervault erupts', x: p[0], y: p[1], depth: p[2], small: true });
    }
    const wt = elapsed * 0.045;
    const wx = -430 + Math.cos(wt) * 130, wz = 640 + Math.sin(wt) * 110;
    const breach = Math.max(0, Math.sin(elapsed * 0.42));
    const wy = WATER_Y - 4 + breach * breach * 17;
    const heading = wt + Math.PI / 2;
    const sinH = Math.sin(heading), cosH = Math.cos(heading);
    const F = [sinH, cosH], R = [cosH, -sinH];
    const P = (r, up, f) => [wx + R[0] * r + F[0] * f, wy + up, wz + R[1] * r + F[1] * f];
    const whale = [0.30,0.44,0.62];
    sphere(wx, wy + 4, wz, 9.5, 8, 30, whale, { seg: 10, rings: 6 });
    sphere(...P(0, 1.5, 8), 8.2, 6, 20, [0.88,0.92,0.96], { seg: 9, rings: 5 });
    for (const side of [-1,1]) {
      pushPoly([P(side * 7, 3, 10), P(side * 24, -2 + breach * 6, 2), P(side * 8, 0, -4)], whale, { alpha: 0.97 });
      sphere(...P(side * 6.4, 7, 24), 1.1, 1.1, 1.1, [0.08,0.10,0.16], { seg: 6, rings: 4 });
    }
    pushPoly([P(0, 5, -28), P(-17, 12 + breach * 7, -44), P(0, 8, -40), P(17, 12 + breach * 7, -44)], whale, { alpha: 0.97 });
    if (breach > 0.72) {
      for (let i = 0; i < 9; i++) {
        const ph = (elapsed * 1.4 + i / 9) % 1;
        sphere(wx + Math.sin(i * 6) * 5, wy + 13 + ph * 17, wz + Math.cos(i * 4) * 5,
          1.6 + ph * 3.4, 2.2 + ph * 3, 1.6 + ph * 3.4, [0.92,0.97,1],
          { seg: 6, rings: 4, alpha: 0.75 - ph * 0.55 });
      }
    }
    const wp = project([wx, wy + 30, wz]);
    if (wp && wp[2] < 1500) labels.push({ text: '🐋 bay whale', x: wp[0], y: wp[1], depth: wp[2], small: true });
    if (G.weather === 'rain') {
      const flashCycle = elapsed % 7.3;
      if (flashCycle < 0.16) {
        ctx.fillStyle = `rgba(235,242,255,${0.34 * (1 - flashCycle / 0.16)})`;
        ctx.fillRect(0, 0, W, H);
        const bx = W * (0.22 + hash2(Math.floor(elapsed / 7.3), 9) * 0.56);
        ctx.strokeStyle = 'rgba(255,252,220,0.95)';
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        let lx = bx, ly = 0;
        ctx.moveTo(lx, ly);
        for (let i = 0; i < 7; i++) {
          lx += (hash2(i, Math.floor(elapsed / 7.3)) - 0.5) * 90;
          ly += H * 0.075;
          ctx.lineTo(lx, ly);
        }
        ctx.stroke();
      }
    }
  }
  function drawSkyRings(G) {
    for (const ring of G.skyRings || []) {
      const ready = G.elapsed - ring.hitAt >= 45;
      const col = ready ? [0.52,0.94,0.86] : [0.55,0.58,0.62];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + elapsed * 0.9;
        sphere(ring.x + Math.cos(a) * 17, ring.y + Math.sin(a) * 17, ring.z,
          1.9, 1.9, 1.9, i % 4 === 0 ? [1,0.84,0.42] : col,
          { emissive: ready, seg: 6, rings: 4, alpha: ready ? 0.96 : 0.45 });
      }
      if (ready) glowDisc(ring.x, ring.y, ring.z, 30, col, 0.30);
      if (dist2d(ring.x, ring.z, G.player.x, G.player.z) < 420) {
        const p = project([ring.x, ring.y + 24, ring.z]);
        if (p) labels.push({ text: '⭕ sky ring', x: p[0], y: p[1], depth: p[2], small: true });
      }
    }
    // lantern reflections streaking on the bay and lake
    if (night > 0.15 || (G.timeOfDay > 17.2 && G.timeOfDay < 19.6)) {
      const spots = [[-240, 620], [-160, 700], [-330, 560], [300, -40], [360, 20], [-90, 590]];
      for (const [rx, rz] of spots) {
        for (let i = 0; i < 5; i++) {
          const wob = Math.sin(elapsed * 2.2 + i * 1.9 + rx) * 3.2;
          sphere(rx + wob, WATER_Y + 0.7, rz + i * 9, 2.6 - i * 0.35, 0.55, 5.5,
            [1,0.72,0.32], { seg: 6, rings: 4, alpha: 0.34 - i * 0.05, emissive: true });
        }
      }
    }
  }
  function drawSailingBoats(G) {
    const routes = [
      { cx: -330, cz: 560, r: 190, speed: 0.020, phase: 0.5, color: [0.92,0.44,0.34] },
      { cx: -260, cz: 700, r: 150, speed: -0.016, phase: 2.8, color: [0.30,0.66,0.92] },
      { cx: 300, cz: -60, r: 120, speed: 0.024, phase: 4.4, color: [0.98,0.76,0.32] },
    ];
    for (const route of routes) {
      const t = elapsed * route.speed + route.phase;
      const x = route.cx + Math.cos(t) * route.r;
      const z = route.cz + Math.sin(t) * route.r;
      const heading = t + (route.speed > 0 ? Math.PI / 2 : -Math.PI / 2);
      drawBoat({ x, z, heading, color: route.color, driver: false }, G);
      const sinH = Math.sin(heading), cosH = Math.cos(heading);
      sphere(x + sinH * 7, WATER_Y + 13.5, z + cosH * 7, 1.5, 1.8, 1.5,
        [1,0.74,0.32], { emissive: night > 0.2, seg: 7, rings: 5 });
      if (night > 0.2) glowDisc(x + sinH * 7, WATER_Y + 13.5, z + cosH * 7, 11, [1,0.72,0.30], 0.45);
      for (let i = 0; i < 4; i++) {
        sphere(x - sinH * (9 + i * 5), WATER_Y + 0.6, z - cosH * (9 + i * 5),
          2.2 + i * 1.3, 0.7, 3.2 + i * 1.6, [0.90,0.96,1], { seg: 7, rings: 4, alpha: 0.34 - i * 0.06 });
      }
    }
  }
  function drawNightMarket(G) {
    const port = placeById('port');
    const dusk = clamp(night + (G.timeOfDay > 16.8 && G.timeOfDay < 19.4 ? 0.7 : 0), 0, 1);
    if (dusk < 0.25) return;
    const cx = port.x, cz = port.z;
    const cy = heightAt(cx, cz);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + elapsed * 0.24;
      const x = cx + Math.cos(a) * 21, z = cz + Math.sin(a) * 21;
      const bounce = Math.abs(Math.sin(elapsed * 4.6 + i * 1.7)) * 1.5;
      drawPerson({
        x, z, y: heightAt(x, z) + bounce, heading: a + Math.PI / 2,
        phase: elapsed * 9 + i, speed: 9, scale: 0.94 + (i % 3) * 0.09,
        tunic: [[0.92,0.44,0.34], [0.30,0.66,0.92], [0.98,0.76,0.32], [0.52,0.82,0.48], [0.82,0.48,0.92]][i % 5],
        skin: SKIN[i % SKIN.length], hair: [0.24,0.16,0.12], dress: i % 2 === 0,
        detail: false,
      });
    }
    for (let i = 0; i < 12; i++) {
      const ph = (elapsed * 0.22 + i / 12) % 1;
      const a = i * 2.4 + elapsed * 0.5;
      const x = cx + Math.cos(a) * (10 + ph * 18);
      const z = cz + Math.sin(a) * (10 + ph * 18);
      const p = project([x, cy + 12 + ph * 26, z]);
      if (!p) continue;
      ctx.font = `900 ${Math.round(15 + ph * 13)}px Georgia, serif`;
      ctx.fillStyle = css([1,0.84,0.42], 0.85 * (1 - ph) * dusk);
      ctx.textAlign = 'center';
      ctx.fillText(i % 2 ? '♪' : '♫', p[0], p[1]);
    }
    glowDisc(cx, cy + 15, cz, 58, [1,0.72,0.32], 0.30 * dusk);
  }
  function drawBalloons(G) {
    const cols = [[[0.92,0.36,0.32], [0.98,0.86,0.60]], [[0.30,0.62,0.92], [0.94,0.96,0.98]], [[0.66,0.42,0.92], [0.98,0.72,0.36]]];
    for (let i = 0; i < 3; i++) {
      const t = elapsed * (0.008 + i * 0.0022) + i * 2.3;
      const x = Math.cos(t) * (430 + i * 130), z = Math.sin(t) * (430 + i * 130);
      const y = 265 + i * 38 + Math.sin(elapsed * 0.4 + i * 2) * 12;
      for (let seg = 0; seg < 6; seg++) {
        sphere(x, y, z, 24 - Math.abs(seg - 2.5) * 3.4, 27 - Math.abs(seg - 2.5) * 3.2, 24 - Math.abs(seg - 2.5) * 3.4,
          cols[i][seg % 2], { seg: 7, rings: 5 });
      }
      cone(x, y - 34, z, 9, 15, 7, cols[i][0]);
      box(x, y - 47, z, 11, 8, 11, t, [0.56,0.40,0.26]);
      beam([x - 5, y - 42, z], [x - 8, y - 24, z], 0.5, [0.40,0.32,0.24]);
      beam([x + 5, y - 42, z], [x + 8, y - 24, z], 0.5, [0.40,0.32,0.24]);
      if (night > 0.3) glowDisc(x, y - 40, z, 17, [1,0.72,0.32], 0.5);
    }
  }
  function drawSkyIsland(G) {
    const bob = Math.sin(elapsed * 0.35) * 4;
    const x = -118, z = 448, y = 132 + bob;
    cone(x, y - 52, z, 58, 54, 9, [0.52,0.46,0.44]);
    cylinder(x, y - 4, z, 62, 58, 7, 11, [0.38,0.66,0.38], { cap: true });
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + 0.4, r = 18 + (i % 3) * 15;
      const tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
      beam([tx, y + 3, tz], [tx, y + 13, tz], 1.6, [0.42,0.30,0.20]);
      sphere(tx, y + 19, tz, 8.5, 9.5, 8.5, i % 2 ? [0.30,0.62,0.36] : [0.42,0.72,0.40], { seg: 8, rings: 5 });
    }
    cone(x, y + 3, z, 7, 30, 6, [0.62,0.86,1], { emissive: true });
    glowDisc(x, y + 18, z, 34, [0.55,0.85,1], 0.35);
    const fallTop = y - 30;
    cylinder(x + 34, WATER_Y, z + 22, 5.5, 3.4, fallTop - WATER_Y, 8,
      [0.62,0.88,1], { alpha: 0.55, emissive: true });
    cylinder(x - 40, WATER_Y, z - 14, 3.6, 2.2, fallTop - 18 - WATER_Y, 7,
      [0.62,0.88,1], { alpha: 0.42, emissive: true });
    for (let i = 0; i < 5; i++) {
      const ph = (elapsed * 0.5 + i * 0.2) % 1;
      sphere(x + 34 + Math.sin(i * 7) * 6, WATER_Y + 2 + ph * 9, z + 22 + Math.cos(i * 5) * 6,
        5 + ph * 8, 2.4 + ph * 2, 5 + ph * 8, [0.90,0.96,1], { seg: 7, rings: 4, alpha: 0.30 * (1 - ph) });
    }
    const p = project([x, y + 44, z]);
    if (p && p[2] < 1400) labels.push({ text: '☁️ sky island', x: p[0], y: p[1], depth: p[2], small: true });
  }
  function drawDragon(G) {
    // VEYRATH, Chimera Langit Tiga Mahkota — Aurelia's original guardian:
    // serpentine hydra body in an S around Castle Veyra, three crowned
    // heads (solar lion-dragon, aurora stag, storm eagle), feathered
    // membrane wings, crystal spine, rune rings, foxfire tail orb.
    const castle = placeById('castle');
    const t = elapsed * 0.030 - 1.78;
    const cx = castle.x - 90, cz = castle.z + 130;
    let x = cx + Math.cos(t) * 330, z = cz + Math.sin(t) * 330;
    let y = 118 + Math.sin(elapsed * 0.5) * 12;
    if (G.coverSpectacle) { x = 260; z = 420; y = 85; }
    const heading = t + Math.PI / 2;
    const sinH = Math.sin(heading), cosH = Math.cos(heading);
    const F = [sinH, cosH], R = [cosH, -sinH];
    const DS = G.coverSpectacle ? 8.0 : 6.4;
    const P = (r, up, f) => [x + (R[0] * r + F[0] * f) * DS, y + up * DS, z + (R[1] * r + F[1] * f) * DS];
    const body = mix([0.03,0.16,0.20], [0.10,0.52,0.48], 0.38 + night * 0.25);
    const gold = [1,0.72,0.30], teal = [0.36,0.94,0.84], storm = [0.62,0.78,1];
    // serpentine S body
    for (let i = 0; i < 11; i++) {
      const sway = Math.sin(elapsed * 1.9 - i * 0.72) * (4 + i * 3.4);
      const bob = Math.sin(elapsed * 1.9 - i * 0.6) * 3.2;
      const r = 19 - i * 1.35;
      sphere(...P(sway, bob, 30 - i * 13), r, r * 0.86, 21, body, { seg: 9, rings: 6 });
      sphere(...P(sway, bob - r * 0.30, 30 - i * 13), r * 0.74, r * 0.55, 17,
        gold, { seg: 8, rings: 5, emissive: true, alpha: 0.90 });
      cone(...P(sway, bob + r * 0.62, 30 - i * 13), 2.6, 12 - i * 0.7, 5,
        i % 3 === 0 ? gold : i % 3 === 1 ? teal : storm, { emissive: true });
    }
    // feathered membrane wings
    for (const side of [-1,1]) {
      const flap = Math.sin(elapsed * 2.3) * 24;
      pushPoly([P(side * 8, 8, 18), P(side * 88, 26 + flap, -6), P(side * 76, 12 + flap * 0.7, -42), P(side * 10, 3, -20)],
        mix(body, [0.72,0.32,0.58], 0.52), { alpha: 0.97 });
      for (let feather = 0; feather < 5; feather++) {
        const fx = side * (34 + feather * 13);
        pushPoly([P(fx, 12 + flap * 0.75 - feather * 2, -14 - feather * 4),
          P(fx + side * 7, 4 + flap * 0.6 - feather * 3, -34 - feather * 5),
          P(fx - side * 5, 6 + flap * 0.65 - feather * 2, -30 - feather * 4)],
          mix([0.94,0.90,0.96], [0.62,0.78,1], feather / 5), { alpha: 0.95 });
      }
    }
    // three necks + heads, swaying independently, turning toward player
    const heads = [
      { r: 0, up: 30, f: 56, scale: 1.65, kind: 'solar', glow: gold },
      { r: -38, up: 13, f: 38, scale: 1.0, kind: 'aurora', glow: teal },
      { r: 38, up: 11, f: 48, scale: 1.0, kind: 'storm', glow: storm },
    ];
    G.veyrathHeads = [];
    heads.forEach((head, hi) => {
      const sway = Math.sin(elapsed * (1.6 + hi * 0.35) + hi * 2.2) * 5;
      for (let seg = 0; seg < 4; seg++) {
        const k = seg / 3;
        sphere(...P(head.r * k + sway * k, 6 + (head.up - 6) * k, 30 + (head.f - 30) * k),
          (10 - seg * 1.4) * head.scale, (9 - seg * 1.2) * head.scale, 13 * head.scale,
          body, { seg: 8, rings: 5 });
      }
      const hp = P(head.r + sway, head.up, head.f);
      G.veyrathHeads.push({ x: hp[0], y: hp[1], z: hp[2], kind: head.kind });
      const hs = head.scale;
      if (head.kind === 'solar') {
        for (let mane = 0; mane < 9; mane++) {
          const a = (mane / 9) * Math.PI * 2 + elapsed * 0.4;
          cone(hp[0] + Math.cos(a) * 15 * hs, hp[1] + Math.sin(a) * 15 * hs, hp[2] - 4,
            3.4 * hs, 15 * hs, 4, gold, { emissive: true });
        }
        sphere(hp[0], hp[1], hp[2], 12.5 * hs, 11.5 * hs, 17 * hs, [0.94,0.74,0.44], { seg: 9, rings: 6 });
        for (const side of [-1,1]) {
          cone(hp[0] + side * 8 * hs, hp[1] + 13 * hs, hp[2] - 2, 2.4 * hs, 17 * hs, 5,
            [0.82,0.92,1], { emissive: true });
          sphere(hp[0] + side * 6.4 * hs, hp[1] + 3.4 * hs, hp[2] + 13 * hs,
            1.9 * hs, 1.9 * hs, 1.9 * hs, gold, { emissive: true, seg: 6, rings: 4 });
        }
      } else if (head.kind === 'aurora') {
        sphere(hp[0], hp[1], hp[2], 9 * hs, 10 * hs, 15 * hs, [0.88,0.90,0.94], { seg: 9, rings: 6 });
        for (const side of [-1,1]) {
          for (let branch = 0; branch < 4; branch++) {
            cone(hp[0] + side * (6 + branch * 5.5) * hs, hp[1] + (11 + branch * 5) * hs, hp[2] - 3,
              1.7 * hs, (15 - branch * 2.4) * hs, 4, teal, { emissive: true });
          }
          sphere(hp[0] + side * 5.2 * hs, hp[1] + 2.6 * hs, hp[2] + 11 * hs,
            1.6 * hs, 1.6 * hs, 1.6 * hs, teal, { emissive: true, seg: 6, rings: 4 });
        }
      } else {
        sphere(hp[0], hp[1], hp[2], 9.5 * hs, 10.5 * hs, 14 * hs, [0.30,0.34,0.52], { seg: 9, rings: 6 });
        cone(hp[0], hp[1] - 3 * hs, hp[2] + 15 * hs, 4.6 * hs, 17 * hs, 5,
          [0.16,0.16,0.24], {});
        for (const side of [-1,1]) {
          cone(hp[0] + side * 6.5 * hs, hp[1] + 11 * hs, hp[2] - 3, 2 * hs, 14 * hs, 4,
            storm, { emissive: true });
          sphere(hp[0] + side * 5.6 * hs, hp[1] + 3.2 * hs, hp[2] + 10.5 * hs,
            1.7 * hs, 1.7 * hs, 1.7 * hs, storm, { emissive: true, seg: 6, rings: 4 });
        }
      }
      glowDisc(hp[0], hp[1], hp[2], 34 * hs, head.glow, 0.34);
    });
    // halo crown ring behind the center head (Orion signature)
    const halo = P(Math.sin(elapsed * 1.95) * 5, 34, 44);
    for (let rune = 0; rune < 18; rune++) {
      const a = (rune / 18) * Math.PI * 2 + elapsed * 0.35;
      sphere(halo[0] + Math.cos(a) * 62, halo[1] + Math.sin(a) * 62, halo[2],
        3.2, 3.2, 3.2, rune % 3 === 0 ? teal : gold, { emissive: true, seg: 6, rings: 4 });
    }
    glowDisc(halo[0], halo[1], halo[2], 78, gold, 0.22);
    // rune rings
    for (let ring = 0; ring < 3; ring++) {
      const rp = P(0, 16 - ring * 9, 18 - ring * 16);
      for (let rune = 0; rune < 10; rune++) {
        const a = (rune / 10) * Math.PI * 2 + elapsed * (0.7 + ring * 0.3) * (ring % 2 ? -1 : 1);
        sphere(rp[0] + Math.cos(a) * (34 + ring * 9), rp[1] + Math.sin(a) * (34 + ring * 9), rp[2],
          2.2, 2.2, 2.2, [gold, teal, storm][ring], { emissive: true, seg: 6, rings: 4 });
      }
    }
    // foxfire tail orb + crystal sting
    const tail = P(Math.sin(elapsed * 1.9 - 7.9) * 38, Math.sin(elapsed * 1.9 - 6.6) * 3.2, -112);
    sphere(tail[0], tail[1], tail[2], 9, 9, 9, [0.52,0.94,0.86], { emissive: true, seg: 9, rings: 6, alpha: 0.94 });
    glowDisc(tail[0], tail[1], tail[2], 42, [0.52,0.94,0.86], 0.45);
    cone(tail[0], tail[1] + 9, tail[2], 3.4, 20, 5, [0.82,0.92,1], { emissive: true });
    glowDisc(x, y, z, 150, [1,0.68,0.28], 0.28);
    const p = project([x, y + 78, z]);
    if (p && p[2] < 1700) labels.push({ text: '👑 VEYRATH · Chimera of Three Crowns', x: p[0], y: p[1], depth: p[2], small: true });
  }
  function drawTownLife(G) {
    const port = placeById('port');
    const flagCols = [[0.92,0.36,0.32], [0.98,0.72,0.26], [0.30,0.66,0.86], [0.42,0.78,0.48], [0.78,0.46,0.86]];
    for (let ring = 0; ring < 2; ring++) {
      const radius = 34 + ring * 26, height = 17 + ring * 3;
      const posts = 10;
      for (let i = 0; i < posts; i++) {
        const a0 = (i / posts) * Math.PI * 2, a1 = ((i + 1) / posts) * Math.PI * 2;
        const p0 = [port.x + Math.cos(a0) * radius, heightAt(port.x, port.z) + height, port.z + Math.sin(a0) * radius];
        const p1 = [port.x + Math.cos(a1) * radius, heightAt(port.x, port.z) + height, port.z + Math.sin(a1) * radius];
        if (dist2d(p0[0], p0[2], cam.x, cam.z) > 620) continue;
        for (let f = 0; f < 6; f++) {
          const t0 = f / 6, t1 = (f + 0.72) / 6;
          const sag = (t) => -Math.sin(t * Math.PI) * 3.2;
          const wave = Math.sin(elapsed * 3.4 + f * 1.3 + i) * 0.8;
          pushPoly([
            [lerp(p0[0], p1[0], t0), lerp(p0[1], p1[1], t0) + sag(t0), lerp(p0[2], p1[2], t0)],
            [lerp(p0[0], p1[0], t1), lerp(p0[1], p1[1], t1) + sag(t1), lerp(p0[2], p1[2], t1)],
            [lerp(p0[0], p1[0], (t0 + t1) / 2) + wave, lerp(p0[1], p1[1], (t0 + t1) / 2) + sag((t0 + t1) / 2) - 3.6, lerp(p0[2], p1[2], (t0 + t1) / 2)],
          ], flagCols[(i * 6 + f + ring) % 5]);
          if (f % 2 === 0) {
            const lt = (f + 0.36) / 6;
            const lx = lerp(p0[0], p1[0], lt), lz = lerp(p0[2], p1[2], lt);
            const ly = lerp(p0[1], p1[1], lt) + sag(lt) - 2.6;
            sphere(lx, ly, lz, 1.15, 1.4, 1.15,
              night > 0.25 ? [1,0.72,0.30] : flagCols[(i + f) % 5],
              { emissive: night > 0.25, seg: 7, rings: 5 });
            if (night > 0.25) glowDisc(lx, ly, lz, 6.5, [1,0.70,0.28], 0.34);
          }
        }
      }
    }
    for (const b of G.world.buildings) {
      if (b.h < 17 || hash2(b.x, b.z) < 0.45) continue;
      if (dist2d(b.x, b.z, cam.x, cam.z) > 560) continue;
      const baseY = heightAt(b.x, b.z) + b.h + 6;
      for (let i = 0; i < 3; i++) {
        const ph = (elapsed * 0.16 + hash2(b.z, i) + i * 0.33) % 1;
        sphere(b.x + ph * 9, baseY + ph * 17, b.z + Math.sin(ph * 6 + i) * 2,
          2 + ph * 4.5, 1.7 + ph * 3, 2 + ph * 4.5, [0.94,0.94,0.96],
          { seg: 6, rings: 4, alpha: 0.34 * (1 - ph) });
      }
    }
  }
  function drawBirds(G) {
    ctx.strokeStyle = css(mix([0.16,0.20,0.30], sky.horizon, 0.3), 0.9);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (const b of G.birds) {
      const p = project([b.x, b.y, b.z]);
      if (!p || p[2] > 900) continue;
      const s = clamp(1500 / p[2], 3, 17);
      const flap = Math.sin(elapsed * 9 + b.phase) * s * 0.55;
      ctx.moveTo(p[0] - s, p[1] - flap);
      ctx.quadraticCurveTo(p[0] - s * 0.3, p[1] + s * 0.24, p[0], p[1]);
      ctx.quadraticCurveTo(p[0] + s * 0.3, p[1] + s * 0.24, p[0] + s, p[1] - flap);
    }
    ctx.stroke();
  }

  function draw(G, dt) {
    elapsed = G.elapsed;
    sky = skyAt(G.timeOfDay);
    sunDir = sunDirection(G.timeOfDay);
    night = clamp(1 - (sky.ambient - 0.34) / 0.5, 0, 1);
    if (G.weather === 'rain') sky = { ...sky, ambient: sky.ambient * 0.78, fog: mix(sky.fog, [0.55,0.62,0.70], 0.5) };
    const rush = G.player.inVehicle ? Math.abs(G.player.inVehicle.speed) / 72
      : G.player.gliding ? 0.55 : 0;
    focal = lerp(focal, H * (0.98 - clamp(rush, 0, 1) * 0.11), clamp(dt * 3.2, 0, 1));

    const target = G.cameraTarget;
    const cy = Math.cos(G.camera.yaw), sy = Math.sin(G.camera.yaw);
    const cp = Math.cos(G.camera.pitch), sp = Math.sin(G.camera.pitch);
    cam = {
      x: target.x - sy * cp * G.camera.dist,
      y: target.y + sp * G.camera.dist + 4,
      z: target.z - cy * cp * G.camera.dist,
    };
    const groundUnderCam = heightAt(cam.x, cam.z) + 4.5;
    if (cam.y < groundUnderCam) cam.y = groundUnderCam;
    let fx = target.x - cam.x, fy = target.y + 5 - cam.y, fz = target.z - cam.z;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fwd = [fx / fl, fy / fl, fz / fl];
    let rx = -fwd[2], rz = fwd[0];
    const rl = Math.hypot(rx, rz) || 1;
    right = [rx / rl, 0, rz / rl];
    up = [
      right[1] * fwd[2] - right[2] * fwd[1],
      right[2] * fwd[0] - right[0] * fwd[2],
      right[0] * fwd[1] - right[1] * fwd[0],
    ];

    drawSkyAndSea(G);
    polys.length = 0;
    labels.length = 0;

    for (const t of terrain) {
      const dx = t.cx - cam.x, dz = t.cz - cam.z;
      if (dx * dx + dz * dz > 1322500) continue;
      if (dx * fwd[0] + dz * fwd[2] < -70) continue;
      pushPoly(t.pts, t.color, { n: t.n });
    }
    for (const r of roadQuads) {
      const dx = r.cx - cam.x, dz = r.cz - cam.z;
      if (dx * dx + dz * dz > 1102500) continue;
      if (dx * fwd[0] + dz * fwd[2] < -60) continue;
      pushPoly(r.pts, r.color, { n: [0,1,0] });
    }
    {
      const lake = PLACES.find((p) => p.id === 'lake');
      for (let ring = 0; ring < 3; ring++) {
        for (let i = 0; i < 20; i++) {
          const a0 = (i / 20) * Math.PI * 2, a1 = ((i + 1) / 20) * Math.PI * 2;
          const r0 = ring * 42, r1 = (ring + 1) * 42;
          pushPoly([
            [lake.x + Math.cos(a0) * r0, WATER_Y + 0.12, lake.z + Math.sin(a0) * r0],
            [lake.x + Math.cos(a1) * r0, WATER_Y + 0.12, lake.z + Math.sin(a1) * r0],
            [lake.x + Math.cos(a1) * r1, WATER_Y + 0.12, lake.z + Math.sin(a1) * r1],
            [lake.x + Math.cos(a0) * r1, WATER_Y + 0.12, lake.z + Math.sin(a0) * r1],
          ], [0.22,0.66,0.80], { alpha: 0.78, emissive: true });
        }
      }
    }
    {
      const v = PLACES.find((p) => p.id === 'volcano');
      const vy = heightAt(v.x, v.z);
      cylinder(v.x, vy + 1, v.z, 34, 38, 2.5, 14, [1,0.46,0.14], { cap: true, emissive: true });
      glowDisc(v.x, vy + 16, v.z, 95, [1,0.48,0.16], 0.30 + night * 0.3);
      for (let i = 0; i < 7; i++) {
        const t = ((elapsed * 0.05 + i / 7) % 1);
        sphere(v.x + t * 90, vy + 26 + t * 130, v.z - t * 40,
          15 + t * 42, 11 + t * 26, 15 + t * 42,
          scaleC([0.72,0.70,0.74], 0.4 + sky.ambient * 0.6),
          { seg: 8, rings: 4, alpha: 0.42 * (1 - t * 0.6), emissive: true, noFog: true });
      }
    }

    if (!G.coverSpectacle) drawClouds(G);
    drawAirship(G);
    drawAuroraRainbow(G);
    drawBalloons(G);
    drawSailingBoats(G);
    drawNightMarket(G);
    drawEruptionWhale(G);
    drawAtmosphere(G);
    drawSkyRings(G);
    drawSkyIsland(G);
    drawDragon(G);
    drawTownLife(G);
    // Crown Expedition formation: banner troops follow the hero
    if (G.troops > 0) {
      const p = G.player;
      for (let i = 0; i < Math.min(G.troops, 24); i++) {
        const row = Math.floor(i / 4), col = i % 4;
        const back = 10 + row * 7, side = (col - 1.5) * 6;
        const tx = p.x - Math.sin(p.heading) * back + Math.cos(p.heading) * side;
        const tz = p.z - Math.cos(p.heading) * back - Math.sin(p.heading) * side;
        const ty = Math.max(heightAt(tx, tz), WATER_Y);
        sphere(tx, ty + 3.4, tz, 1.5, 2.6, 3.4, [0.16,0.42,0.46], { seg: 7, rings: 5 });
        sphere(tx, ty + 6.6, tz, 1.1, 1.2, 1.6, [0.92,0.76,0.58], { seg: 7, rings: 5 });
        if (i % 4 === 0) {
          cone(tx, ty + 11, tz, 0.3, 7, 1, [1,0.72,0.30], { emissive: true });
          sphere(tx + 1.6, ty + 13.4, tz, 1.8, 1.1, 0.4, [0.14,0.72,0.66], { emissive: true, seg: 6, rings: 4 });
        }
      }
    }

    for (const b of G.world.buildings) {
      if (dist2d(b.x, b.z, cam.x, cam.z) < 1150) drawBuilding(b);
    }
    for (const p of G.world.props) drawProp(p, G);

    if (G.routePoints && G.routePoints.length > 1) {
      let travelled = 0;
      for (let i = 0; i < G.routePoints.length - 1; i++) {
        const a = G.routePoints[i], b = G.routePoints[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        const steps = Math.floor(segLen / 17);
        for (let j = 0; j < steps; j++) {
          const t = j / Math.max(1, steps);
          const x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t);
          travelled += 17;
          if (dist2d(x, z, cam.x, cam.z) > 620) continue;
          const pulse = 0.55 + 0.45 * Math.sin(elapsed * 4 - travelled * 0.05);
          const y = Math.max(heightAt(x, z), WATER_Y) + 2.6 + Math.sin(elapsed * 3 + travelled * 0.04) * 0.7;
          const heading = Math.atan2(b.x - a.x, b.z - a.z);
          const sinH = Math.sin(heading), cosH = Math.cos(heading);
          pushPoly([
            [x - cosH * 3.6 - sinH * 2.6, y, z + sinH * 3.6 - cosH * 2.6],
            [x + sinH * 4.6, y + 0.3, z + cosH * 4.6],
            [x + cosH * 3.6 - sinH * 2.6, y, z - sinH * 3.6 - cosH * 2.6],
            [x - sinH * 0.6, y + 0.15, z - cosH * 0.6],
          ], [1,0.80,0.26], { alpha: 0.5 + pulse * 0.42, emissive: true });
        }
      }
    }
    if (G.objective) {
      const o = G.objective;
      const oy = Math.max(heightAt(o.x, o.z), WATER_Y);
      cone(o.x, oy, o.z, 5.5, 96, 10, [1,0.82,0.30], { alpha: 0.20, emissive: true, noFog: true });
      const bobY = oy + 15 + Math.sin(elapsed * 2.6) * 2.0;
      const spin = elapsed * 1.8;
      for (let i = 0; i < 4; i++) {
        const a0 = spin + (i / 4) * Math.PI * 2, a1 = spin + ((i + 1) / 4) * Math.PI * 2;
        pushPoly([[o.x, bobY + 3.1, o.z],
          [o.x + Math.cos(a0) * 2.1, bobY, o.z + Math.sin(a0) * 2.1],
          [o.x + Math.cos(a1) * 2.1, bobY, o.z + Math.sin(a1) * 2.1]], [1,0.84,0.30], { emissive: true });
        pushPoly([[o.x, bobY - 3.1, o.z],
          [o.x + Math.cos(a1) * 2.1, bobY, o.z + Math.sin(a1) * 2.1],
          [o.x + Math.cos(a0) * 2.1, bobY, o.z + Math.sin(a0) * 2.1]], [0.96,0.66,0.20], { emissive: true });
      }
      glowDisc(o.x, bobY, o.z, 10, [1,0.80,0.28], 0.40);
    }

    for (const c of G.collectibles) {
      if (c.taken || dist2d(c.x, c.z, cam.x, cam.z) > 460) continue;
      const gy = Math.max(heightAt(c.x, c.z), WATER_Y);
      const bobY = gy + 4.6 + Math.sin(elapsed * 2.8 + c.x * 0.05) * 0.9;
      if (c.kind === 'shard') {
        cone(c.x, bobY - 3.4, c.z, 1.9, 6.8, 5, [0.42,0.92,1], { emissive: true, alpha: 0.95, leanX: Math.sin(elapsed * 2 + c.z) * 0.7 });
        glowDisc(c.x, bobY, c.z, 7.5, [0.42,0.90,1], 0.36);
      } else if (c.kind === 'coin') {
        const spin = elapsed * 3.4 + c.x * 0.1;
        const w = Math.abs(Math.cos(spin)) * 1.7 + 0.25;
        cylinder(c.x, bobY - 1.7, c.z, w, w, 3.4, 10, [1,0.80,0.26], { emissive: true, cap: true });
      } else {
        sphere(c.x, bobY, c.z, 2.1, 2.5, 2.1, c.color || [1,0.55,0.30], { emissive: true, seg: 8, rings: 5 });
        glowDisc(c.x, bobY, c.z, 9, c.color || [1,0.55,0.3], 0.4);
      }
    }

    for (const a of G.animals) {
      if (dist2d(a.x, a.z, cam.x, cam.z) < 520) drawAnimal(a);
    }
    for (const n of G.npcs) {
      if (dist2d(n.x, n.z, cam.x, cam.z) > 620) continue;
      const gy = heightAt(n.x, n.z);
      shadowBlob(n.x, n.z, 3.1, gy);
      drawPerson({
        x: n.x, z: n.z, y: gy, heading: n.heading,
        phase: n.phase, speed: n.speed, tunic: n.tunic, pants: n.pants,
        skin: n.skin, hair: n.hair, hat: n.hat, hatColor: n.hatColor,
        dress: n.dress, scale: n.scale, label: n.name, questMark: n.questMark,
        detail: dist2d(n.x, n.z, cam.x, cam.z) < 260,
      });
    }
    for (const cart of G.caravan.carts) {
      if (dist2d(cart.x, cart.z, cam.x, cam.z) > 900) continue;
      drawCart(cart, G);
      glowDisc(cart.x, cart.y + 13, cart.z, 13, [1,0.72,0.30], 0.30 + night * 0.25);
    }
    if (G.caravan.carts.length) {
      const lead = G.caravan.carts[0];
      if (dist2d(lead.x, lead.z, G.player.x, G.player.z) < 190) {
        const p = project([lead.x, lead.y + 24, lead.z]);
        if (p) labels.push({ text: '🎪 festival caravan', x: p[0], y: p[1], depth: p[2], small: true });
      }
    }
    for (const v of G.vehicles) {
      if (dist2d(v.x, v.z, cam.x, cam.z) > 900) continue;
      if (v.kind === 'cart') drawCart(v, G);
      else if (v.kind === 'griffin') drawGriffin(v, G);
      else if (v.kind === 'horse' || v.kind === 'unicorn') drawHorse(v, G);
      else drawBoat(v, G);
      if (!v.driver && dist2d(v.x, v.z, G.player.x, G.player.z) < 26) {
        const p = project([v.x, v.y + 15, v.z]);
        if (p) labels.push({ text: v.kind === 'cart' ? '⛵ sail-cart' : v.kind === 'griffin' ? '🦅 griffin' : v.kind === 'unicorn' ? '🦄 unicorn' : v.kind === 'horse' ? '🐴 horse' : '⛵ skiff', x: p[0], y: p[1], depth: p[2], small: true });
      }
    }
    for (const target of G.targets || []) {
      if (dist2d(target.x, target.z, cam.x, cam.z) > 700) continue;
      const ty = heightAt(target.x, target.z);
      beam([target.x, ty, target.z], [target.x, ty + 7, target.z], 0.8, [0.48,0.34,0.20]);
      const rings = [[5.6, [0.96,0.94,0.90]], [4.2, [0.92,0.36,0.30]], [2.8, [0.96,0.94,0.90]], [1.5, [0.98,0.80,0.28]]];
      rings.forEach(([r, col], i) => {
        sphere(target.x, ty + 7, target.z + i * 0.34, r, r, 0.55,
          G.elapsed - target.hitAt < 0.5 && i === 3 ? [1,0.55,0.20] : col,
          { seg: 14, rings: 8, emissive: G.elapsed - target.hitAt < 0.5 });
      });
      if (dist2d(target.x, target.z, G.player.x, G.player.z) < 150) {
        const p = project([target.x, ty + 16, target.z]);
        if (p) labels.push({ text: '🎯 archery target', x: p[0], y: p[1], depth: p[2], small: true });
      }
    }
    for (const arrow of G.arrows || []) {
      const len = Math.hypot(arrow.vx, arrow.vz) || 1;
      beam([arrow.x, arrow.y, arrow.z],
        [arrow.x - (arrow.vx / len) * 5, arrow.y + 0.7, arrow.z - (arrow.vz / len) * 5],
        0.34, [0.92,0.86,0.70], { emissive: true });
    }
    for (const t of G.treasures || []) {
      if (G.elapsed - t.dugAt <= 240) continue;
      if (dist2d(t.x, t.z, cam.x, cam.z) > 700) continue;
      const ty = heightAt(t.x, t.z);
      for (let i = 0; i < 6; i++) {
        const ph = (elapsed * 0.7 + i / 6) % 1;
        sphere(t.x + Math.sin(i * 4.2 + elapsed) * 3.4, ty + 1 + ph * 11,
          t.z + Math.cos(i * 3.1 + elapsed) * 3.4,
          0.75, 0.75, 0.75, [1,0.86,0.36], { emissive: true, seg: 6, rings: 4, alpha: 0.9 - ph * 0.6 });
      }
      glowDisc(t.x, ty + 3.5, t.z, 10, [1,0.84,0.36], 0.42);
      if (dist2d(t.x, t.z, G.player.x, G.player.z) < 130) {
        const p = project([t.x, ty + 15, t.z]);
        if (p) labels.push({ text: '✨ buried treasure', x: p[0], y: p[1], depth: p[2], small: true });
      }
    }
    if (G.fishing && G.fishing.state !== 'idle' && !G.player.inVehicle) {
      const p = G.player, fish = G.fishing;
      const hand = [p.x + Math.sin(p.heading) * 2.5, p.y + 5.6, p.z + Math.cos(p.heading) * 2.5];
      const tip = [p.x + Math.sin(p.heading) * 11, p.y + 11.5, p.z + Math.cos(p.heading) * 11];
      beam(hand, tip, 0.34, [0.48,0.34,0.20]);
      const bobY = WATER_Y + 0.7 + Math.sin(elapsed * 3.2) * 0.35
        - (fish.state === 'bite' ? 1.5 + Math.sin(elapsed * 18) * 0.5 : 0);
      beam(tip, [fish.x, bobY, fish.z], 0.14, [0.94,0.96,0.98]);
      sphere(fish.x, bobY, fish.z, 0.85, 0.85, 0.85,
        fish.state === 'bite' ? [1,0.30,0.22] : [0.98,0.80,0.30], { emissive: true, seg: 7, rings: 5 });
      glowDisc(fish.x, WATER_Y + 0.8, fish.z, fish.state === 'bite' ? 9 : 5,
        [0.65,0.90,1], fish.state === 'bite' ? 0.55 : 0.28);
      const lp = project([fish.x, WATER_Y + 7, fish.z]);
      if (lp) labels.push({ text: fish.state === 'bite' ? '🎣 BITE!' : '🎣 fishing', x: lp[0], y: lp[1], depth: lp[2], small: true });
    }
    if (G.fox && !G.player.inVehicle) {
      const fox = G.fox;
      const fy = Math.max(heightAt(fox.x, fox.z), WATER_Y);
      const sinH = Math.sin(fox.heading), cosH = Math.cos(fox.heading);
      const F = [sinH, cosH], R = [cosH, -sinH];
      const P = (r, up, f) => [fox.x + R[0] * r + F[0] * f, fy + up, fox.z + R[1] * r + F[1] * f];
      const trot = Math.sin(fox.phase) * clamp(fox.speed / 20, 0, 1) * 0.9;
      shadowBlob(fox.x, fox.z, 2.2, fy);
      sphere(fox.x, fy + 2.5, fox.z, 1.45, 1.35, 2.6, [0.92,0.52,0.24], { seg: 8, rings: 5 });
      sphere(...P(0, 3.6, 2.9), 1.15, 1.1, 1.5, [0.94,0.56,0.26], { seg: 7, rings: 5 });
      cone(...P(0, 3.1, 4.6), 0.62, 1.7, 5, [0.97,0.92,0.86]);
      for (const side of [-1,1]) {
        cone(...P(side * 0.75, 5.0, 2.5), 0.5, 1.7, 4, [0.86,0.44,0.20]);
        beam(P(side * 0.8, 1.9, 1.7), P(side * 0.8, 0.1, 1.7 + trot * side), 0.42, [0.80,0.40,0.18]);
        beam(P(side * 0.8, 1.9, -1.8), P(side * 0.8, 0.1, -1.8 - trot * side), 0.42, [0.80,0.40,0.18]);
      }
      const wag = Math.sin(elapsed * 5.5) * 0.9;
      beam(P(0, 3.0, -2.5), P(wag, 4.6, -5.4), 1.05, [0.94,0.56,0.26]);
      sphere(...P(wag, 4.9, -5.8), 0.95, 0.95, 0.95, [0.98,0.94,0.88], { seg: 6, rings: 4 });
      if (dist2d(fox.x, fox.z, G.player.x, G.player.z) < 90) {
        const p = project([fox.x, fy + 8.5, fox.z]);
        if (p) labels.push({ text: '🦊 Pip', x: p[0], y: p[1], depth: p[2], small: true });
      }
    }
    for (const g of G.golems || []) {
      if (g.hp <= 0 || dist2d(g.x, g.z, cam.x, cam.z) > 900) continue;
      drawGolem(g, G);
      if (dist2d(g.x, g.z, G.player.x, G.player.z) < 150) {
        const p = project([g.x, heightAt(g.x, g.z) + 25, g.z]);
        if (p) labels.push({ text: '🪨 stone golem', x: p[0], y: p[1], depth: p[2], small: true });
      }
    }
    if (!G.player.inVehicle) {
      shadowBlob(G.player.x, G.player.z, 3.3, Math.max(heightAt(G.player.x, G.player.z), WATER_Y));
      const ult = G.ultActive;
      // Meshy GLB hero (decimated) with procedural bob/lean animation
      {
        const hx = G.player.x, hz = G.player.z;
        const bobY = Math.abs(Math.sin(G.player.phase)) * clamp(G.player.speed / 18, 0, 1) * 0.55;
        const hy = G.player.y + bobY;
        const scale = ult ? 5.9 : 4.9;
        glowDisc(hx, hy + 6, hz, ult ? 30 : 20, ult ? [0.35,0.98,0.86] : [1,0.84,0.48], ult ? 0.5 : 0.34);
        const MPOS = ult ? ULT_POS : HERO_POS;
        const MIDX = ult ? ULT_IDX : HERO_IDX;
        const MCOL = ult ? ULT_COL : HERO_COL;
        const sinH = Math.sin(G.player.heading), cosH = Math.cos(G.player.heading);
        const lean = clamp(G.player.speed / 60, 0, 0.22);
        for (let t = 0; t < MIDX.length; t += 3) {
          const pts = [];
          let cr = 0, cg = 0, cb = 0;
          for (let k = 0; k < 3; k++) {
            const vi = MIDX[t + k];
            const lx = MPOS[vi * 3] / 1000, ly = MPOS[vi * 3 + 1] / 1000, lz = MPOS[vi * 3 + 2] / 1000;
            const rx = lx * cosH + lz * sinH;
            const rz = -lx * sinH + lz * cosH;
            pts.push([hx + rx * scale, hy + (ly + 0.95) * scale - lean * (ly + 0.95) * 2, hz + rz * scale]);
            cr += MCOL[vi * 3]; cg += MCOL[vi * 3 + 1]; cb += MCOL[vi * 3 + 2];
          }
          const col = [cr / 765, cg / 765, cb / 765];
          pushPoly(pts, col, {});
        }
      }
      if (ult) {
        const px = G.player.x, py = G.player.y, pz = G.player.z;
        glowDisc(px, py + 8, pz, 26, [0.35,0.98,0.86], 0.42);
        glowDisc(px, py + 8, pz, 15, [1,0.82,0.40], 0.40);
        [[1,0.82,0.40], [0.35,0.98,0.86], [0.62,0.78,1]].forEach((col, i) => {
          const a = elapsed * 2.6 + (i / 3) * Math.PI * 2;
          const ox = px + Math.cos(a) * 7.5, oz = pz + Math.sin(a) * 7.5;
          sphere(ox, py + 13.5 + Math.sin(elapsed * 3.4 + i * 2.1) * 1.2, oz,
            1.7, 1.7, 1.7, col, { emissive: true, seg: 8, rings: 5 });
          glowDisc(ox, py + 13.5, oz, 6, col, 0.55);
        });
        const hx = px + Math.sin(G.player.heading - 0.9) * 5;
        const hz = pz + Math.cos(G.player.heading - 0.9) * 5;
        sphere(hx, py + 7.5, hz, 3.6, 4.2, 3.6, [0.35,0.98,0.86],
          { emissive: true, seg: 9, rings: 6, alpha: 0.72 });
        for (let claw = 0; claw < 3; claw++) {
          cone(hx + (claw - 1) * 2.4, py + 4.6, hz + 2.6, 0.9, 5.5, 4,
            [0.82,0.98,1], { emissive: true, alpha: 0.85 });
        }
      }
    }

    for (const p of PLACES) {
      const d = dist2d(p.x, p.z, G.player.x, G.player.z);
      if (d > 300 || d < 26) continue;
      const py = heightAt(p.x, p.z) + (p.kind === 'castle' ? 122 : p.kind === 'light' ? 92 : 46);
      const q = project([p.x, py, p.z]);
      if (q) labels.push({ text: `${p.icon} ${p.name}`, x: q[0], y: q[1], depth: q[2], place: true });
    }

    polys.sort((a, b) => b.depth - a.depth);
    for (const poly of polys) {
      ctx.fillStyle = poly.fill;
      ctx.beginPath();
      ctx.moveTo(poly.sp[0][0], poly.sp[0][1]);
      for (let i = 1; i < poly.sp.length; i++) ctx.lineTo(poly.sp[i][0], poly.sp[i][1]);
      ctx.closePath();
      ctx.fill();
    }

    drawBirds(G);

    if (G.coverSpectacle) labels.length = 0;
    labels.sort((a, b) => b.depth - a.depth);
    let glowsDrawn = 0;
    for (const l of labels) {
      if (l.glow) {
        if (++glowsDrawn > 52) continue;
        const g = ctx.createRadialGradient(l.x, l.y, 1, l.x, l.y, Math.max(2, l.r));
        g.addColorStop(0, css(l.color, l.alpha));
        g.addColorStop(1, css(l.color, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(l.x, l.y, Math.max(2, l.r), 0, Math.PI * 2); ctx.fill();
      } else if (l.quest) {
        ctx.font = '900 30px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(60,36,4,0.85)';
        ctx.strokeText('!', l.x, l.y);
        ctx.fillStyle = '#ffd34d';
        ctx.fillText('!', l.x, l.y);
      } else {
        const size = l.place ? 17 : 13.5;
        ctx.font = `700 ${size}px "Trebuchet MS", sans-serif`;
        const w = ctx.measureText(l.text).width + 18;
        ctx.globalAlpha = clamp(1.25 - l.depth / 340, 0.25, 0.94);
        ctx.fillStyle = 'rgba(10,26,34,0.72)';
        ctx.beginPath(); ctx.roundRect(l.x - w / 2, l.y - size - 6, w, size + 11, 9); ctx.fill();
        ctx.fillStyle = l.place ? '#ffe9b0' : '#eaf6ff';
        ctx.textAlign = 'center';
        ctx.fillText(l.text, l.x, l.y + 1);
        ctx.globalAlpha = 1;
      }
    }

    for (const pt of G.particles) {
      const p = project([pt.x, pt.y, pt.z]);
      if (!p) continue;
      const r = clamp((pt.size / p[2]) * focal, 0.8, 15);
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1) * (pt.alpha ?? 0.9);
      ctx.fillStyle = css(pt.color);
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    drawWeather(G);

    const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(4,10,20,${0.16 + night * 0.14})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    const tint = ctx.createLinearGradient(0, H * 0.45, 0, H);
    tint.addColorStop(0, css(sky.horizon, 0));
    tint.addColorStop(1, css(sky.horizon, 0.10 + night * 0.05));
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, W, H);
    const grade = ctx.createLinearGradient(0, 0, 0, H);
    grade.addColorStop(0, css(mix(sky.zenith, [0.30,0.42,0.86], 0.4), 0.10));
    grade.addColorStop(0.55, 'rgba(0,0,0,0)');
    grade.addColorStop(1, css(mix(sky.sunTint, [1,0.62,0.28], 0.45), 0.09 + night * 0.03));
    ctx.fillStyle = grade;
    ctx.fillRect(0, 0, W, H);
  }

  function drawWeather(G) {
    const biome = biomeAt(G.player.x, G.player.z, heightAt(G.player.x, G.player.z));
    const snowing = biome === 'snow';
    const raining = G.weather === 'rain' && !snowing;
    const sandy = biome === 'desert' && G.weather !== 'clear';
    if (!raining && !snowing && !sandy) return;
    const rand = mulberry32(1234);
    if (raining) {
      ctx.strokeStyle = 'rgba(180,215,245,0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 240; i++) {
        const x = ((rand() * (W + 200) + elapsed * 260) % (W + 200)) - 100;
        const y = (rand() * H + elapsed * 980) % H;
        ctx.moveTo(x, y); ctx.lineTo(x - 7, y + 24);
      }
      ctx.stroke();
    } else if (snowing) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 190; i++) {
        const x = ((rand() * W + Math.sin(elapsed + i) * 26 + elapsed * 34) % W + W) % W;
        const y = (rand() * H + elapsed * (46 + (i % 5) * 13)) % H;
        ctx.beginPath(); ctx.arc(x, y, 1.4 + (i % 4) * 0.7, 0, Math.PI * 2); ctx.fill();
      }
    } else if (sandy) {
      ctx.strokeStyle = 'rgba(240,205,140,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 130; i++) {
        const x = ((rand() * (W + 300) + elapsed * 640) % (W + 300)) - 150;
        const y = (rand() * H + Math.sin(elapsed * 2 + i) * 18) % H;
        ctx.moveTo(x, y); ctx.lineTo(x + 44, y - 5);
      }
      ctx.stroke();
    }
  }

  return {
    draw, resize, ctx,
    setScale(s) { if (Math.abs(s - renderScale) > 0.01) { renderScale = s; resize(); } },
  };
}
