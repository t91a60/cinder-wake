export type Mixer = {
  unlock: () => void;
  setMuted: (muted: boolean) => void;
  startBed: () => void;
  stopBed: () => void;
  shoot: () => void;
  hit: () => void;
  boom: () => void;
  hurt: () => void;
  pickup: () => void;
  shield: () => void;
  wave: () => void;
  over: () => void;
  close: () => void;
};

export function createMixer(initialMute: boolean): Mixer {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let sfx: GainNode | null = null;
  let music: GainNode | null = null;
  let noiseBuf: AudioBuffer | null = null;
  let muted = initialMute;
  let bed: { stop: () => void } | null = null;

  function build() {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctx({ latencyHint: "interactive" });
    master = ctx.createGain();
    sfx = ctx.createGain();
    music = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    sfx.gain.value = 0.8;
    music.gain.value = 0.45;
    sfx.connect(master);
    music.connect(master);
    master.connect(ctx.destination);
    const seconds = 1;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  function unlock() {
    if (!ctx) build();
    if (ctx && ctx.state === "suspended") void ctx.resume();
  }

  function setMuted(next: boolean) {
    muted = next;
    if (!ctx || !master) return;
    master.gain.setTargetAtTime(next ? 0 : 0.9, ctx.currentTime, 0.03);
  }

  function tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number) {
    if (!ctx || !sfx || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(48, slideTo), t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp);
    amp.connect(sfx);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      amp.disconnect();
    };
  }

  function noise(dur: number, gain: number, freq: number) {
    if (!ctx || !sfx || !noiseBuf || muted) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(freq, t);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(sfx);
    src.start(t);
    src.stop(t + dur);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      amp.disconnect();
    };
  }

  function startBed() {
    if (!ctx || !music || bed) return;
    const t = ctx.currentTime;
    const low = ctx.createOscillator();
    const high = ctx.createOscillator();
    const amp = ctx.createGain();
    low.type = "sine";
    high.type = "triangle";
    low.frequency.value = 55;
    high.frequency.value = 110;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(0.05, t + 0.4);
    low.connect(amp);
    high.connect(amp);
    amp.connect(music);
    low.start(t);
    high.start(t);
    const nodes = [low, high, amp];
    bed = {
      stop: () => {
        const now = ctx!.currentTime;
        amp.gain.cancelScheduledValues(now);
        amp.gain.setTargetAtTime(0.0001, now, 0.05);
        low.stop(now + 0.3);
        high.stop(now + 0.3);
        window.setTimeout(() => nodes.forEach((node) => node.disconnect()), 400);
        bed = null;
      },
    };
  }

  function stopBed() {
    bed?.stop();
  }

  return {
    unlock,
    setMuted,
    startBed,
    stopBed,
    shoot: () => {
      tone(640 + Math.random() * 40, 0.06, "triangle", 0.045, 220);
    },
    hit: () => noise(0.05, 0.08, 1400),
    boom: () => {
      noise(0.28, 0.16, 420);
      tone(180, 0.22, "sine", 0.06, 55);
    },
    hurt: () => {
      noise(0.18, 0.14, 300);
      tone(140, 0.28, "sawtooth", 0.04, 48);
    },
    pickup: () => {
      tone(660, 0.08, "sine", 0.06);
      tone(990, 0.12, "sine", 0.05);
    },
    shield: () => tone(520, 0.14, "sine", 0.07, 880),
    wave: () => {
      tone(330, 0.1, "triangle", 0.05);
      window.setTimeout(() => tone(440, 0.12, "triangle", 0.05), 90);
      window.setTimeout(() => tone(660, 0.16, "triangle", 0.05), 180);
    },
    over: () => tone(196, 0.4, "sine", 0.07, 70),
    close: () => {
      stopBed();
      void ctx?.close();
      ctx = null;
    },
  };
}
