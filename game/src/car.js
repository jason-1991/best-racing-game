// car.js — arcade car physics (with drift) and car rendering.
// Velocity is kept in world space and split into forward/lateral parts each
// step: the lateral part is bled off by tyre grip, which is what makes the
// car slide when grip is low (grass, handbrake) and bite when it is high.

export const CAR_LENGTH = 36;
export const CAR_WIDTH = 18;
export const KILOMETERS_PER_HOUR = 0.45; // px/s -> km/h display factor

const ENGINE_ACCELERATION = 315;
const BRAKE_ACCELERATION = 430;
const MAX_REVERSE_SPEED = 130;
const ROAD_GRIP = 8.5;      // lateral velocity decay per second on asphalt
const GRASS_GRIP = 3.1;     // ...and on grass: much more slide
const HANDBRAKE_GRIP = 1.7;
const ROAD_DRAG = 0.75;     // terminal speed ≈ 315 / 0.75 ≈ 420 px/s
const GRASS_DRAG = 1.7;

export function createCar({ name, bodyColor, accentColor, style, isPlayer = false }) {
  return {
    name,
    bodyColor,
    accentColor,
    style, // 'wedge' | 'retro' | 'gt' | 'speedster'
    isPlayer,
    x: 0, y: 0, angle: 0,
    vx: 0, vy: 0,
    visualSteer: 0,
    speedKmh: 0,
    reset(x, y, angle) {
      this.x = x; this.y = y; this.angle = angle;
      this.vx = 0; this.vy = 0; this.visualSteer = 0;
    },
  };
}

