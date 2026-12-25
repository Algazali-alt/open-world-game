// main.js — boots Aurelia Drift: input, camera rig, the frame loop,

import { createRenderer } from './render.js';
import {
  createGame, updateGame, interact, toggleVehicle, attack, activateUltimate, loadGame, resetGame,
  refreshObjective, toast, banner,
} from './gameplay.js';
import { createUI, drawUI, titleButtons, mapClickToWorld } from './ui.js';
import { createAudio } from './audio.js';
import { heightAt, placeById, clamp, PLACES } from './world.js';

const PLACES_ALL = PLACES.map((p) => p.id);

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
const audio = createAudio();
let G = createGame();
const ui = createUI();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const mouse = { x: -1, y: -1, down: false, lastX: 0, lastY: 0, dragged: 0 };
const keys = new Set();
const input = { forward: false, back: false, left: false, right: false, sprint: false, jump: false };

function hasSave() {
  try { return !!localStorage.getItem('aurelia-drift-save-v1'); } catch { return false; }
}
ui.hasSave = hasSave();
if (!shot && ui.hasSave) loadGame(G);

function startPlay() {
  if (ui.hasSave) loadGame(G);
  G.foxFrozen = false;
  ui.screen = 'play';
  ui.startedAt = G.elapsed;
  audio.start();
  audio.play('click');
  if (G.questIndex === 0 && G.stats.distance < 5) {
    banner(G, 'Port Aurelia', 'Mayor Ondine waits by the fountain — follow the gold diamond.', 5);
  }
}
function newJourney() {
  resetGame(G);
  G = createGame();
  ui.hasSave = false;
  window.__aurelia.G = G;
  startPlay();
  toast(G, 'A fresh Atlas', 'The island is yours to walk whole again.');
}

