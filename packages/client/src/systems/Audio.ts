/**
 * 程序化 WebAudio 音效：不依赖外部音频文件，全部由振荡器与噪声合成。
 * 浏览器要求首次用户交互后才能发声，`unlock()` 会在任意点击/按键后调用。
 */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.6;

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      // 预生成一段白噪声，用于机炮/爆炸
      const length = Math.floor(this.ctx.sampleRate * 0.6);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  /** 需在用户交互回调中调用，恢复被浏览器挂起的音频上下文。 */
  unlock(): void {
    const ctx = this.ensure();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
  }

  /** 引擎声：连续振荡器，音高与音量随油门/速度变化；传 0 则静音。 */
  setEngine(speedRatio: number, running: boolean): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    if (!running) {
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      return;
    }
    if (!this.engineOsc) {
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 80;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc.start();
    }
    const ratio = Math.min(1, Math.max(0, speedRatio));
    this.engineOsc.frequency.setTargetAtTime(70 + ratio * 130, ctx.currentTime, 0.08);
    this.engineGain?.gain.setTargetAtTime(0.07 + ratio * 0.09, ctx.currentTime, 0.1);
  }

  /** 短促噪声 + 低频冲击：机炮、命中、爆炸等瞬时音效。 */
  private burst(duration: number, filterHz: number, peak: number, freqStart = 180, freqEnd = 60): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || !this.noiseBuffer || this.muted) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterHz;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(now);
    source.stop(now + duration);
    // 低频冲击波
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(peak, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(oscGain);
    oscGain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration);
  }

  private tone(freq: number, duration: number, peak: number, type: OscillatorType = 'sine', slideTo?: number): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration);
  }

  fire(): void {
    this.burst(0.07, 900, 0.22, 150, 70);
  }

  hit(): void {
    this.tone(880, 0.06, 0.18, 'square', 660);
  }

  kill(): void {
    this.burst(0.5, 1400, 0.45, 220, 40);
    this.tone(1320, 0.18, 0.12, 'triangle');
  }

  collision(): void {
    this.burst(0.2, 500, 0.3, 120, 50);
  }

  countdownTick(): void {
    this.tone(660, 0.08, 0.12, 'square');
  }

  go(): void {
    this.tone(990, 0.25, 0.16, 'triangle');
  }

  uiClick(): void {
    this.tone(520, 0.04, 0.08, 'square');
  }

  dispose(): void {
    try {
      this.engineOsc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
  }
}

export const audio = new AudioSystem();