// input: { throttle: -1..1, steer: -1..1, handbrake: boolean }
export function updateCar(car, dt, input, onRoad) {
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const rightX = -forwardY;
  const rightY = forwardX;

  let forwardSpeed = car.vx * forwardX + car.vy * forwardY;
  let lateralSpeed = car.vx * rightX + car.vy * rightY;

  // Engine, brakes and reverse.
  if (input.throttle > 0) {
    forwardSpeed += ENGINE_ACCELERATION * (onRoad ? 1 : 0.45) * input.throttle * dt;
  } else if (input.throttle < 0) {
    if (forwardSpeed > 12) {
      forwardSpeed -= BRAKE_ACCELERATION * dt; // braking while rolling forward
    } else {
      forwardSpeed += ENGINE_ACCELERATION * 0.55 * input.throttle * dt; // reverse
      if (forwardSpeed < -MAX_REVERSE_SPEED) forwardSpeed = -MAX_REVERSE_SPEED;
    }
  }
  if (input.handbrake) forwardSpeed -= forwardSpeed * 1.4 * dt;

  // Drag (stronger on grass) gives a natural top speed.
  const drag = onRoad ? ROAD_DRAG : GRASS_DRAG;
  forwardSpeed -= forwardSpeed * drag * dt;

  // Steering: authority scales with speed, and flips in reverse.
  const steerAuthority = Math.max(-1, Math.min(1, forwardSpeed / 210));
  const turnRate = input.steer * 2.75 * steerAuthority;
  car.angle += turnRate * dt * (input.handbrake ? 1.35 : 1);
  car.visualSteer += (input.steer * 0.42 - car.visualSteer) * Math.min(1, dt * 10);

  // Grip bleeds lateral velocity; less grip = more drift.
  const grip = input.handbrake ? HANDBRAKE_GRIP : (onRoad ? ROAD_GRIP : GRASS_GRIP);
  lateralSpeed -= lateralSpeed * Math.min(1, grip * dt);

  // Recompose velocity along the (possibly new) heading.
  const newForwardX = Math.cos(car.angle);
  const newForwardY = Math.sin(car.angle);
  const newRightX = -newForwardY;
  const newRightY = newForwardX;
  car.vx = newForwardX * forwardSpeed + newRightX * lateralSpeed;
  car.vy = newForwardY * forwardSpeed + newRightY * lateralSpeed;

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speedKmh = Math.abs(forwardSpeed) * KILOMETERS_PER_HOUR;
  return forwardSpeed;
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function drawWheels(ctx, car) {
  ctx.fillStyle = '#151515';
  const fx = CAR_LENGTH * 0.31;
  const bx = -CAR_LENGTH * 0.31;
  const wy = CAR_WIDTH * 0.52;
  for (const [wx, wySign, steered] of [[fx, -1, true], [fx, 1, true], [bx, -1, false], [bx, 1, false]]) {
    ctx.save();
    ctx.translate(wx, wySign * wy);
    if (steered) ctx.rotate(car.visualSteer);
    ctx.fillRect(-5.5, -2.8, 11, 5.6);
    ctx.restore();
  }
}

// Each style is a distinct silhouette so the four cars read apart at a glance.
export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);

  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  roundRectPath(ctx, -CAR_LENGTH / 2 + 3, -CAR_WIDTH / 2 + 4, CAR_LENGTH, CAR_WIDTH, 7);
  ctx.fill();

  drawWheels(ctx, car);
  const L = CAR_LENGTH;
  const W = CAR_WIDTH;

  ctx.fillStyle = car.bodyColor;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.2;
  if (car.style === 'retro') {
    roundRectPath(ctx, -L / 2, -W / 2, L, W, 9); // rounded classic body
    ctx.fill(); ctx.stroke();
  } else if (car.style === 'gt') {
    roundRectPath(ctx, -L / 2, -W / 2, L, W, 5);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#191919'; // rear wing
    ctx.fillRect(-L / 2 - 2.5, -W / 2 - 1.5, 5.5, W + 3);
  } else if (car.style === 'speedster') {
    ctx.beginPath(); // tapered nose, open-top look
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(L * 0.18, -W / 2);
    ctx.lineTo(-L / 2, -W * 0.42);
    ctx.lineTo(-L / 2, W * 0.42);
    ctx.lineTo(L * 0.18, W / 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else { // 'wedge' — sharp wedge nose (player car)
    ctx.beginPath();
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(L * 0.05, -W / 2);
    ctx.lineTo(-L / 2, -W / 2);
    ctx.lineTo(-L / 2, W / 2);
    ctx.lineTo(L * 0.05, W / 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }

  // Racing stripe(s) in the accent colour.
  ctx.fillStyle = car.accentColor;
  if (car.style === 'retro') {
    ctx.fillRect(-L / 2 + 3, -2.2, L - 6, 4.4);
  } else {
    ctx.fillRect(-L * 0.28, -W * 0.30, L * 0.62, 3.4);
    ctx.fillRect(-L * 0.28, W * 0.30 - 3.4, L * 0.62, 3.4);
  }

  // Cockpit / windscreen.
  ctx.fillStyle = '#bfe6f2';
  if (car.style === 'speedster') {
    ctx.beginPath();
    ctx.arc(-L * 0.08, 0, 5.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    roundRectPath(ctx, -L * 0.16, -W * 0.31, L * 0.30, W * 0.62, 3.5);
    ctx.fill();
  }
  // Driver helmet dot.
  ctx.fillStyle = car.accentColor;
  ctx.beginPath();
  ctx.arc(-L * 0.02, 0, 3.1, 0, Math.PI * 2);
  ctx.fill();

  // Nose highlight.
  ctx.fillStyle = 'rgba(255,255,255,0.30)';
  ctx.fillRect(L * 0.30, -W * 0.30, L * 0.14, W * 0.6);

  ctx.restore();
}

// Circle-vs-circle car collisions: push apart and trade a little momentum.
export function resolveCarCollision(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const MIN_DIST = 30;
  if (distSq === 0 || distSq >= MIN_DIST * MIN_DIST) return false;
  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (MIN_DIST - dist) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;
  const relVx = b.vx - a.vx;
  const relVy = b.vy - a.vy;
  const relAlong = relVx * nx + relVy * ny;
  if (relAlong < 0) {
    const impulse = -relAlong * 0.62;
    a.vx -= nx * impulse; a.vy -= ny * impulse;
    b.vx += nx * impulse; b.vy += ny * impulse;
  }
  return true;
}
