
import { type Fly, FlyState } from "utils/desktopFly/fly";

const WINGBEAT_HZ = 215;
const SIZE_HZ = 164;
const EFFORT_HZ = 30;
const VOICE_GAIN = 0.07;
const MASTER_GAIN = 0.55;
const SMOOTH = 0.04;
const TONE_MIX = 0.55;
const NOISE_MIX = 0.45;
const HARMONIC_MIX = 0.7;
const AM_DEPTH = 0.45;
const NOISE_SECONDS = 2;

const AUDIO_CALIBRATION = {
  amDepth: AM_DEPTH,
  cutoffBase: 900,
  cutoffSpan: 700,
  effortHz: EFFORT_HZ,
  harmonicMix: HARMONIC_MIX,
  heightDrop: 0.25,
  masterGain: MASTER_GAIN,
  noiseCentreHz: 1500,
  noiseMix: NOISE_MIX,
  noiseQ: 0.8,
  sizeHz: SIZE_HZ,
  toneMix: TONE_MIX,
  toneQ: 0.9,
  voiceGain: VOICE_GAIN,
  wingbeatHz: WINGBEAT_HZ,
} as const;

type Voice = {
  am: GainNode;
  amDepth: GainNode;
  amOsc: OscillatorNode;
  gain: GainNode;
  harmonic: OscillatorNode;
  noiseFilter: BiquadFilterNode;
  noiseGain: GainNode;
  osc: OscillatorNode;
  panner: StereoPannerNode;
  toneFilter: BiquadFilterNode;
  toneGain: GainNode;
  tune: number;
};

export class FlyAudio {
  private ctx?: AudioContext;

  private master?: GainNode;

  private noise?: AudioBufferSourceNode;

  private readonly voices = new Map<Fly, Voice>();

  private readonly resumeOnGesture = (): void => {
    this.ctx?.resume().catch(() => {
      // empty
    });
  };

  public enable(): boolean {
    if (typeof window.AudioContext !== "function") return false;
    if (this.ctx) return true;

    const ctx = new AudioContext();

    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = MASTER_GAIN;
    this.master.connect(ctx.destination);

    const frames = Math.floor(ctx.sampleRate * NOISE_SECONDS);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const channel = buffer.getChannelData(0);

    for (let i = 0; i < frames; i += 1) channel[i] = Math.random() * 2 - 1;

    this.noise = ctx.createBufferSource();
    this.noise.buffer = buffer;
    this.noise.loop = true;
    this.noise.start();

    if (ctx.state === "suspended") {
      this.resumeOnGesture();
      window.addEventListener("pointerdown", this.resumeOnGesture, {
        once: true,
        passive: true,
      });
      window.addEventListener("keydown", this.resumeOnGesture, {
        once: true,
        passive: true,
      });
    }

    return true;
  }

  public disable(): void {
    window.removeEventListener("pointerdown", this.resumeOnGesture);
    window.removeEventListener("keydown", this.resumeOnGesture);
    this.voices.forEach((voice) => this.stopVoice(voice));
    this.voices.clear();
    try {
      this.noise?.stop();
    } catch {
      // empty
    }
    this.noise = undefined;
    this.ctx?.close().catch(() => {
      // empty
    });
    this.ctx = undefined;
    this.master = undefined;
  }

  public get enabled(): boolean {
    return this.ctx !== undefined;
  }

