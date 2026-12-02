// audio.js — tiny WebAudio bleeps generated in code (no audio files).
// The context is created lazily on the first user gesture, as browsers
// require; every call is a safe no-op until then.

let audioContext = null;

export function unlockAudio() {
  if (audioContext) {
    if (audioContext.state === 'suspended') audioContext.resume();
    return;
  }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;
  try {
    audioContext = new Ctor();
  } catch {
    audioContext = null;
  }
}

function playTone(frequency, durationSeconds, type = 'square', volume = 0.05, when = 0) {
  if (!audioContext) return;
  const start = audioContext.currentTime + when;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSeconds);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(start);
  oscillator.stop(start + durationSeconds + 0.02);
}

export function playCountdownBeep(final) {
  playTone(final ? 880 : 440, final ? 0.34 : 0.14, 'square', 0.055);
}

export function playLapChime() {
  playTone(660, 0.1, 'triangle', 0.05);
  playTone(990, 0.16, 'triangle', 0.05, 0.09);
}

export function playFinishFanfare() {
  const notes = [523, 659, 784, 1047];
  notes.forEach((note, i) => playTone(note, 0.22, 'triangle', 0.06, i * 0.13));
}

export function playBump() {
  playTone(90, 0.12, 'sawtooth', 0.045);
}
