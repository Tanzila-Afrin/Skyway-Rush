// All sound is generated here with the Web Audio API. No audio files are loaded.
// Every sound goes through one master volume, which the on/off button controls.

const SOUND_KEY = 'hover-highway-sound';
const MASTER_VOLUME = 0.5;

class Sound {
  constructor() {
    this.on = Sound.loadChoice();
    this.context = null;
  }

  static loadChoice() {
    try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch { return true; }
  }

  // Browsers only allow sound after a click or key press, so this is called
  // when a run starts, not when the page loads.
  unlock() {
    if (!this.context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      this.context = new AudioContextClass();
      this.build();
    }
    if (!document.hidden) this.context.resume();
  }

  setOn(value) {
    this.on = value;
    try { localStorage.setItem(SOUND_KEY, value ? 'on' : 'off'); } catch { /* storage blocked */ }
    if (this.context) this.glide(this.master.gain, value ? MASTER_VOLUME : 0, 0.02);
  }

  // Stop everything while the tab is hidden, because the game loop stops too.
  setHidden(hidden) {
    if (!this.context) return;
    if (hidden) this.context.suspend();
    else this.context.resume();
  }

  // Move a value smoothly; sudden jumps would be heard as clicks.
  glide(param, value, time = 0.08) {
    param.setTargetAtTime(value, this.context.currentTime, time);
  }

  build() {
    const { context } = this;
    this.master = context.createGain();
    this.master.gain.value = this.on ? MASTER_VOLUME : 0;
    const limiter = context.createDynamicsCompressor();
    this.master.connect(limiter).connect(context.destination);

    // One second of random samples, reused for wind and explosions.
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    // Engine: three slightly different tones, softened by a low-pass filter.
    this.engineVolume = context.createGain();
    this.engineVolume.gain.value = 0;
    this.engineFilter = context.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.connect(this.engineVolume).connect(this.master);
    this.engineTones = [[1, 'sawtooth'], [1.008, 'sawtooth'], [0.5, 'triangle']].map(([ratio, type]) => {
      const tone = context.createOscillator();
      tone.type = type;
      tone.connect(this.engineFilter);
      tone.start();
      return { tone, ratio };
    });

    // Wind: looping noise through a band-pass filter.
    const wind = context.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    this.windFilter = context.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.Q.value = 0.6;
    this.windVolume = context.createGain();
    this.windVolume.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windVolume).connect(this.master);
    wind.start();
  }

  // Called every frame: pitch and wind follow the speed of the craft.
  update(game, paused) {
    if (!this.context) return;
    const running = !paused && (game.state === 'playing' || game.state === 'falling');
    const speed = clamp(game.speed / 84, 0, 1);
    const boost = game.boosting ? 1 : 0;
    const pitch = 48 + speed * 70 + boost * 14 - Math.min(game.drop, 20) * 1.5;
    for (const { tone, ratio } of this.engineTones) this.glide(tone.frequency, pitch * ratio);
    this.glide(this.engineFilter.frequency, 220 + speed * 700 + boost * 700);
    this.glide(this.engineVolume.gain, running ? 0.2 + boost * 0.08 : 0);
    this.glide(this.windFilter.frequency, 400 + speed * 1100 + boost * 600);
    this.glide(this.windVolume.gain, running ? 0.02 + speed * 0.16 + boost * 0.14 : 0);
  }

  play(name) {
    if (!this.context) return;
    if (name === 'orb') {
      this.note(880, 880, 0.12, 0.2, 'sine');
      this.note(1320, 1320, 0.25, 0.2, 'sine', 0.07);
    } else if (name === 'crash') {
      this.explosion();
      this.note(150, 35, 0.6, 0.7, 'triangle');
    } else if (name === 'fall') {
      this.note(520, 70, 1.1, 0.25, 'triangle');
    }
  }

  // One note that slides between two pitches and fades out.
  note(from, to, length, volume, type, delay = 0) {
    const { context } = this;
    const start = context.currentTime + delay, end = start + length;
    const tone = context.createOscillator(), fade = context.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, end);
    fade.gain.setValueAtTime(0, start);
    fade.gain.linearRampToValueAtTime(volume, start + 0.008);
    fade.gain.exponentialRampToValueAtTime(0.001, end);
    tone.connect(fade).connect(this.master);
    tone.start(start);
    tone.stop(end);
  }

  // Noise whose filter closes quickly: a bright bang that turns into a rumble.
  explosion() {
    const { context } = this;
    const start = context.currentTime, end = start + 0.9;
    const burst = context.createBufferSource();
    burst.buffer = this.noise;
    const filter = context.createBiquadFilter(), fade = context.createGain();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4000, start);
    filter.frequency.exponentialRampToValueAtTime(120, end);
    fade.gain.setValueAtTime(0.8, start);
    fade.gain.exponentialRampToValueAtTime(0.001, end);
    burst.connect(filter).connect(fade).connect(this.master);
    burst.start(start);
    burst.stop(end);
  }
}
