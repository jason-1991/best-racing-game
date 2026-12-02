// main.js — Palm Circuit GP: wires the modules together and runs the race.
// Owns the race state machine (title -> countdown -> racing -> finished),
// the camera, lap timing, positions, collisions and the render loop.

import { buildTrack, buildStartGrid, createProgressTracker } from './track.js';
import { createCar, updateCar, drawCar, resolveCarCollision } from './car.js';
import { createDriver } from './ai.js';
import { installInput, readPlayerInput, consumeRestartRequest, hasSeenGesture } from './input.js';
import { unlockAudio, playCountdownBeep, playLapChime, playFinishFanfare, playBump } from './audio.js';
import { drawHud } from './hud.js';

const TOTAL_LAPS = 3;
const COUNTDOWN_SECONDS = 3.2;

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const VIEW_WIDTH = canvas.width;
const VIEW_HEIGHT = canvas.height;

const track = buildTrack();
const SAMPLES_PER_LAP = track.centerline.length;

const playerCar = createCar({
  name: 'YOU', bodyColor: '#d7263d', accentColor: '#ffffff', style: 'wedge', isPlayer: true,
});
const rivalSpecs = [
  { name: 'Vega Marlowe', bodyColor: '#0e9594', accentColor: '#ffd94d', style: 'retro' },
  { name: 'Kip Sandoval', bodyColor: '#6c3fb5', accentColor: '#ffd94d', style: 'gt' },
  { name: 'Rhea Castellan', bodyColor: '#ef7d1a', accentColor: '#173f35', style: 'speedster' },
];
const rivalCars = rivalSpecs.map((spec) => createCar(spec));
const allCars = [playerCar, ...rivalCars];
const drivers = rivalCars.map((car, i) => createDriver(car, i));

// Per-car race bookkeeping, keyed by car object.
const raceData = new Map();
for (const car of allCars) {
  raceData.set(car, {
    tracker: createProgressTracker(track),
    nextMark: 0,          // next multiple of SAMPLES_PER_LAP that ends a lap
    lapStartTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    finishTime: null,
  });
}

let phase = 'title'; // 'title' | 'countdown' | 'racing' | 'finished'
let countdownEndsAt = 0;
let lastCountdownNumber = 4;
let raceClock = 0; // seconds since GO, only advances while racing/finished
let toast = '';
let toastUntil = 0;
let bumpCooldownUntil = 0;

function placeCarsOnGrid() {
  const slots = buildStartGrid(track);
  const order = [rivalCars[0], rivalCars[1], playerCar, rivalCars[2]];
  order.forEach((car, i) => {
    const slot = slots[i];
    car.reset(slot.x, slot.y, slot.angle);
    const data = raceData.get(car);
    data.tracker.reset(slot.x, slot.y);
    // Grid slots sit behind the start line; starting travel is negative so
    // that crossing the line (travel 0) begins lap 1 for everyone equally.
    const behind = (SAMPLES_PER_LAP - slot.index) % SAMPLES_PER_LAP;
    data.tracker.totalTravel = -behind;
    data.nextMark = 0;
    data.lapStartTime = 0;
    data.lastLapTime = null;
    data.bestLapTime = null;
    data.finishTime = null;
  });
}

function beginCountdown(now) {
  placeCarsOnGrid();
  raceClock = 0;
  toast = '';
  phase = 'countdown';
  countdownEndsAt = now + COUNTDOWN_SECONDS;
  lastCountdownNumber = 4;
}

function sortedByProgress() {
  return [...allCars].sort((a, b) => {
    const da = raceData.get(a);
    const db = raceData.get(b);
    if (da.finishTime !== null && db.finishTime !== null) return da.finishTime - db.finishTime;
    if (da.finishTime !== null) return -1;
    if (db.finishTime !== null) return 1;
    return db.tracker.totalTravel - da.tracker.totalTravel;
  });
}

function playerPosition() {
  return sortedByProgress().indexOf(playerCar) + 1;
}

function displayLapFor(car) {
  const travel = raceData.get(car).tracker.totalTravel;
  const lap = Math.floor(travel / SAMPLES_PER_LAP) + 1;
  return Math.max(1, Math.min(TOTAL_LAPS, lap));
}

function updateLapBookkeeping(car, isPlayer) {
  const data = raceData.get(car);
  const travel = data.tracker.totalTravel;
  while (travel >= data.nextMark) {
    if (data.nextMark > 0) {
      const lapTime = raceClock - data.lapStartTime;
      data.lastLapTime = lapTime;
      if (data.bestLapTime === null || lapTime < data.bestLapTime) data.bestLapTime = lapTime;
      if (isPlayer) {
        playLapChime();
        if (data.nextMark === SAMPLES_PER_LAP * (TOTAL_LAPS - 1)) {
          toast = 'FINAL LAP';
          toastUntil = raceClock + 2.4;
        }
      }
    }
    if (data.nextMark >= 0) data.lapStartTime = raceClock;
    data.nextMark += SAMPLES_PER_LAP;
    if (data.nextMark > SAMPLES_PER_LAP * TOTAL_LAPS) break;
  }
  if (data.finishTime === null && travel >= SAMPLES_PER_LAP * TOTAL_LAPS) {
    data.finishTime = raceClock;
    if (isPlayer) {
      phase = 'finished';
      playFinishFanfare();
    }
  }
}

