// input.js — keyboard state for driving and race control keys.
// Arrows and WASD both drive; Space is the handbrake; R restarts the race;
// Enter/click also serves as the "start audio + begin" gesture elsewhere.

const keysDown = new Set();
let restartRequested = false;
let gestureSeen = false;

export function installInput() {
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (event.code === 'KeyR' && !event.repeat) restartRequested = true;
    gestureSeen = true;
    keysDown.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    keysDown.delete(event.code);
  });
  window.addEventListener('pointerdown', () => { gestureSeen = true; });
  window.addEventListener('blur', () => keysDown.clear());
}

// Returns a fresh control snapshot for the player car each frame.
export function readPlayerInput() {
  const up = keysDown.has('ArrowUp') || keysDown.has('KeyW');
  const down = keysDown.has('ArrowDown') || keysDown.has('KeyS');
  const left = keysDown.has('ArrowLeft') || keysDown.has('KeyA');
  const right = keysDown.has('ArrowRight') || keysDown.has('KeyD');
  return {
    throttle: (up ? 1 : 0) + (down ? -1 : 0),
    steer: (right ? 1 : 0) + (left ? -1 : 0),
    handbrake: keysDown.has('Space'),
  };
}

export function consumeRestartRequest() {
  const was = restartRequested;
  restartRequested = false;
  return was;
}

export function hasSeenGesture() {
  return gestureSeen;
}
