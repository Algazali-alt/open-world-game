// ui.js — Aurelia's interface, drawn on the same canvas as the world:

import { PLACES, ROADS, WORLD_R, heightAt, groundColor, clamp, lerp, dist2d } from './world.js';
import { QUESTS, currentQuest } from './gameplay.js';

const GOLD = '#ffd34d';
const CREAM = '#fff6e0';
const PANEL = 'rgba(7,27,37,0.80)';
const PANEL_EDGE = 'rgba(255,211,77,0.55)';

function panel(ctx, x, y, w, h, r = 14, fill = PANEL) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.6;
  ctx.stroke();
}
function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
  const words = String(text).split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return lines;
      line = word;
    } else line = test;
  }
  if (line && lines < maxLines) { ctx.fillText(line, x, y + lines * lineHeight); lines++; }
  return lines;
}

let mapCanvas = null;
function buildMapCanvas() {
  if (mapCanvas) return mapCanvas;
  const S = 720;
  mapCanvas = document.createElement('canvas');
  mapCanvas.width = S; mapCanvas.height = S;
  const c = mapCanvas.getContext('2d');
  const sea = c.createLinearGradient(0, 0, 0, S);
  sea.addColorStop(0, '#1d6f96'); sea.addColorStop(1, '#155a82');
  c.fillStyle = sea; c.fillRect(0, 0, S, S);
  const cell = 6;
  for (let py = 0; py < S; py += cell) {
    for (let px = 0; px < S; px += cell) {
      const wx = (px / S - 0.5) * 2 * (WORLD_R + 60);
      const wz = (py / S - 0.5) * 2 * (WORLD_R + 60);
      const h = heightAt(wx, wz);
      if (h < 1.2) continue;
      const col = groundColor(wx, wz, h, px * 31 + py * 7);
      c.fillStyle = `rgb(${col[0] * 255 | 0},${col[1] * 255 | 0},${col[2] * 255 | 0})`;
      c.fillRect(px, py, cell + 0.5, cell + 0.5);
    }
  }
  c.strokeStyle = 'rgba(255,240,205,0.9)';
  c.lineWidth = 3.4; c.lineJoin = 'round'; c.lineCap = 'round';
  for (const road of ROADS) {
    c.beginPath();
    road.forEach(([x, z], i) => {
      const [px, py] = worldToMapPx(x, z, S);
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    });
    c.stroke();
  }
  c.strokeStyle = 'rgba(120,84,40,0.55)';
  c.lineWidth = 1.2;
  for (const road of ROADS) {
    c.beginPath();
    road.forEach(([x, z], i) => {
      const [px, py] = worldToMapPx(x, z, S);
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    });
    c.stroke();
  }
  return mapCanvas;
}
function worldToMapPx(x, z, S) {
  const ext = WORLD_R + 60;
  return [((x / (2 * ext)) + 0.5) * S, ((z / (2 * ext)) + 0.5) * S];
}

export function createUI() {
  return { screen: 'title', showMap: false, showLog: false, showHelp: false, paused: false, hasSave: false, startedAt: 0 };
}

export function titleButtons(W, H, hasSave) {
  const bw = 300, bh = 54, cx = W / 2 - bw / 2;
  const y0 = H * 0.60;
  return [
    { id: 'play', label: hasSave ? '▶  Continue the Atlas' : '▶  Begin the Atlas', x: cx, y: y0, w: bw, h: bh },
    ...(hasSave ? [{ id: 'new', label: '✦  New journey', x: cx, y: y0 + 66, w: bw, h: bh }] : []),
    { id: 'help', label: '?  How to play', x: cx, y: y0 + (hasSave ? 132 : 66), w: bw, h: bh },
  ];
}
export function mapRect(W, H) {
  const size = Math.min(H * 0.86, W * 0.62, 780);
  return { x: W / 2 - size / 2, y: H / 2 - size / 2 + 8, size };
}
export function mapClickToWorld(W, H, mx, my) {
  const r = mapRect(W, H);
  if (mx < r.x || mx > r.x + r.size || my < r.y || my > r.y + r.size) return null;
  const ext = WORLD_R + 60;
  return {
    x: ((mx - r.x) / r.size - 0.5) * 2 * ext,
    z: ((my - r.y) / r.size - 0.5) * 2 * ext,
  };
}