  private stopVoice(voice: Voice): void {
    [voice.osc, voice.amOsc, voice.harmonic].forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // empty
      }
    });
  }

  private voiceFor(fly: Fly): undefined | Voice {
    const { ctx, master, noise } = this;

    if (!ctx || !master || !noise) return undefined;

    let voice = this.voices.get(fly);

    if (!voice) {
      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const harmonicGain = ctx.createGain();
      const toneFilter = ctx.createBiquadFilter();
      const toneGain = ctx.createGain();
      const noiseFilter = ctx.createBiquadFilter();
      const noiseGain = ctx.createGain();
      const am = ctx.createGain();
      const amOsc = ctx.createOscillator();
      const amDepth = ctx.createGain();
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();
      const tune = (fly.phenotype.size - 0.86) * SIZE_HZ;

      osc.type = "sawtooth";
      osc.frequency.value = WINGBEAT_HZ + tune;
      harmonic.type = "sine";
      harmonic.frequency.value = (WINGBEAT_HZ + tune) * 2;
      harmonicGain.gain.value = HARMONIC_MIX;
      toneFilter.type = "lowpass";
      toneFilter.frequency.value = AUDIO_CALIBRATION.cutoffBase + 350;
      toneFilter.Q.value = AUDIO_CALIBRATION.toneQ;
      toneGain.gain.value = TONE_MIX;

      noiseFilter.type = "bandpass";
      noiseFilter.frequency.value = AUDIO_CALIBRATION.noiseCentreHz;
      noiseFilter.Q.value = AUDIO_CALIBRATION.noiseQ;
      noiseGain.gain.value = NOISE_MIX;

      amOsc.type = "sine";
      amOsc.frequency.value = WINGBEAT_HZ + tune;
      amDepth.gain.value = AM_DEPTH;
      am.gain.value = 1 - AM_DEPTH;
      amOsc.connect(amDepth);
      amDepth.connect(am.gain);

      osc.connect(toneFilter);
      harmonic.connect(harmonicGain);
      harmonicGain.connect(toneFilter);
      toneFilter.connect(toneGain);
      toneGain.connect(am);
      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(am);
      am.connect(gain);
      gain.connect(panner);
      panner.connect(master);
      gain.gain.value = 0;
      osc.start();
      harmonic.start();
      amOsc.start();

      voice = {
        am,
        amDepth,
        amOsc,
        gain,
        harmonic,
        noiseFilter,
        noiseGain,
        osc,
        panner,
        toneFilter,
        toneGain,
        tune,
      };
      this.voices.set(fly, voice);
    }

    return voice;
  }

  public update(flies: readonly Fly[], sceneWidth: number): void {
    if (!this.ctx || !this.master) return;

    const now = this.ctx.currentTime;
    const alive = new Set<Fly>();

    flies.forEach((fly) => {
      const airborne = fly.state === FlyState.Flying;
      const caught = fly.state === FlyState.Caught;

      if (!airborne && !caught) return;

      const voice = this.voiceFor(fly);

      if (!voice) return;
      alive.add(fly);

      const wander = Math.sin(fly.time * 3.1) * 2.5;
      const freq =
        WINGBEAT_HZ +
        voice.tune +
        EFFORT_HZ * (fly.effortCurrent - 0.25) +
        wander;

      let level = VOICE_GAIN * (0.35 + 0.65 * fly.effortCurrent);

      if (caught) {
        const burst =
          0.5 + 0.5 * Math.sin(fly.time * 27) * Math.sin(fly.time * 8.3);

        level = VOICE_GAIN * (0.6 + 0.9 * fly.struggle) * burst;
      } else {
        level *=
          1 - AUDIO_CALIBRATION.heightDrop * Math.min(Math.max(fly.alt, 0), 1);
      }

      voice.osc.frequency.setTargetAtTime(freq, now, SMOOTH);
      voice.harmonic.frequency.setTargetAtTime(freq * 2, now, SMOOTH);
      voice.amOsc.frequency.setTargetAtTime(freq, now, SMOOTH);
      voice.toneFilter.frequency.setTargetAtTime(
        AUDIO_CALIBRATION.cutoffBase +
          AUDIO_CALIBRATION.cutoffSpan * fly.effortCurrent,
        now,
        SMOOTH
      );
      voice.gain.gain.setTargetAtTime(level, now, SMOOTH);
      voice.panner.pan.setTargetAtTime(
        Math.min(Math.max(fly.pos.x / (sceneWidth / 2 || 1), -1), 1),
        now,
        SMOOTH
      );
    });

    this.voices.forEach((voice, fly) => {
      if (!alive.has(fly)) {
        voice.gain.gain.setTargetAtTime(0, now, SMOOTH);
        if (voice.gain.gain.value < 0.001) {
          this.stopVoice(voice);
          this.voices.delete(fly);
        }
      }
    });
  }
}
