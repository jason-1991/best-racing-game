// track.js — Palm Circuit GP circuit geometry and artwork.
// Builds the closed-loop track from a ring of control points using a
// Catmull-Rom spline, pre-renders all static art (grass, asphalt, kerbs,
// start/finish line, palm trees) to an offscreen canvas, and provides
// helpers to locate a car on the circuit and measure its race progress.

export const WORLD_WIDTH = 2600;
export const WORLD_HEIGHT = 2000;
export const ROAD_HALF_WIDTH = 56;

// Original circuit layout: a flowing coastal loop with a long bottom
// straight, a fast right-hand sweeper, a tight hairpin and an S-curve.
const CONTROL_POINTS = [
  [360, 1560], [920, 1660], [1500, 1590], [1960, 1710],
  [2310, 1360], [2160, 960], [2360, 610], [1910, 390],
  [1410, 530], [1060, 310], [610, 390], [335, 760],
  [525, 1110], [305, 1310],
];

const SAMPLES_PER_SEGMENT = 44;

// Small deterministic LCG so decoration placement is identical every load.
function makeSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function sampleCenterline() {
  const controls = CONTROL_POINTS.map(([x, y]) => ({ x, y }));
  const count = controls.length;
  const points = [];
  for (let i = 0; i < count; i++) {
    const p0 = controls[(i - 1 + count) % count];
    const p1 = controls[i];
    const p2 = controls[(i + 1) % count];
    const p3 = controls[(i + 2) % count];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      points.push(catmullRomPoint(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  // Attach heading and cumulative distance to every sample.
  let distance = 0;
  for (let i = 0; i < points.length; i++) {
    const prev = points[(i - 1 + points.length) % points.length];
    const next = points[(i + 1) % points.length];
    if (i > 0) distance += Math.hypot(points[i].x - prev.x, points[i].y - prev.y);
    points[i].angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    points[i].distance = distance;
  }
  const totalLength = distance + Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y);
  return { points, totalLength };
}

function computeCurvature(points) {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 6 + n) % n];
    const next = points[(i + 6) % n];
    let diff = next.angle - prev.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    points[i].curvature = Math.abs(diff);
  }
}

// Finds the centerline sample nearest to (x, y). When hintIndex is given the
// search is limited to a window around it (cars move continuously, so the
// nearest sample is always close to the previous one).
export function findNearestCenterlinePoint(track, x, y, hintIndex) {
  const pts = track.centerline;
  const n = pts.length;
  let bestIndex = 0;
  let bestDistSq = Infinity;
  const consider = (i) => {
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestDistSq) { bestDistSq = d; bestIndex = i; }
  };
  if (hintIndex === undefined || hintIndex === null) {
    for (let i = 0; i < n; i += 2) consider(i);
    // Refine around the coarse winner at full resolution.
    const coarse = bestIndex;
    for (let k = -3; k <= 3; k++) consider((coarse + k + n) % n);
  } else {
    const WINDOW = 46;
    for (let k = -WINDOW; k <= WINDOW; k++) consider((hintIndex + k + n * 2) % n);
  }
  return { index: bestIndex, distance: Math.sqrt(bestDistSq) };
}

// Per-car race progress: accumulates signed travel along the centerline so
// laps, positions and finish detection all share one trustworthy number.
export function createProgressTracker(track) {
  return {
    hintIndex: 0,
    totalTravel: 0, // in centerline samples, grows past track length per lap
    distanceFromCenter: 0,
    onRoad: true,
    update(x, y) {
      const n = track.centerline.length;
      const nearest = findNearestCenterlinePoint(track, x, y, this.hintIndex);
      let delta = nearest.index - this.hintIndex;
      if (delta > n / 2) delta -= n;
      if (delta < -n / 2) delta += n;
      // Ignore wild jumps (teleports on reset) so progress never explodes.
      if (Math.abs(delta) < n / 4) this.totalTravel += delta;
      this.hintIndex = nearest.index;
      this.distanceFromCenter = nearest.distance;
      this.onRoad = nearest.distance <= ROAD_HALF_WIDTH + 6;
      return this;
    },
    reset(x, y) {
      const nearest = findNearestCenterlinePoint(track, x, y, null);
      this.hintIndex = nearest.index;
      this.totalTravel = 0;
      this.distanceFromCenter = nearest.distance;
      this.onRoad = nearest.distance <= ROAD_HALF_WIDTH + 6;
    },
  };
}