function drawHeart(ctx, x, y, s, filled) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.15, y + s * 0.1, x - s * 0.62, y - s * 0.95, x, y - s * 0.32);
  ctx.bezierCurveTo(x + s * 0.62, y - s * 0.95, x + s * 1.15, y + s * 0.1, x, y + s * 0.9);
  ctx.closePath();
  ctx.fillStyle = filled ? '#ff5a6e' : 'rgba(255,255,255,0.20)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,10,24,0.65)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawQuestCard(ctx, G, W) {
  const q = currentQuest(G);
  const x = 18, y = 18, w = 352;
  ctx.font = '700 15px "Trebuchet MS", sans-serif';
  const objLines = Math.min(3, Math.ceil(ctx.measureText(q.objective).width / (w - 34)) + 1);
  const h = 66 + objLines * 21;
  panel(ctx, x, y, w, h, 16);
  ctx.fillStyle = GOLD;
  ctx.font = '800 12.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(q.done ? '✦ ATLAS COMPLETE' : `✦ ATLAS TASK ${G.questIndex + 1} / ${QUESTS.length}`, x + 17, y + 25);
  ctx.fillStyle = CREAM;
  ctx.font = '800 21px Georgia, serif';
  ctx.fillText(q.title, x + 17, y + 50);
  ctx.font = '600 15.5px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#d9eef7';
  wrapText(ctx, q.objective, x + 17, y + 74, w - 34, 21, 3);
  if (G.objective && !q.done) {
    const d = Math.round(dist2d(G.player.x, G.player.z, G.objective.x, G.objective.z));
    ctx.font = '800 14px "Trebuchet MS", sans-serif';
    ctx.fillStyle = GOLD;
    ctx.textAlign = 'right';
    ctx.fillText(`◆ ${d} m`, x + w - 16, y + 25);
    ctx.textAlign = 'left';
  }
}

