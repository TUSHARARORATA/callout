/** Every sound is synthesized at runtime with Web Audio: no audio files, no licensing questions, works offline. */
export class Sfx {
  private ctx: AudioContext | null = null;
  enabled = true;

  private ac(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0, slideTo?: number) {
    const ctx = this.ac();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, gain: number, delay = 0, freq = 2400) {
    const ctx = this.ac();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t);
  }

  /** Radio "squelch" plus a two-note chirp: the sound of a teammate keying the mic. */
  call() {
    this.noise(0.06, 0.25);
    this.tone(1320, 0.06, 'square', 0.06, 0.05);
    this.tone(1760, 0.08, 'square', 0.06, 0.11);
  }
  rotate() {
    this.noise(0.05, 0.25);
    this.tone(880, 0.07, 'square', 0.07, 0.04);
    this.tone(660, 0.07, 'square', 0.07, 0.1);
    this.tone(1760, 0.1, 'square', 0.07, 0.16);
  }
  hit(streak: number) {
    const base = 520 * Math.pow(2, Math.min(streak, 12) / 12);
    this.tone(base, 0.12, 'triangle', 0.22);
    this.tone(base * 1.5, 0.1, 'sine', 0.08, 0.02);
  }
  friendly() {
    this.tone(160, 0.28, 'sawtooth', 0.16, 0, 90);
  }
  stale() {
    this.tone(240, 0.14, 'triangle', 0.18, 0, 150);
  }
  whiff() {
    this.noise(0.03, 0.06, 0, 5000);
  }
  phase() {
    this.tone(330, 0.45, 'sawtooth', 0.07, 0, 990);
  }
  beep(final = false) {
    this.tone(final ? 1320 : 660, final ? 0.3 : 0.12, 'square', 0.08);
  }
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.16, i * 0.09));
  }
  click() {
    this.tone(900, 0.04, 'square', 0.04);
  }

  /** Optional spoken callout using the browser's own voice (operator setting, off by default). */
  say(text: string, enabled: boolean) {
    if (!enabled || !this.enabled || typeof speechSynthesis === 'undefined') return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/,/g, ' ... ').toLowerCase());
    u.rate = 1.35;
    speechSynthesis.speak(u);
  }
}