function drawPalmTree(ctx, x, y, scale, random) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = '#6d4c2f';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(4, -14, 9, -24);
  ctx.stroke();
  ctx.strokeStyle = '#1e7a34';
  ctx.lineWidth = 3.4;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + random() * 0.5;
    ctx.beginPath();
    ctx.moveTo(9, -24);
    ctx.quadraticCurveTo(9 + Math.cos(a) * 13, -24 + Math.sin(a) * 8 - 5, 9 + Math.cos(a) * 22, -24 + Math.sin(a) * 13 + 4);
    ctx.stroke();
  }
  ctx.restore();
}

function placeDecorations(track) {
  const random = makeSeededRandom(20261202);
  const palms = [];
  let guard = 0;
  while (palms.length < 90 && guard++ < 4000) {
    const x = 60 + random() * (WORLD_WIDTH - 120);
    const y = 60 + random() * (WORLD_HEIGHT - 120);
    const nearest = findNearestCenterlinePoint(track, x, y, null);
    if (nearest.distance < ROAD_HALF_WIDTH + 55) continue;
    palms.push({ x, y, scale: 0.8 + random() * 0.9 });
  }
  const bushes = [];
  guard = 0;
  while (bushes.length < 130 && guard++ < 4000) {
    const x = 30 + random() * (WORLD_WIDTH - 60);
    const y = 30 + random() * (WORLD_HEIGHT - 60);
    const nearest = findNearestCenterlinePoint(track, x, y, null);
    if (nearest.distance < ROAD_HALF_WIDTH + 26) continue;
    bushes.push({ x, y, r: 7 + random() * 13 });
  }
  return { palms, bushes };
}