function stageShot(name) {
  ui.screen = 'play';
  ui.startedAt = -30;                       // keep the controls hint visible
  G.saveTimer = 1e9;                        // never autosave a staged scene
  G.elapsed = 42;
  G.weather = 'clear';
  G.coins = 148; G.shards = 9;
  G.discovered = new Set(['port', 'farm', 'millbrook', 'castle', 'lake', 'eldertree']);
  G.stats.landmarks = 6;
  const place = (x, z, heading) => {
    G.player.x = x; G.player.z = z;
    G.player.y = Math.max(heightAt(x, z), 2.2);
    G.player.heading = heading;
    G.cameraTarget = { x, y: G.player.y + 6, z };
  };
  if (name === 'cover') {
    G.timeOfDay = 19.15;
    G.questIndex = 11; G.questData = {};
    G.discovered = new Set(PLACES_ALL);
    G.stats.landmarks = 12;
    place(180, 664, -2.52);
    const cart = G.vehicles[0];
    cart.x = 193; cart.z = 654; cart.heading = -2.22;
    cart.y = heightAt(cart.x, cart.z) + 0.4;
    const mayor = G.npcs.find((n) => n.id === 'mayor');
    mayor.x = 171; mayor.z = 656; mayor.heading = 0.18;
    const horse = G.vehicles.find((v) => v.kind === 'horse');
    horse.x = 150; horse.z = 642; horse.heading = -2.95;
    horse.y = heightAt(horse.x, horse.z) + 0.4;
    const griffin = G.vehicles.find((v) => v.kind === 'griffin');
    griffin.x = 152; griffin.z = 628; griffin.heading = -1.95;
    griffin.y = heightAt(griffin.x, griffin.z) + 30;
    griffin.speed = 34; griffin.phase = 1.4;
    griffin.driver = false;
    G.player.inVehicle = null;
    G.player.x = 186; G.player.z = 668;
    G.player.y = heightAt(186, 668);
    G.player.heading = -2.75;
    G.ultMeter = 1;
    const unicorn = G.vehicles.find((v) => v.kind === 'unicorn');
    unicorn.x = 222; unicorn.z = 626; unicorn.heading = -2.4;
    unicorn.y = heightAt(unicorn.x, unicorn.z) + 0.4;
    const golem = G.golems[0];
    golem.x = 142; golem.z = 598; golem.heading = 2.4; golem.hp = 2;
    G.fox.x = 196; G.fox.z = 640; G.fox.heading = -2.2;
    G.foxFrozen = true;
    G.skyPhase = 2;
    G.festivalAnnounced = true;
    G.achievements = new Set(['first-flight','unicorn-rider','sovereign','rich','explorer','golem-slayer','angler','perch-master']);
    G.lanternCompanion = true; G.sovereignTitle = true; G.commissionDay = 1;
    G.banner = null;
    G.elapsed = 140;
    G.coverSpectacle = true; G.skyEventAt = 1e9; G.troops = 0; G.banner = null; G.recruitAt = 1e9; G.escortAt = 1e9; G.tributeAt = 1e9; G.raidAt = 1e9;
    G.camera = { yaw: -2.88, pitch: -0.08, dist: 46 };
    refreshObjective(G);
  } else if (name === 'map') {
    G.timeOfDay = 10.2;
    G.questIndex = 4; G.questData = { cp: 1, raceTime: 71 };
    const mill = placeById('millbrook');
    place(mill.x - 26, mill.z + 34, -2.2);
    G.camera = { yaw: -2.2, pitch: 0.4, dist: 52 };
    ui.showMap = true;
    refreshObjective(G);
  } else if (name === 'drive') {
    G.timeOfDay = 15.9;
    G.questIndex = 9; G.questData = { picked: true };
    G.discovered.add('ruins');
    const cart = G.vehicles[2];
    cart.x = 438; cart.z = 376; cart.heading = 0.86; cart.speed = 54;
    cart.y = heightAt(cart.x, cart.z) + 0.4;
    cart.driver = true;
    G.player.inVehicle = cart;
    place(cart.x, cart.z, cart.heading);
    G.camera = { yaw: cart.heading + 0.74, pitch: 0.24, dist: 50 };
    for (let i = 0; i < 34; i++) {
      G.particles.push({
        x: cart.x - Math.sin(cart.heading) * (6 + i * 0.8) + (Math.random() - 0.5) * 6,
        y: cart.y + 0.8 + Math.random() * 2.6,
        z: cart.z - Math.cos(cart.heading) * (6 + i * 0.8) + (Math.random() - 0.5) * 6,
        vx: -Math.sin(cart.heading) * 5, vy: 2.2, vz: -Math.cos(cart.heading) * 5,
        life: 0.85, maxLife: 0.85, size: 1.1 + Math.random() * 1.1,
        color: [0.90,0.78,0.56], gravity: -2, alpha: 0.38,
      });
    }
    refreshObjective(G);
  } else if (name === 'night') {
    G.timeOfDay = 21.35;
    G.questIndex = 10; G.questData = {};
    G.lighthouseLit = true;
    G.beaconLit = G.world.beacons.map((b) => ({ x: b.x, z: b.z }));
    G.discovered.add('lighthouse');
    G.elapsed = 43.0;      // beam sweeping toward the bay/camera
    place(-516, 504, -2.20);
    const noor = G.npcs.find((n) => n.id === 'lampkeeper');
    noor.x = -526; noor.z = 492; noor.heading = 0.94;
    G.dialogue = {
      name: 'Noor Gullspire',
      text: 'The beam sweeps the bay again. Keeper Sable holds the Atlas Heart at Castle Veyra — it is time, cartographer.',
      started: -10, until: 1e9,
    };
    G.camera = { yaw: -2.20, pitch: 0.20, dist: 52 };
    refreshObjective(G);
  } else if (name === 'title') {
    stageTitle();
  }
  window.__aurelia.G = G;
}
function stageTitle() {
  ui.screen = 'title';
  G.timeOfDay = 19.15;
  G.elapsed = 42;
  G.skyPhase = 2;
  const hx = 150, hz = 660;
  G.player.x = hx; G.player.z = hz;
  G.player.y = Math.max(heightAt(hx, hz), 2.2);
  G.player.heading = -2.35;
  G.player.inVehicle = null;
  G.fox.x = hx + 7; G.fox.z = hz - 5; G.fox.heading = -2.2;
  G.foxFrozen = true;
  const griffin = G.vehicles.find((v) => v.kind === 'griffin');
  griffin.x = hx - 26; griffin.z = hz - 30; griffin.heading = -2.1;
  griffin.y = heightAt(griffin.x, griffin.z) + 0.4;
  griffin.driver = false;
  G.cameraTarget = { x: hx + 6, y: G.player.y + 7, z: hz - 12 };
  G.camera = { yaw: -2.72, pitch: 0.10, dist: 34 };
}
window.__aurelia = { G, ui, audio, renderer };
if (shot) stageShot(shot);
else stageTitle();

