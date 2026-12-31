// The audio thread's side: runs the engine, block after block.
import { Engine, type Part, type SynthEvent } from './engine.js';

declare const sampleRate: number;
declare const currentTime: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: unknown): void;

export type Order =
  | { play: SynthEvent[] }
  | { forget: number }
  | { fade: number; seconds: number }
  | { motion: number }
  | { silence: Part; silent: boolean };

// How often to tell the page what sounds: about thirty times a second.
const EVERY = Math.round(sampleRate / 30 / 128);

class Instrument extends AudioWorkletProcessor {
  private engine = new Engine(sampleRate);
  private blocks = 0;
  private spare = new Float32Array(128);
  private quiet = false;

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<Order>) => {
      if ('play' in data) this.engine.play(data.play);
      else if ('forget' in data) this.engine.forget(data.forget);
      else if ('fade' in data) this.engine.fade(data.fade, data.seconds);
      else if ('motion' in data) this.engine.motion = data.motion;
      else this.engine.silence(data.silence, data.silent);
    };
  }

  process(_inputs: Float32Array[][], [output]: Float32Array[][]) {
    const left = output[0];
    this.engine.render(left, output[1] ?? this.spare, currentTime, left.length);
    if (++this.blocks >= EVERY) {
      this.blocks = 0;
      const sounding = this.engine.list();
      // One empty list says that it has gone quiet; after that there is nothing to say.
      if (sounding.length || !this.quiet) this.port.postMessage({ at: currentTime, sounding });
      this.quiet = !sounding.length;
    }
    return true;
  }
}

registerProcessor('instrument', Instrument);