function renderTrackCanvas(track) {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD_WIDTH;
  canvas.height = WORLD_HEIGHT;
  const ctx = canvas.getContext('2d');
  const pts = track.centerline;
  const n = pts.length;
  const random = makeSeededRandom(777);

  // Grass base with mowed bands and speckle noise.
  ctx.fillStyle = '#2f8f3e';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let x = 0; x < WORLD_WIDTH; x += 170) ctx.fillRect(x, 0, 85, WORLD_HEIGHT);
  for (let i = 0; i < 5200; i++) {
    ctx.fillStyle = random() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,120,0.05)';
    ctx.fillRect(random() * WORLD_WIDTH, random() * WORLD_HEIGHT, 3, 3);
  }
  // Sandy infield patches for a coastal feel.
  ctx.fillStyle = 'rgba(214, 188, 130, 0.5)';
  for (const [px, py, rx, ry] of [[1250, 950, 330, 210], [760, 1180, 170, 110], [1880, 1050, 150, 240]]) {
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const edgePoint = (i, side) => {
    const p = pts[((i % n) + n) % n];
    const nx = Math.cos(p.angle + Math.PI / 2);
    const ny = Math.sin(p.angle + Math.PI / 2);
    return { x: p.x + nx * ROAD_HALF_WIDTH * side, y: p.y + ny * ROAD_HALF_WIDTH * side };
  };

  // Asphalt ribbon.
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const e = edgePoint(i, 1);
    if (i === 0) ctx.moveTo(e.x, e.y); else ctx.lineTo(e.x, e.y);
  }
  for (let i = n; i >= 0; i--) {
    const e = edgePoint(i, -1);
    ctx.lineTo(e.x, e.y);
  }
  ctx.closePath();
  ctx.fillStyle = '#3c3f45';
  ctx.fill();

  // Worn darker racing line sheen down the middle.
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n];
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(0,0,0,0.13)';
  ctx.lineWidth = ROAD_HALF_WIDTH * 1.15;
  ctx.stroke();

  // Kerbs: alternating red/white blocks on both edges.
  const KERB_STEP = 5;
  for (let i = 0; i < n; i += KERB_STEP) {
    ctx.strokeStyle = (i / KERB_STEP) % 2 === 0 ? '#d23b2e' : '#f2f2f2';
    ctx.lineWidth = 9;
    for (const side of [1, -1]) {
      const a = edgePoint(i, side * 1.04);
      const b = edgePoint(i + KERB_STEP, side * 1.04);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  // Clean white edge lines just inside the kerbs.
  for (const side of [1, -1]) {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const e = edgePoint(i, side * 0.97);
      if (i === 0) ctx.moveTo(e.x, e.y); else ctx.lineTo(e.x, e.y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Checkered start/finish line across the road at sample 0.
  const start = pts[0];
  const nx = Math.cos(start.angle + Math.PI / 2);
  const ny = Math.sin(start.angle + Math.PI / 2);
  const tx = Math.cos(start.angle);
  const ty = Math.sin(start.angle);
  const COLS = 10;
  const ROWS = 3;
  const cellW = (ROAD_HALF_WIDTH * 2) / COLS;
  const cellD = 11;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#f7f7f7';
      const baseX = start.x + nx * (-ROAD_HALF_WIDTH + c * cellW) + tx * (-cellD * (ROWS / 2) + r * cellD);
      const baseY = start.y + ny * (-ROAD_HALF_WIDTH + c * cellW) + ty * (-cellD * (ROWS / 2) + r * cellD);
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.lineTo(baseX + nx * cellW, baseY + ny * cellW);
      ctx.lineTo(baseX + nx * cellW + tx * cellD, baseY + ny * cellW + ty * cellD);
      ctx.lineTo(baseX + tx * cellD, baseY + ty * cellD);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Start gantry posts.
  ctx.fillStyle = '#20406e';
  for (const side of [1, -1]) {
    const gx = start.x + nx * ROAD_HALF_WIDTH * 1.25 * side;
    const gy = start.y + ny * ROAD_HALF_WIDTH * 1.25 * side;
    ctx.beginPath();
    ctx.arc(gx, gy, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vegetation on top of the grass (never on the road by construction).
  for (const bush of track.decorations.bushes) {
    ctx.fillStyle = '#256b2d';
    ctx.beginPath();
    ctx.arc(bush.x, bush.y, bush.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f8f3e';
    ctx.beginPath();
    ctx.arc(bush.x - bush.r * 0.3, bush.y - bush.r * 0.3, bush.r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const palm of track.decorations.palms) drawPalmTree(ctx, palm.x, palm.y, palm.scale, random);

  return canvas;
}

// Grid slots behind the start line: two columns, staggered rows.
export function buildStartGrid(track) {
  const pts = track.centerline;
  const n = pts.length;
  const slots = [];
  for (let i = 0; i < 4; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const back = 5 + row * 9;
    const index = ((0 - back) % n + n) % n;
    const p = pts[index];
    const nx = Math.cos(p.angle + Math.PI / 2);
    const ny = Math.sin(p.angle + Math.PI / 2);
    const lateral = (col === 0 ? -1 : 1) * ROAD_HALF_WIDTH * 0.45;
    slots.push({ x: p.x + nx * lateral, y: p.y + ny * lateral, angle: p.angle, index });
  }
  return slots;
}

export function buildTrack() {
  const { points, totalLength } = sampleCenterline();
  computeCurvature(points);
  const track = {
    centerline: points,
    totalLength,
    roadHalfWidth: ROAD_HALF_WIDTH,
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    decorations: null,
    canvas: null,
  };
  track.decorations = placeDecorations(track);
  track.canvas = renderTrackCanvas(track);
  return track;
}