function syncInput() {
  input.forward = keys.has('KeyW') || keys.has('ArrowUp');
  input.back = keys.has('KeyS') || keys.has('ArrowDown');
  input.left = keys.has('KeyA') || keys.has('ArrowLeft');
  input.right = keys.has('KeyD') || keys.has('ArrowRight');
  input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  input.jump = keys.has('Space');
}
window.addEventListener('keydown', (e) => {
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  syncInput();
  audio.start();
  if (ui.screen === 'title') {
    if (e.code === 'Enter' || e.code === 'Space') startPlay();
    if (e.code === 'KeyH') ui.showHelp = !ui.showHelp;
    return;
  }
  switch (e.code) {
    case 'KeyF': if (!ui.showMap && !ui.showLog && !ui.paused) interact(G); break;
    case 'KeyE': if (!ui.showMap && !ui.showLog && !ui.paused) toggleVehicle(G); break;
    case 'KeyJ': case 'KeyX': if (!ui.showMap && !ui.showLog && !ui.paused) attack(G); break;
    case 'KeyQ': if (!ui.showMap && !ui.showLog && !ui.paused) activateUltimate(G); break;
    case 'KeyM': ui.showMap = !ui.showMap; ui.showLog = false; audio.play('click'); break;
    case 'Tab': ui.showLog = !ui.showLog; ui.showMap = false; audio.play('click'); break;
    case 'KeyH': ui.showHelp = !ui.showHelp; break;
    case 'KeyP': ui.paused = !ui.paused; break;
    case 'Escape':
      if (ui.showMap) ui.showMap = false;
      else if (ui.showLog) ui.showLog = false;
      else if (ui.showHelp) ui.showHelp = false;
      else ui.paused = !ui.paused;
      break;
    case 'KeyN': {
      const muted = audio.toggleMute();
      toast(G, muted ? 'Sound off' : 'Sound on', '', 1.6);
      break;
    }
    case 'KeyT': {
      const t = G.timeOfDay;
      G.timeOfDay = t < 6.2 || t >= 18.4 ? 6.2 : 18.4;
      toast(G, G.timeOfDay < 12 ? 'You wait for dawn ☀️' : 'You wait for dusk 🌇', '', 2.4);
      audio.play('click');
      break;
    }
    case 'KeyR': {
      const port = placeById('port');
      if (G.player.inVehicle) toggleVehicle(G);
      G.player.x = port.x + 4; G.player.z = port.z + 44;
      G.player.y = heightAt(G.player.x, G.player.z);
      G.player.vy = 0;
      G.cameraTarget = { x: G.player.x, y: G.player.y + 6, z: G.player.z };
      toast(G, 'Back in Port Aurelia', '', 2.2);
      refreshObjective(G);
      break;
    }
    default: break;
  }
});
window.addEventListener('keyup', (e) => { keys.delete(e.code); syncInput(); });
window.addEventListener('blur', () => { keys.clear(); syncInput(); });