function drawCompass(ctx, G, W) {
  const w = 340, x = W / 2 - w / 2, y = 16, h = 34;
  panel(ctx, x, y, w, h, 17, 'rgba(7,27,37,0.62)');
  const headingDeg = ((Math.PI - G.camera.yaw) * 180 / Math.PI % 360 + 360) % 360;
  const points = [[0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 6, y + 3, w - 12, h - 6, 14); ctx.clip();
  ctx.textAlign = 'center';
  for (let deg = -90; deg <= 450; deg += 15) {
    let rel = deg - headingDeg;
    while (rel > 180) rel -= 360;
    while (rel < -180) rel += 360;
    if (Math.abs(rel) > 82) continue;
    const px = W / 2 + rel * 2.05;
    const label = points.find(([d]) => d === ((deg % 360) + 360) % 360);
    if (label) {
      ctx.font = label[1].length === 1 ? '900 17px "Trebuchet MS", sans-serif' : '700 12px "Trebuchet MS", sans-serif';
      ctx.fillStyle = label[1] === 'N' ? '#ff7a6e' : CREAM;
      ctx.fillText(label[1], px, y + 23);
    } else {
      ctx.fillStyle = 'rgba(255,246,224,0.5)';
      ctx.fillRect(px - 1, y + 12, 2, 9);
    }
  }
  if (G.objective) {
    const dx = G.objective.x - G.player.x, dz = G.objective.z - G.player.z;
    const bearing = ((Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360;
    let rel = bearing - headingDeg;
    while (rel > 180) rel -= 360;
    while (rel < -180) rel += 360;
    const px = W / 2 + clamp(rel, -80, 80) * 2.05;
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(px, y + 4); ctx.lineTo(px + 6, y + 12); ctx.lineTo(px, y + 20); ctx.lineTo(px - 6, y + 12);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 6, y + h + 1); ctx.lineTo(W / 2 + 6, y + h + 1); ctx.lineTo(W / 2, y + h + 10);
  ctx.closePath(); ctx.fill();
}

function drawMinimap(ctx, G, W) {
  const r = 92, cx = W - r - 20, cy = r + 20;
  const map = buildMapCanvas();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const view = 620;                       // world units across the minimap
  const scale = (r * 2) / view;
  const [px, py] = worldToMapPx(G.player.x, G.player.z, 720);
  const srcSize = view / (2 * (WORLD_R + 60)) * 720;
  ctx.drawImage(map, px - srcSize / 2, py - srcSize / 2, srcSize, srcSize, cx - r, cy - r, r * 2, r * 2);
  const toMini = (x, z) => [cx + (x - G.player.x) * scale, cy + (z - G.player.z) * scale];
  if (G.routePoints.length > 1) {
    ctx.strokeStyle = 'rgba(255,211,77,0.95)';
    ctx.lineWidth = 3.4; ctx.setLineDash([7,6]);
    ctx.lineDashOffset = -G.elapsed * 26;
    ctx.beginPath();
    G.routePoints.forEach((pt, i) => {
      const [mx, my] = toMini(pt.x, pt.z);
      if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const place of PLACES) {
    const [mx, my] = toMini(place.x, place.z);
    if (Math.hypot(mx - cx, my - cy) > r - 6) continue;
    ctx.fillStyle = G.discovered.has(place.id) ? '#fff6e0' : 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.arc(mx, my, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,40,50,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  for (const v of G.vehicles) {
    const [mx, my] = toMini(v.x, v.z);
    if (Math.hypot(mx - cx, my - cy) > r - 8) continue;
    ctx.fillStyle = v.kind === 'horse' ? '#ffb36b' : '#7ee2ff';
    ctx.beginPath(); ctx.arc(mx, my, 3.6, 0, Math.PI * 2); ctx.fill();
  }
  for (const g of G.golems || []) {
    if (g.hp <= 0) continue;
    const [mx, my] = toMini(g.x, g.z);
    if (Math.hypot(mx - cx, my - cy) > r - 8) continue;
    ctx.fillStyle = '#ff6b5e';
    ctx.beginPath(); ctx.arc(mx, my, 4.2, 0, Math.PI * 2); ctx.fill();
  }
  if (G.caravan && G.caravan.carts.length) {
    const lead = G.caravan.carts[0];
    const [mx, my] = toMini(lead.x, lead.z);
    if (Math.hypot(mx - cx, my - cy) < r - 10) {
      ctx.font = '15px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🎪', mx, my + 5);
    }
  }
  if (G.waypoint) {
    const [mx, my] = toMini(G.waypoint.x, G.waypoint.z);
    ctx.fillStyle = '#ff7ad9';
    ctx.beginPath();
    ctx.moveTo(mx, my - 9); ctx.lineTo(mx + 7, my); ctx.lineTo(mx, my + 9); ctx.lineTo(mx - 7, my);
    ctx.closePath(); ctx.fill();
  }
  if (G.objective) {
    const [mx, my] = toMini(G.objective.x, G.objective.z);
    const clamped = Math.hypot(mx - cx, my - cy) > r - 14;
    const ang = Math.atan2(my - cy, mx - cx);
    const ox = clamped ? cx + Math.cos(ang) * (r - 15) : mx;
    const oy = clamped ? cy + Math.sin(ang) * (r - 15) : my;
    const pulse = 1 + Math.sin(G.elapsed * 4.4) * 0.22;
    ctx.fillStyle = GOLD;
    ctx.strokeStyle = 'rgba(90,58,4,0.9)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ox, oy - 10 * pulse); ctx.lineTo(ox + 7 * pulse, oy);
    ctx.lineTo(ox, oy + 10 * pulse); ctx.lineTo(ox - 7 * pulse, oy);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  const heading = G.player.heading;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.atan2(Math.sin(heading), -Math.cos(heading)));
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(10,40,55,0.9)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -13); ctx.lineTo(8.5, 9); ctx.lineTo(0, 4.5); ctx.lineTo(-8.5, 9);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(7,27,37,0.55)'; ctx.lineWidth = 5; ctx.stroke();
  ctx.font = '900 16px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff7a6e';
  ctx.fillText('N', cx, cy - r - 12);
  ctx.font = '700 13px "Trebuchet MS", sans-serif';
  ctx.fillStyle = CREAM;
  const place = nearestPlaceName(G);
  if (place) {
    const w = ctx.measureText(place).width + 22;
    panel(ctx, cx - w / 2, cy + r + 10, w, 26, 13, 'rgba(7,27,37,0.72)');
    ctx.fillStyle = CREAM;
    ctx.fillText(place, cx, cy + r + 28);
  }
}
function nearestPlaceName(G) {
  let best = null, bd = 1e9;
  for (const p of PLACES) {
    const d = dist2d(G.player.x, G.player.z, p.x, p.z);
    if (d < bd) { bd = d; best = p; }
  }
  return bd < 240 ? `${best.icon} ${best.name}` : 'The wilds of Aurelia';
}

function drawStatus(ctx, G, W, H) {
  const x = 22, y = H - 66;
  panel(ctx, x - 8, y - 30, 218, 74, 16, 'rgba(7,27,37,0.66)');
  for (let i = 0; i < 5; i++) drawHeart(ctx, x + 18 + i * 34, y - 4, 13, G.hearts > i + 0.4);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(x + 4, y + 18, 186, 11, 6); ctx.fill();
  const stamGrad = ctx.createLinearGradient(x, 0, x + 186, 0);
  stamGrad.addColorStop(0, '#57d977'); stamGrad.addColorStop(1, '#b8f26d');
  ctx.fillStyle = stamGrad;
  ctx.beginPath(); ctx.roundRect(x + 4, y + 18, 186 * G.stamina, 11, 6); ctx.fill();
  ctx.font = '700 11px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(255,246,224,0.85)';
  ctx.textAlign = 'left';
  ctx.fillText(G.player.inVehicle ? `SPEED ${Math.round(Math.abs(G.player.inVehicle.speed) * 1.6)}` : 'STAMINA', x + 6, y + 14);
  const ultFrac = G.ultActive ? Math.max(0, (G.ultUntil - G.elapsed) / 18) : (G.ultMeter || 0);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(x + 4, y + 33, 186, 8, 5); ctx.fill();
  const ultGrad = ctx.createLinearGradient(x, 0, x + 186, 0);
  ultGrad.addColorStop(0, '#2ee6c8'); ultGrad.addColorStop(1, '#ffd34d');
  ctx.fillStyle = ultGrad;
  ctx.beginPath(); ctx.roundRect(x + 4, y + 33, 186 * Math.min(1, ultFrac), 8, 5); ctx.fill();
  ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
  ctx.fillStyle = G.ultActive ? '#ffe9a8' : (G.ultMeter || 0) >= 1 ? '#7dffd8' : 'rgba(234,246,255,0.75)';
  ctx.fillText(G.ultActive ? '👑 ATLAS SOVEREIGN' : (G.ultMeter || 0) >= 1 ? '👑 ULTIMATE READY — Q' : '👑 ULTIMATE', x + 6, y + 31);

  const pills = [
    [`🪙 ${G.coins}`, '#ffd34d'],
    [`◆ ${G.shards} shards`, '#7ee2ff'],
    [`🗺 ${G.discovered.size}/12`, '#b8f26d'],
  ];
  ctx.font = '800 16px "Trebuchet MS", sans-serif';
  let px = W - 20;
  for (let i = pills.length - 1; i >= 0; i--) {
    const [text, color] = pills[i];
    const w = ctx.measureText(text).width + 30;
    px -= w;
    panel(ctx, px, H - 58, w, 40, 20, 'rgba(7,27,37,0.72)');
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(text, px + w / 2, H - 32);
    px -= 10;
  }
  const hour = Math.floor(G.timeOfDay), min = Math.floor((G.timeOfDay - hour) * 60);
  const clock = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  const wIcon = G.weather === 'rain' ? '🌧' : G.weather === 'cloudy' ? '⛅' : (hour >= 19 || hour < 6 ? '🌙' : '☀️');
  ctx.font = '800 15px "Trebuchet MS", sans-serif';
  const cw = ctx.measureText(`${wIcon} ${clock}`).width + 28;
  panel(ctx, W - 20 - cw, H - 108, cw, 36, 18, 'rgba(7,27,37,0.66)');
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'center';
  ctx.fillText(`${wIcon} ${clock}`, W - 20 - cw / 2, H - 85);
}

function drawBigMap(ctx, G, W, H) {
  ctx.fillStyle = 'rgba(4,16,24,0.66)';
  ctx.fillRect(0, 0, W, H);
  const r = mapRect(W, H);
  const map = buildMapCanvas();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(r.x, r.y, r.size, r.size, 22); ctx.clip();
  ctx.drawImage(map, r.x, r.y, r.size, r.size);
  ctx.fillStyle = 'rgba(232,197,132,0.20)';
  ctx.fillRect(r.x, r.y, r.size, r.size);
  const vignette = ctx.createRadialGradient(
    r.x + r.size / 2, r.y + r.size / 2, r.size * 0.34,
    r.x + r.size / 2, r.y + r.size / 2, r.size * 0.72);
  vignette.addColorStop(0, 'rgba(120,80,30,0)');
  vignette.addColorStop(1, 'rgba(96,60,22,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(r.x, r.y, r.size, r.size);
  ctx.save();
  ctx.translate(r.x + r.size - 64, r.y + 64);
  ctx.strokeStyle = 'rgba(96,60,22,0.85)';
  ctx.fillStyle = 'rgba(255,240,205,0.92)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const len = i % 2 ? 17 : 29;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.16) * 7, Math.sin(a - 0.16) * 7);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.lineTo(Math.cos(a + 0.16) * 7, Math.sin(a + 0.16) * 7);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? 'rgba(160,110,52,0.9)' : 'rgba(96,60,22,0.95)';
    ctx.fill();
  }
  ctx.fillStyle = '#5c3a14';
  ctx.font = '900 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -40);
  ctx.restore();
  const toPx = (x, z) => {
    const [mx, my] = worldToMapPx(x, z, 720);
    return [r.x + (mx / 720) * r.size, r.y + (my / 720) * r.size];
  };
  if (G.routePoints.length > 1) {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const traceRoute = () => {
      ctx.beginPath();
      G.routePoints.forEach((pt, i) => {
        const [mx, my] = toPx(pt.x, pt.z);
        if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
      });
    };
    traceRoute();
    ctx.strokeStyle = 'rgba(122,72,10,0.85)';
    ctx.lineWidth = 9;
    ctx.stroke();
    traceRoute();
    ctx.strokeStyle = 'rgba(255,190,40,0.98)';
    ctx.lineWidth = 5.4; ctx.setLineDash([12,8]);
    ctx.lineDashOffset = -G.elapsed * 34;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.textAlign = 'center';
  for (const place of PLACES) {
    const [mx, my] = toPx(place.x, place.z);
    const known = G.discovered.has(place.id);
    ctx.fillStyle = known ? '#fff6e0' : 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.arc(mx, my, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,40,50,0.85)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '800 15.5px "Trebuchet MS", sans-serif';
    const label = known ? `${place.icon} ${place.name}` : '? ? ?';
    const w = ctx.measureText(label).width + 16;
    ctx.fillStyle = 'rgba(7,27,37,0.78)';
    ctx.beginPath(); ctx.roundRect(mx - w / 2, my - 34, w, 24, 8); ctx.fill();
    ctx.fillStyle = known ? CREAM : 'rgba(255,246,224,0.6)';
    ctx.fillText(label, mx, my - 17);
  }
  if (G.waypoint) {
    const [mx, my] = toPx(G.waypoint.x, G.waypoint.z);
    ctx.fillStyle = '#ff7ad9';
    ctx.beginPath();
    ctx.moveTo(mx, my - 13); ctx.lineTo(mx + 9, my); ctx.lineTo(mx, my + 13); ctx.lineTo(mx - 9, my);
    ctx.closePath(); ctx.fill();
  }
  if (G.objective) {
    const [mx, my] = toPx(G.objective.x, G.objective.z);
    const pulse = 1 + Math.sin(G.elapsed * 4.4) * 0.2;
    ctx.fillStyle = GOLD;
    ctx.strokeStyle = 'rgba(90,58,4,0.95)'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(mx, my - 15 * pulse); ctx.lineTo(mx + 10 * pulse, my);
    ctx.lineTo(mx, my + 15 * pulse); ctx.lineTo(mx - 10 * pulse, my);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  const [ppx, ppy] = toPx(G.player.x, G.player.z);
  ctx.save();
  ctx.translate(ppx, ppy);
  ctx.rotate(Math.atan2(Math.sin(G.player.heading), -Math.cos(G.player.heading)));
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(10,40,55,0.95)'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, -15); ctx.lineTo(10, 11); ctx.lineTo(0, 5.5); ctx.lineTo(-10, 11);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.beginPath(); ctx.roundRect(r.x, r.y, r.size, r.size, 22);
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 3; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = '800 30px Georgia, serif';
  ctx.fillStyle = CREAM;
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8;
  ctx.fillText('✦ The Atlas of Aurelia ✦', W / 2, r.y - 18);
  ctx.shadowBlur = 0;
  ctx.font = '700 15px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#d9eef7';
  ctx.fillText('Click the map to set a waypoint · M or Esc to close · ◆ gold route follows the roads', W / 2, r.y + r.size + 30);
}

function drawLog(ctx, G, W, H) {
  ctx.fillStyle = 'rgba(4,16,24,0.66)';
  ctx.fillRect(0, 0, W, H);
  const w = 560, h = Math.min(H * 0.88, 640);
  const x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 20);
  ctx.textAlign = 'center';
  ctx.font = '800 28px Georgia, serif';
  ctx.fillStyle = CREAM;
  ctx.fillText('The Atlas Tasks', W / 2, y + 46);
  ctx.textAlign = 'left';
  QUESTS.forEach((q, i) => {
    const ry = y + 82 + i * 38;
    const done = i < G.questIndex, current = i === G.questIndex;
    ctx.font = current ? '800 18px "Trebuchet MS", sans-serif' : '600 17px "Trebuchet MS", sans-serif';
    ctx.fillStyle = done ? '#8fe3a8' : current ? GOLD : 'rgba(217,238,247,0.55)';
    ctx.fillText(done ? '✓' : current ? '◆' : '·', x + 42, ry);
    ctx.fillText(`${i + 1}. ${q.title}`, x + 74, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,211,77,0.75)';
    ctx.font = '700 14px "Trebuchet MS", sans-serif';
    ctx.fillText(`🪙 ${q.reward}`, x + w - 42, ry);
    ctx.textAlign = 'left';
  });
  const sy = y + 82 + QUESTS.length * 38 + 16;
  ctx.font = '600 15px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#d9eef7';
  ctx.fillText(
    `Coins ${G.coins} · Shards ${G.shards} · Landmarks ${G.discovered.size}/12 · Distance ${Math.round(G.stats.distance)} m`,
    x + 42, sy);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(217,238,247,0.7)';
  ctx.font = '700 14px "Trebuchet MS", sans-serif';
  ctx.fillText('Tab or Esc to close', W / 2, y + h - 20);
}

function drawHelp(ctx, W, H) {
  ctx.fillStyle = 'rgba(4,16,24,0.70)';
  ctx.fillRect(0, 0, W, H);
  const w = 640, h = 560;
  const x = W / 2 - w / 2, y = H / 2 - h / 2;
  panel(ctx, x, y, w, h, 20);
  ctx.textAlign = 'center';
  ctx.font = '800 30px Georgia, serif';
  ctx.fillStyle = CREAM;
  ctx.fillText('How to roam Aurelia', W / 2, y + 52);
  const rows = [
    ['W A S D', 'Walk / drive (camera-relative)'],
    ['Mouse drag', 'Orbit the camera · wheel zooms'],
    ['Shift', 'Sprint (stamina)'],
    ['Space', 'Jump · hold falling to glide · W+Space climbs towers'],
    ['J', 'Swing — shatter stone golems'],
    ['F', 'Talk · light · ring · place · fish at water'],
    ['E', 'Drive cart/skiff · ride horse / hop off'],
    ['M', 'Atlas map (click = waypoint)'],
    ['Tab', 'Task log'],
    ['T', 'Wait — pass time to dawn / dusk'],
    ['P / Esc', 'Pause'],
    ['R', 'Return to Port Aurelia'],
  ];
  ctx.textAlign = 'left';
  rows.forEach(([key, what], i) => {
    const ry = y + 102 + i * 38;
    panel(ctx, x + 56, ry - 24, 150, 32, 9, 'rgba(255,211,77,0.14)');
    ctx.font = '800 16px "Trebuchet MS", sans-serif';
    ctx.fillStyle = GOLD;
    ctx.textAlign = 'center';
    ctx.fillText(key, x + 131, ry - 2);
    ctx.textAlign = 'left';
    ctx.font = '600 17px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#eaf6ff';
    ctx.fillText(what, x + 232, ry - 2);
  });
  ctx.textAlign = 'center';
  ctx.font = '600 15px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(217,238,247,0.8)';
  ctx.fillText('Follow the gold route, or ignore it — wandering pays.', W / 2, y + h - 44);
  ctx.font = '600 13px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(217,238,247,0.55)';
  ctx.fillText('Muse · red-team: Orion, Gemini, Groq, OpenRouter', W / 2, y + h - 22);
}

function drawTitle(ctx, G, ui, W, H, mouse) {
  // 3D in-engine title scene (Orion pivot)
  drawDiorama(ctx, W, H);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(1,10,14,0.18)');
  grad.addColorStop(0.45, 'rgba(2,26,30,0.10)');
  grad.addColorStop(0.78, 'rgba(3,34,36,0.14)');
  grad.addColorStop(1, 'rgba(1,8,12,0.30)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  const aura = ctx.createRadialGradient(W / 2, H * 0.42, 30, W / 2, H * 0.42, W * 0.52);
  aura.addColorStop(0, 'rgba(45,230,200,0.20)');
  aura.addColorStop(0.55, 'rgba(20,160,150,0.08)');
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(80,240,210,0.55)';
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = W / 2 + side * (120 + t * W * 0.34);
      const y = H * 0.30 + Math.sin(t * 9 + side) * 26 + t * H * 0.34;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 16;
  ctx.font = '800 22px "Trebuchet MS", sans-serif';
  ctx.fillStyle = GOLD;
  ctx.fillText('✦  A N   O P E N - W O R L D   A T L A S  ✦', W / 2, H * 0.74);
  ctx.font = '900 54px Georgia, serif';
  ctx.shadowColor = 'rgba(45,230,200,0.85)';
  ctx.shadowBlur = 34;
  ctx.fillStyle = '#eafff8';
  ctx.fillText('AURELIA DRIFT', W / 2, H * 0.74 + 52);
  ctx.font = 'italic 600 24px Georgia, serif';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText('The map tore. The island scattered. Walk it whole again.', W / 2, H * 0.74 + 82);
  ctx.shadowBlur = 0;
  ctx.font = '600 17px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(234,246,255,0.92)';
  ctx.fillText('12 landmarks · 12 tasks · griffin flight · VEYRATH, Chimera of Three Crowns', W / 2, H * 0.74 + 108);
  for (const b of titleButtons(W, H, ui.hasSave)) {
    const hover = mouse && mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h;
    panel(ctx, b.x, b.y, b.w, b.h, 27, hover ? 'rgba(255,211,77,0.92)' : 'rgba(7,27,37,0.82)');
    ctx.font = '800 20px "Trebuchet MS", sans-serif';
    ctx.fillStyle = hover ? '#17303d' : CREAM;
    ctx.fillText(b.label, W / 2, b.y + 35);
  }
  ctx.font = '600 14.5px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(234,246,255,0.75)';
  ctx.fillText('WASD move · mouse orbits · F talk · E drive · M map — headphones recommended ♪', W / 2, H - 30);
}

function drawDiorama(ctx, W, H) {
    const g = ctx.createLinearGradient(0,0,0,H);
    g.addColorStop(0,'#04141c'); g.addColorStop(0.55,'#0a2e33'); g.addColorStop(1,'#123a2e');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
    ctx.fillStyle='rgba(255,255,255,0.85)';
    for (let i=0;i<140;i++){ const sx=((i*137)%100)/100*W, sy=((i*89)%55)/100*H; ctx.fillRect(sx,sy,2,2); }
    ctx.strokeStyle='rgba(45,230,200,0.20)'; ctx.lineWidth=H*0.05;
    ctx.beginPath(); ctx.moveTo(0,H*0.18); ctx.quadraticCurveTo(W*0.5,H*0.02,W,H*0.22); ctx.stroke();
    ctx.fillStyle='rgba(220,245,235,0.9)';
    ctx.beginPath(); ctx.arc(W*0.5,H*0.34,H*0.30,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='rgba(10,30,36,0.55)';
    ctx.beginPath(); ctx.arc(W*0.5,H*0.34,H*0.30,0,Math.PI*2); ctx.fill();
    // castle silhouette
    ctx.fillStyle='#06181f';
    ctx.fillRect(W*0.38,H*0.62,W*0.24,H*0.20);
    for (const [tx,th] of [[0.40,0.30],[0.47,0.42],[0.55,0.26]]) {
      ctx.fillRect(W*tx,H*(0.82-th),W*0.035,H*th);
      ctx.beginPath(); ctx.moveTo(W*tx-4,H*(0.82-th)); ctx.lineTo(W*(tx+0.0175),H*(0.82-th)-H*0.06); ctx.lineTo(W*(tx+0.035)+4,H*(0.82-th)); ctx.fill();
    }
    ctx.fillStyle='rgba(255,211,77,0.95)';
    for (let i=0;i<14;i++) ctx.fillRect(W*(0.40+ (i%7)*0.03), H*(0.66+Math.floor(i/7)*0.06), 3,5);
    // Veyrath three heads silhouettes
    const heads=[[0.30,0.30,'#2de6c8'],[0.50,0.16,'#ffd34d'],[0.70,0.30,'#9fd8ff']];
    ctx.strokeStyle='#031014'; ctx.lineCap='round';
    for (const [hx,hy] of heads) {
      ctx.lineWidth=H*0.055;
      ctx.beginPath(); ctx.moveTo(W*0.5,H*0.78); ctx.quadraticCurveTo(W*(hx+(hx-0.5)*0.4),H*0.55,W*hx,H*hy); ctx.stroke();
    }
    // wings
    ctx.fillStyle='rgba(3,16,20,0.92)';
    for (const sgn of [-1,1]) {
      ctx.beginPath(); ctx.moveTo(W*0.5,H*0.55);
      ctx.quadraticCurveTo(W*(0.5+sgn*0.34),H*0.30,W*(0.5+sgn*0.48),H*0.52);
      ctx.quadraticCurveTo(W*(0.5+sgn*0.28),H*0.58,W*0.5,H*0.68); ctx.fill();
    }
    for (const [hx,hy,col] of heads) {
      ctx.fillStyle='#031014';
      ctx.beginPath(); ctx.ellipse(W*hx,H*hy,W*0.045,H*0.055,0,0,Math.PI*2); ctx.fill();
      ctx.fillStyle=col;
      for (let k=-1;k<=1;k++){ ctx.beginPath(); ctx.moveTo(W*hx+k*W*0.02-5,H*(hy-0.04)); ctx.lineTo(W*hx+k*W*0.02,H*(hy-0.11)); ctx.lineTo(W*hx+k*W*0.02+5,H*(hy-0.04)); ctx.fill(); }
      ctx.beginPath(); ctx.arc(W*hx,H*(hy-0.055),H*0.016,0,Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(W*(hx-0.018),H*hy,H*0.008,0,Math.PI*2); ctx.arc(W*(hx+0.018),H*hy,H*0.008,0,Math.PI*2); ctx.fill();
    }
    // halo ring
    ctx.strokeStyle='rgba(255,211,77,0.85)'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(W*0.5,H*0.16,H*0.11,0,Math.PI*2); ctx.stroke();
    ctx.strokeStyle='rgba(45,230,200,0.35)'; ctx.lineWidth=2;
    for (const sgn of [-1,1]) for (let k=0;k<4;k++){ ctx.beginPath(); ctx.moveTo(W*0.5,H*0.60); ctx.quadraticCurveTo(W*(0.5+sgn*(0.20+k*0.07)),H*(0.42+k*0.04),W*(0.5+sgn*(0.34+k*0.045)),H*(0.50+k*0.035)); ctx.stroke(); }
    ctx.fillStyle='rgba(255,230,150,0.9)';
    for (let i=0;i<60;i++){ ctx.beginPath(); ctx.arc(((i*173)%100)/100*W, H*(0.62+((i*61)%30)/100), 2,0,Math.PI*2); ctx.fill(); }
    // ground + hero silhouette
    ctx.fillStyle='#04120e'; ctx.fillRect(0,H*0.82,W,H*0.18);
    ctx.fillStyle='#000';
    ctx.beginPath(); ctx.ellipse(W*0.5,H*0.90,W*0.012,H*0.045,0,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='rgba(45,230,200,0.9)'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(W*0.512,H*0.88); ctx.lineTo(W*0.53,H*0.84); ctx.stroke();
    ctx.font='900 34px Georgia, serif'; ctx.textAlign='left'; ctx.fillStyle='#eafff8';
    ctx.fillText('AURELIA DRIFT', 28, H-28);
}
export function drawUI(ctx, G, ui, W, H, mouse) {
  if (G.coverSpectacle) { drawDiorama(ctx, W, H); return; }
  if (ui.screen === 'title') {
    drawTitle(ctx, G, ui, W, H, mouse);
    if (ui.showHelp) drawHelp(ctx, W, H);
    return;
  }
  if (G.ultActive && G.ultUntil - G.elapsed > 16.2) {
    const a = Math.min(1, (18 - (G.ultUntil - G.elapsed)) * 2.2);
    ctx.save();
    ctx.globalAlpha = a;
    const aura = ctx.createRadialGradient(W / 2, H * 0.46, 20, W / 2, H * 0.46, W * 0.55);
    aura.addColorStop(0, 'rgba(45,230,200,0.34)');
    aura.addColorStop(0.6, 'rgba(255,211,77,0.14)');
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(45,230,200,0.95)';
    ctx.shadowBlur = 36;
    ctx.font = '900 76px Georgia, serif';
    ctx.fillStyle = '#eafff8';
    ctx.fillText('ATLAS SOVEREIGN', W / 2, H * 0.40);
    ctx.font = 'italic 700 25px Georgia, serif';
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText('👑  ultimate form  👑', W / 2, H * 0.40 + 48);
    ctx.restore();
  }
  {
    const crowns = G.veyrathCrowns || { solar: 3, aurora: 3, storm: 3 };
    const left = crowns.solar + crowns.aurora + crowns.storm;
    const castleD = Math.hypot(G.player.x - 330, G.player.z + 330);
    if (left < 9 && G.elapsed > (G.veyrathDownUntil || 0)) {
      const bw = 420, bx = (W - bw) / 2, by = 58;
      ctx.fillStyle = 'rgba(4,18,24,0.72)';
      ctx.beginPath(); ctx.roundRect(bx, by, bw, 40, 12); ctx.fill();
      ctx.strokeStyle = 'rgba(45,230,200,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = '900 17px Georgia, serif';
      ctx.fillStyle = '#eafff8';
      ctx.fillText('👑 VEYRATH · CHIMERA OF THREE CROWNS', W / 2, by + 20);
      const labels = [['solar', '#ffd34d'], ['aurora', '#2ee6c8'], ['storm', '#9fd8ff']];
      labels.forEach(([kind, col], i) => {
        for (let k = 0; k < 3; k++) {
          ctx.fillStyle = k < crowns[kind] ? col : 'rgba(255,255,255,0.18)';
          ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * 90 + (k - 1) * 18, by + 32, 6, 0, Math.PI * 2); ctx.fill();
        }
      });
    }
  }
  drawQuestCard(ctx, G, W);
  drawCompass(ctx, G, W);
  drawMinimap(ctx, G, W);
  drawStatus(ctx, G, W, H);

  ctx.fillStyle = 'rgba(255,246,224,0.65)';
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 2.6, 0, Math.PI * 2); ctx.fill();

  if (G.prompt && !ui.showMap && !ui.showLog) {
    ctx.font = '800 17px "Trebuchet MS", sans-serif';
    const w = ctx.measureText(G.prompt).width + 40;
    panel(ctx, W / 2 - w / 2, H - 138, w, 42, 21, 'rgba(7,27,37,0.85)');
    ctx.fillStyle = CREAM;
    ctx.textAlign = 'center';
    ctx.fillText(G.prompt, W / 2, H - 111);
  }
  if (G.dialogue && G.elapsed < G.dialogue.until) {
    const w = Math.min(760, W - 80), x = W / 2 - w / 2, y = H - 196;
    panel(ctx, x, y, w, 104, 18, 'rgba(7,27,37,0.88)');
    ctx.textAlign = 'left';
    ctx.font = '800 17px Georgia, serif';
    ctx.fillStyle = GOLD;
    ctx.fillText(G.dialogue.name, x + 24, y + 34);
    ctx.font = '600 17.5px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#eaf6ff';
    const shown = G.dialogue.started === undefined
      ? G.dialogue.text
      : G.dialogue.text.slice(0, Math.floor((G.elapsed - G.dialogue.started) * 58));
    wrapText(ctx, shown, x + 24, y + 62, w - 48, 23, 2);
  }
  if (G.toast && G.elapsed < G.toast.until) {
    ctx.font = '800 19px "Trebuchet MS", sans-serif';
    const w = Math.max(ctx.measureText(G.toast.title).width, ctx.measureText(G.toast.sub || '').width) + 48;
    const y = 74;
    panel(ctx, W / 2 - w / 2, y, w, G.toast.sub ? 68 : 46, 16, 'rgba(7,27,37,0.85)');
    ctx.textAlign = 'center';
    ctx.fillStyle = CREAM;
    ctx.fillText(G.toast.title, W / 2, y + 30);
    if (G.toast.sub) {
      ctx.font = '600 15px "Trebuchet MS", sans-serif';
      ctx.fillStyle = '#bfe3f2';
      ctx.fillText(G.toast.sub, W / 2, y + 54);
    }
  }
  if (G.banner && G.elapsed < G.banner.until) {
    const age = G.elapsed - G.banner.since;
    const fade = clamp(Math.min(age / 0.5, (G.banner.until - G.elapsed) / 0.8), 0, 1);
    ctx.globalAlpha = fade;
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 18;
    ctx.font = '900 46px Georgia, serif';
    ctx.fillStyle = CREAM;
    ctx.fillText(G.banner.title, W / 2, H * 0.30);
    ctx.font = 'italic 600 20px Georgia, serif';
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(G.banner.sub, W / 2, H * 0.30 + 38);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }
  if (G.elapsed - ui.startedAt < 55 && !ui.showMap && !ui.showLog) {
    ctx.font = '600 14px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(234,246,255,0.78)';
    ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 6;
    ctx.fillText('WASD move · drag mouse to look · Shift sprint · Space jump · F talk · E drive · M map · Tab tasks', W / 2, H - 22);
    ctx.shadowBlur = 0;
  }

  if (ui.showMap) drawBigMap(ctx, G, W, H);
  if (ui.showLog) drawLog(ctx, G, W, H);
  if (ui.showHelp) drawHelp(ctx, W, H);
  if (ui.paused && !ui.showHelp) {
    ctx.fillStyle = 'rgba(4,16,24,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.font = '900 54px Georgia, serif';
    ctx.fillStyle = CREAM;
    ctx.fillText('Paused', W / 2, H / 2 - 10);
    ctx.font = '600 18px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#d9eef7';
    ctx.fillText('P or Esc to keep drifting · H for help', W / 2, H / 2 + 34);
  }
}