function stepRace(dt) {
  raceClock += dt;
  const playerData = raceData.get(playerCar);

  // Player first (input is read once per frame, applied in substeps).
  const input = readPlayerInput();
  updateCar(playerCar, dt, input, playerData.tracker.onRoad);
  playerData.tracker.update(playerCar.x, playerCar.y);
  updateLapBookkeeping(playerCar, true);

  // Rivals, with a progress gap to the player for rubber-banding.
  for (const driver of drivers) {
    const data = raceData.get(driver.car);
    const gap = data.tracker.totalTravel - playerData.tracker.totalTravel;
    driver.update(dt, track, data.tracker, gap);
    data.tracker.update(driver.car.x, driver.car.y);
    updateLapBookkeeping(driver.car, false);
  }

  // Collisions between every pair.
  for (let i = 0; i < allCars.length; i++) {
    for (let j = i + 1; j < allCars.length; j++) {
      if (resolveCarCollision(allCars[i], allCars[j])) {
        const involvesPlayer = allCars[i] === playerCar || allCars[j] === playerCar;
        if (involvesPlayer && raceClock > bumpCooldownUntil) {
          playBump();
          bumpCooldownUntil = raceClock + 0.25;
        }
        raceData.get(allCars[i]).tracker.update(allCars[i].x, allCars[i].y);
        raceData.get(allCars[j]).tracker.update(allCars[j].x, allCars[j].y);
      }
    }
  }
}

function cameraFor(car, timeSeconds) {
  let focusX = car.x + car.vx * 0.35;
  let focusY = car.y + car.vy * 0.35;
  if (phase === 'title') {
    const start = track.centerline[0];
    focusX = start.x + Math.cos(timeSeconds * 0.11) * 150;
    focusY = start.y + Math.sin(timeSeconds * 0.07) * 110;
  }
  const camX = Math.max(0, Math.min(track.worldWidth - VIEW_WIDTH, focusX - VIEW_WIDTH / 2));
  const camY = Math.max(0, Math.min(track.worldHeight - VIEW_HEIGHT, focusY - VIEW_HEIGHT / 2));
  return { x: camX, y: camY };
}

function buildHudView(now) {
  const playerData = raceData.get(playerCar);
  const standings = sortedByProgress().map((car) => ({
    name: car.name,
    isPlayer: car === playerCar,
    totalTime: raceData.get(car).finishTime,
  }));
  let countdownText = '';
  if (phase === 'countdown') {
    const remaining = countdownEndsAt - now;
    countdownText = remaining > 0.25 ? String(Math.ceil(remaining - 0.2)) : 'GO!';
  }
  return {
    width: VIEW_WIDTH,
    height: VIEW_HEIGHT,
    phase,
    countdownText,
    toast: raceClock < toastUntil ? toast : '',
    track,
    cars: allCars,
    playerCar,
    race: { totalLaps: TOTAL_LAPS, carCount: allCars.length },
    player: {
      displayLap: displayLapFor(playerCar),
      position: playerPosition(),
      speedKmh: playerCar.speedKmh,
      currentLapTime: phase === 'racing' || phase === 'finished' ? raceClock - playerData.lapStartTime : 0,
      lastLapTime: playerData.lastLapTime,
      bestLapTime: playerData.bestLapTime,
    },
    standings,
  };
}

let previousTimestamp = null;
function frame(timestampMs) {
  const now = timestampMs / 1000;
  if (previousTimestamp === null) previousTimestamp = now;
  let dt = Math.min(0.033, now - previousTimestamp);
  previousTimestamp = now;

  if (consumeRestartRequest() && phase !== 'title') {
    unlockAudio();
    beginCountdown(now);
  }

  if (phase === 'title') {
    placeCarsOnGridOnce();
    if (hasSeenGesture()) {
      unlockAudio();
      beginCountdown(now);
    }
  } else if (phase === 'countdown') {
    const remaining = countdownEndsAt - now;
    const number = Math.ceil(remaining - 0.2);
    if (number < lastCountdownNumber && number >= 1) {
      playCountdownBeep(false);
      lastCountdownNumber = number;
    }
    if (remaining <= 0.2 && lastCountdownNumber !== 0) {
      playCountdownBeep(true);
      lastCountdownNumber = 0;
    }
    if (remaining <= 0) {
      phase = 'racing';
      for (const car of allCars) raceData.get(car).lapStartTime = 0;
      raceClock = 0;
      toast = 'GO!';
      toastUntil = 1.1;
    }
  } else {
    // racing or finished: simulate in two substeps for stable physics.
    const sub = dt / 2;
    stepRace(sub);
    stepRace(sub);
  }

  const camera = cameraFor(playerCar, now);
  ctx.drawImage(track.canvas, camera.x, camera.y, VIEW_WIDTH, VIEW_HEIGHT, 0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  for (const car of allCars) drawCar(ctx, car);
  ctx.restore();

  drawHud(ctx, buildHudView(now));
  requestAnimationFrame(frame);
}

let gridPlacedForTitle = false;
function placeCarsOnGridOnce() {
  if (!gridPlacedForTitle) {
    placeCarsOnGrid();
    gridPlacedForTitle = true;
  }
}

installInput();
requestAnimationFrame(frame);
