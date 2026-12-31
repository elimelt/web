import type { Sounding, SynthEvent } from './synth/engine.js';
import type { Order } from './synth/worklet.js';
import workletUrl from './synth/worklet.ts?worker&url';

/** The page's side of the instrument. Nothing is loaded or made until `start`. */
export class Audio {
  private context: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private ready: Promise<void> | null = null;
  private waiting: Order[] = [];
  onSounding: (at: number, sounding: Sounding) => void = () => {};

  /** Call from a press: browsers only let a page make sound after one. */
  start(): Promise<void> {
    if (!this.context) {
      // An iPhone with its ringer off would otherwise stay silent, as if for a game.
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
      this.context = new AudioContext({ latencyHint: 'interactive' });
    }
    const { context } = this;
    if (context.state !== 'running') void context.resume();
    this.ready ??= context.audioWorklet.addModule(workletUrl).then(() => {
      this.node = new AudioWorkletNode(context, 'instrument', { numberOfInputs: 0, outputChannelCount: [2] });
      this.node.port.onmessage = ({ data }) => this.onSounding(data.at, data.sounding);
      this.node.connect(context.destination);
      for (const order of this.waiting) this.node.port.postMessage(order);
      this.waiting = [];
    });
    this.ready.catch(() => { this.ready = null; });
    return this.ready;
  }

  /** The clock that events are placed on. */
  get now() { return this.context?.currentTime ?? 0; }
  get running() { return this.context?.state === 'running'; }
  /** From the clock to the ear. */
  get delay() { return this.context?.outputLatency || this.context?.baseLatency || 0; }

  /** After a phone call, or a while in the background, the sound has to be woken. */
  wake() { if (this.context && this.context.state !== 'running') void this.context.resume(); }

  tell(order: Order) {
    if (this.node) this.node.port.postMessage(order);
    else this.waiting.push(order);
  }

  play(events: SynthEvent[]) { if (events.length) this.tell({ play: events }); }
}
