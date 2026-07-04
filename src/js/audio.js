// ============================================================
// AUDIO — tiny Web Audio sound-effects engine (no asset files).
// Every cue is synthesised from oscillators, so there is nothing
// to download and nothing to license. Safe no-op until the audio
// context has been unlocked by a user gesture (browser policy).
// ============================================================

export class SoundEngine {
  constructor() {
    this.context = null;
    this.muted = false;
  }

  /** Create/resume the AudioContext. Call from a user gesture (e.g. a click). */
  unlock() {
    if (!this.context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      this.context = new AudioContextClass();
    }
    if (this.context.state === 'suspended') this.context.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  /** Play a single enveloped tone. All cues are built from this. */
  _tone(frequency, { start = 0, duration = 0.15, type = 'sine', gain = 0.15 } = {}) {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime + start;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(gain, now + 0.01); // quick attack
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration); // smooth decay
    oscillator.connect(envelope).connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  /** A frequency sweep — used for the "push/launch" whoosh. */
  _sweep(fromFreq, toFreq, { duration = 0.25, type = 'sawtooth', gain = 0.12 } = {}) {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(fromFreq, now);
    oscillator.frequency.exponentialRampToValueAtTime(toFreq, now + duration);
    envelope.gain.setValueAtTime(gain, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope).connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  // --- named cues -----------------------------------------------------

  click() {
    this._tone(660, { duration: 0.06, type: 'triangle', gain: 0.08 });
  }

  push() {
    this._sweep(220, 520, { duration: 0.22, type: 'sawtooth', gain: 0.1 });
  }

  correct() {
    this._tone(660, { duration: 0.12, type: 'sine', gain: 0.14 });
    this._tone(880, { start: 0.1, duration: 0.16, type: 'sine', gain: 0.14 });
  }

  wrong() {
    this._tone(160, { duration: 0.22, type: 'square', gain: 0.09 });
  }

  reveal() {
    this._tone(523.25, { duration: 0.5, type: 'sine', gain: 0.12 });
    this._tone(783.99, { start: 0.06, duration: 0.5, type: 'sine', gain: 0.08 });
  }

  win() {
    // A small rising arpeggio: C - E - G - C.
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      this._tone(freq, { start: i * 0.11, duration: 0.28, type: 'triangle', gain: 0.14 });
    });
  }

  lose() {
    this._tone(330, { duration: 0.18, type: 'sine', gain: 0.1 });
    this._tone(220, { start: 0.14, duration: 0.28, type: 'sine', gain: 0.1 });
  }
}

// A single shared engine for the whole app.
export const sound = new SoundEngine();
export default sound;
