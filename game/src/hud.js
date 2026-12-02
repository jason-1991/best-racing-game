// hud.js — everything drawn over the track view: edge panels for
// lap/position/times/speed, a minimap, the countdown, the title card
// and the finish results. Panels hug the screen edges so the road
// stays clear, as a real racing HUD should.

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8, 18, 12, 0.62)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
}

export function formatRaceTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.---';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(3).padStart(6, '0')}`;
}

function drawRacePanels(ctx, view) {
  const { player, race } = view;
  ctx.textBaseline = 'top';

  // Top-left: lap and position.
  panel(ctx, 14, 14, 168, 84);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${player.displayLap}/${race.totalLaps}`, 28, 24);
  ctx.font = 'bold 22px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#ffd94d';
  ctx.fillText(`POS ${player.position}/${race.carCount}`, 28, 60);

  // Top-right: lap times.
  panel(ctx, view.width - 252, 14, 238, 84);
  ctx.font = '16px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#cfe8d2';
  ctx.fillText(`TIME  ${formatRaceTime(player.currentLapTime)}`, view.width - 238, 24);
  ctx.fillText(`LAST  ${formatRaceTime(player.lastLapTime)}`, view.width - 238, 48);
  ctx.fillStyle = '#ffd94d';
  ctx.fillText(`BEST  ${formatRaceTime(player.bestLapTime)}`, view.width - 238, 72);

  // Bottom-right: speed readout.
  panel(ctx, view.width - 196, view.height - 96, 182, 82);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px "Segoe UI", Arial, sans-serif';
  ctx.fillText(`${Math.round(player.speedKmh)}`, view.width - 66, view.height - 88);
  ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#cfe8d2';
  ctx.fillText('km/h', view.width - 24, view.height - 62);
  ctx.textAlign = 'left';
}

function drawMinimap(ctx, view) {
  const { track, cars, playerCar } = view;
  const mapW = 196;
  const mapH = Math.round(mapW * track.worldHeight / track.worldWidth);
  const x0 = 14;
  const y0 = view.height - mapH - 14;
  panel(ctx, x0, y0, mapW, mapH);
  const scale = (mapW - 16) / track.worldWidth;
  const ox = x0 + 8;
  const oy = y0 + (mapH - track.worldHeight * scale) / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  const pts = track.centerline;
  for (let i = 0; i <= pts.length; i += 4) {
    const p = pts[i % pts.length];
    const mx = ox + p.x * scale;
    const my = oy + p.y * scale;
    if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.closePath();
  ctx.stroke();
  for (const car of cars) {
    const mx = ox + car.x * scale;
    const my = oy + car.y * scale;
    ctx.fillStyle = car.bodyColor;
    ctx.beginPath();
    ctx.arc(mx, my, car === playerCar ? 4.4 : 3.4, 0, Math.PI * 2);
    ctx.fill();
    if (car === playerCar) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
}

function drawCenterMessage(ctx, view, bigText, smallText) {
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, view.height * 0.30, view.width, 168);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 74px "Segoe UI", Arial, sans-serif';
  ctx.fillText(bigText, view.width / 2, view.height * 0.30 + 26);
  if (smallText) {
    ctx.font = '20px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(smallText, view.width / 2, view.height * 0.30 + 118);
  }
  ctx.textAlign = 'left';
}

function drawTitleCard(ctx, view) {
  ctx.fillStyle = 'rgba(6, 20, 10, 0.55)';
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 64px "Segoe UI", Arial, sans-serif';
  ctx.fillText('PALM CIRCUIT GP', view.width / 2, 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = '22px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Top-down grand prix racing under the palms', view.width / 2, 228);
  ctx.font = '19px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#d7f0da';
  ctx.fillText('Drive: WASD or Arrow Keys      Handbrake: Space      Restart: R', view.width / 2, 320);
  ctx.fillText('3 laps against 3 rival drivers. Stay off the grass — it bites.', view.width / 2, 352);
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 26px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Press any key or click to race', view.width / 2, 430);
  ctx.textAlign = 'left';
}

function drawResultsPanel(ctx, view) {
  const w = 430;
  const h = 96 + view.standings.length * 40;
  const x = (view.width - w) / 2;
  const y = (view.height - h) / 2;
  ctx.fillStyle = 'rgba(8, 18, 12, 0.88)';
  ctx.strokeStyle = '#ffd94d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 34px "Segoe UI", Arial, sans-serif';
  ctx.fillText('FINISH', view.width / 2, y + 18);
  ctx.font = '19px "Segoe UI", Arial, sans-serif';
  view.standings.forEach((row, i) => {
    const ry = y + 68 + i * 40;
    ctx.fillStyle = row.isPlayer ? '#ffd94d' : '#e8f2e9';
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}.  ${row.name}`, x + 30, ry);
    ctx.textAlign = 'right';
    ctx.fillText(row.totalTime !== null ? formatRaceTime(row.totalTime) : 'on track…', x + w - 30, ry);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '18px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Press R to race again', view.width / 2, y + h - 34);
  ctx.textAlign = 'left';
}

export function drawHud(ctx, view) {
  if (view.phase === 'title') {
    drawTitleCard(ctx, view);
    return;
  }
  drawRacePanels(ctx, view);
  drawMinimap(ctx, view);
  if (view.toast) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 30px "Segoe UI", Arial, sans-serif';
    ctx.fillText(view.toast, view.width / 2, 118);
    ctx.textAlign = 'left';
  }
  if (view.phase === 'countdown') {
    drawCenterMessage(ctx, view, view.countdownText, 'Get ready…');
  } else if (view.phase === 'finished') {
    drawResultsPanel(ctx, view);
  }
}
