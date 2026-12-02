// ai.js — computer drivers for the three opponent cars.
// Each driver steers by pure pursuit toward a look-ahead point on the
// centerline (offset to a personal racing lane), and manages speed from
// the curvature ahead: brake early for hairpins, flat out on straights.
// A gentle rubber-band keeps the field close for the whole race.

import { updateCar } from './car.js';

const DRIVER_PROFILES = [
  { topSpeed: 392, lookahead: 15, laneBias: -0.35, brakeAggression: 1.0 },
  { topSpeed: 378, lookahead: 13, laneBias: 0.30, brakeAggression: 1.12 },
  { topSpeed: 364, lookahead: 17, laneBias: 0.02, brakeAggression: 0.92 },
];

export function createDriver(car, profileIndex) {
  const profile = DRIVER_PROFILES[profileIndex % DRIVER_PROFILES.length];
  return {
    car,
    profile,
    laneOffset: profile.laneBias,
    update(dt, track, tracker, playerProgressGap) {
      const pts = track.centerline;
      const n = pts.length;
      const here = pts[tracker.hintIndex];

      // --- steering: pure pursuit of a point ahead on the racing lane ---
      const forwardSpeed = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
      const lookahead = profile.lookahead + Math.max(0, forwardSpeed) * 0.055;
      const targetIndex = Math.floor(tracker.hintIndex + lookahead) % n;
      const targetPoint = pts[targetIndex];
      const normalX = Math.cos(targetPoint.angle + Math.PI / 2);
      const normalY = Math.sin(targetPoint.angle + Math.PI / 2);
      const lane = this.laneOffset * track.roadHalfWidth * 0.72;
      const aimX = targetPoint.x + normalX * lane;
      const aimY = targetPoint.y + normalY * lane;
      let desired = Math.atan2(aimY - car.y, aimX - car.x) - car.angle;
      while (desired > Math.PI) desired -= Math.PI * 2;
      while (desired < -Math.PI) desired += Math.PI * 2;
      const steer = Math.max(-1, Math.min(1, desired * 2.4));

      // --- speed: the sharpest corner in the braking zone sets the target ---
      let sharpest = 0;
      const scanTo = Math.floor(10 + Math.max(0, forwardSpeed) * 0.16);
      for (let k = 4; k < scanTo; k += 3) {
        const c = pts[(tracker.hintIndex + k) % n].curvature;
        if (c > sharpest) sharpest = c;
      }
      const cornerFactor = Math.max(0.40, Math.min(1, 1.18 - sharpest * 1.45 * profile.brakeAggression));
      let speedCap = profile.topSpeed * cornerFactor;
      // Rubber-band: fall too far behind and gain a little, run away and lose a little.
      if (playerProgressGap > 900) speedCap *= 1.07;
      else if (playerProgressGap < -900) speedCap *= 0.93;

      let throttle;
      if (forwardSpeed < speedCap - 8) throttle = 1;
      else if (forwardSpeed > speedCap + 26) throttle = -1; // braking
      else throttle = 0.25; // feather the throttle near the cap

      // Off the road: aim back at the centerline and ease off.
      if (!tracker.onRoad) {
        throttle = Math.min(throttle, 0.55);
        const back = Math.atan2(here.y - car.y, here.x - car.x) - car.angle;
        let backClamped = back;
        while (backClamped > Math.PI) backClamped -= Math.PI * 2;
        while (backClamped < -Math.PI) backClamped += Math.PI * 2;
        return updateCar(car, dt, {
          throttle,
          steer: Math.max(-1, Math.min(1, backClamped * 2.4)),
          handbrake: false,
        }, false);
      }

      return updateCar(car, dt, { throttle, steer, handbrake: false }, true);
    },
  };
}