canvas.addEventListener('pointerdown', (e) => {
  mouse.down = true;
  mouse.lastX = e.clientX; mouse.lastY = e.clientY;
  mouse.dragged = 0;
  canvas.setPointerCapture(e.pointerId);
  audio.start();
});
canvas.addEventListener('pointermove', (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (!mouse.down || ui.screen !== 'play' || ui.showMap) return;
  const dx = e.clientX - mouse.lastX;
  const dy = e.clientY - mouse.lastY;
  mouse.dragged += Math.abs(dx) + Math.abs(dy);
  mouse.lastX = e.clientX; mouse.lastY = e.clientY;
  G.camera.yaw += dx * 0.0052;
  G.camera.pitch = clamp(G.camera.pitch + dy * 0.0042, 0.07, 1.18);
});
canvas.addEventListener('pointerup', (e) => {
  mouse.down = false;
  const W = window.innerWidth, H = window.innerHeight;
  if (ui.screen === 'title' && mouse.dragged < 6) {
    for (const b of titleButtons(W, H, ui.hasSave)) {
      if (e.clientX >= b.x && e.clientX <= b.x + b.w && e.clientY >= b.y && e.clientY <= b.y + b.h) {
        if (b.id === 'play') startPlay();
        else if (b.id === 'new') newJourney();
        else if (b.id === 'help') { ui.showHelp = !ui.showHelp; audio.play('click'); }
        return;
      }
    }
    if (ui.showHelp) ui.showHelp = false;
    return;
  }
  if (ui.showMap && mouse.dragged < 6) {
    const world = mapClickToWorld(W, H, e.clientX, e.clientY);
    if (world) {
      G.waypoint = world;
      toast(G, 'Waypoint set', 'The gold route bends your way when no task calls.', 2.6);
      audio.play('click');
      refreshObjective(G);
    }
  }
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  G.camera.dist = clamp(G.camera.dist + Math.sign(e.deltaY) * 5, 24, 98);
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---- Touch controls (phones): left joystick, right action buttons ----
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const touch = { joyId: null, joyX: 0, joyY: 0, camId: null, camX: 0, camY: 0, jump: false };
function touchButtons(W, H) {
  const r = Math.min(46, W * 0.075);
  return [
    { id: 'atk', label: '⚔', x: W - r - 18, y: H - r - 96, r },
    { id: 'jump', label: '⤒', x: W - r * 2 - 34, y: H - r - 30, r: r * 0.92 },
    { id: 'interact', label: 'F', x: W - r - 18, y: H - r * 3 - 118, r: r * 0.8 },
    { id: 'mount', label: 'E', x: W - r * 2 - 40, y: H - r * 2 - 108, r: r * 0.8 },
    { id: 'ult', label: '👑', x: W - r - 18, y: 118, r: r * 0.85 },
    { id: 'map', label: '🗺', x: W - r - 18, y: 52, r: r * 0.8 },
  ];
}
function joyBase(W, H) { return { x: 96, y: H - 108, r: 62 }; }
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch' || ui.screen !== 'play') return;
  const W = window.innerWidth, H = window.innerHeight;
  for (const b of touchButtons(W, H)) {
    if (Math.hypot(e.clientX - b.x, e.clientY - b.y) < b.r + 8) {
      if (b.id === 'atk') attack(G);
      else if (b.id === 'interact') interact(G);
      else if (b.id === 'mount') toggleVehicle(G);
      else if (b.id === 'ult') activateUltimate(G);
      else if (b.id === 'map') { ui.showMap = !ui.showMap; }
      else if (b.id === 'jump') touch.jump = true;
      return;
    }
  }
  const jb = joyBase(W, H);
  if (e.clientX < W * 0.45 && touch.joyId === null) {
    touch.joyId = e.pointerId;
    touch.joyX = clamp((e.clientX - jb.x) / jb.r, -1, 1);
    touch.joyY = clamp((e.clientY - jb.y) / jb.r, -1, 1);
  } else if (touch.camId === null) {
    touch.camId = e.pointerId; touch.camX = e.clientX; touch.camY = e.clientY;
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch') return;
  const W = window.innerWidth, H = window.innerHeight;
  if (e.pointerId === touch.joyId) {
    const jb = joyBase(W, H);
    touch.joyX = clamp((e.clientX - jb.x) / jb.r, -1, 1);
    touch.joyY = clamp((e.clientY - jb.y) / jb.r, -1, 1);
  } else if (e.pointerId === touch.camId && ui.screen === 'play' && !ui.showMap) {
    G.camera.yaw += (e.clientX - touch.camX) * 0.006;
    G.camera.pitch = clamp(G.camera.pitch + (e.clientY - touch.camY) * 0.004, 0.07, 1.18);
    touch.camX = e.clientX; touch.camY = e.clientY;
  }
});
const endTouch = (e) => {
  if (e.pointerId === touch.joyId) { touch.joyId = null; touch.joyX = 0; touch.joyY = 0; }
  if (e.pointerId === touch.camId) touch.camId = null;
  touch.jump = false;
};
canvas.addEventListener('pointerup', endTouch);
canvas.addEventListener('pointercancel', endTouch);
function drawTouch(ctx, W, H) {
  if (!isTouch || ui.screen !== 'play') return;
  const jb = joyBase(W, H);
  ctx.save();
  ctx.fillStyle = 'rgba(7,27,37,0.45)';
  ctx.strokeStyle = 'rgba(45,230,200,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(jb.x, jb.y, jb.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,211,77,0.85)';
  ctx.beginPath(); ctx.arc(jb.x + touch.joyX * jb.r * 0.62, jb.y + touch.joyY * jb.r * 0.62, 26, 0, Math.PI * 2); ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const b of touchButtons(W, H)) {
    ctx.fillStyle = 'rgba(7,27,37,0.55)';
    ctx.strokeStyle = 'rgba(255,211,77,0.65)';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.font = `800 ${Math.round(b.r * 0.72)}px "Trebuchet MS", sans-serif`;
    ctx.fillStyle = '#fff6e0';
    ctx.fillText(b.label, b.x, b.y + 1);
  }
  ctx.restore();
}

let last = performance.now();
let frameAvg = 1 / 60, frameCount = 0, renderScale = 1;
function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = (now - last) / 1000;
  const dt = clamp(rawDt, 0.001, 0.05);
  last = now;
  frameAvg = frameAvg * 0.96 + Math.min(rawDt, 0.25) * 0.04;
  if (++frameCount % 90 === 0) {
    if (frameAvg > 0.034 && renderScale > 0.55) renderScale = Math.max(0.55, renderScale - 0.15);
    else if (frameAvg < 0.019 && renderScale < 1) renderScale = Math.min(1, renderScale + 0.1);
    renderer.setScale(renderScale);
  }
  const overlayOpen = ui.showMap || ui.showLog || ui.showHelp || ui.paused;
  if (ui.screen === 'title') {
    G.elapsed += dt;
    G.camera.yaw += dt * 0.012;
  } else if (overlayOpen) {
    G.elapsed += dt;                       // map pulses + banners keep breathing
  } else {
    if (isTouch) {
      input.forward = touch.joyY < -0.28;
      input.back = touch.joyY > 0.28;
      input.left = touch.joyX < -0.28;
      input.right = touch.joyX > 0.28;
      input.sprint = Math.hypot(touch.joyX, touch.joyY) > 0.92;
      input.jump = touch.jump;
    }
    updateGame(G, dt, input);
  }
  while (G.sfx.length) audio.play(G.sfx.shift());
  audio.update();
  renderer.draw(G, dt);
  drawUI(renderer.ctx, G, ui, window.innerWidth, window.innerHeight, mouse);
  drawTouch(renderer.ctx, window.innerWidth, window.innerHeight);
}
requestAnimationFrame(frame);
