// Which events reach a consumer that sleeps between reads. Follows
// bpf_ringbuf_commit() in kernel/bpf/ringbuf.c: a commit wakes the consumer if
// it is forced to, or if the consumer's position is at that very record and the
// call isn't told to stay quiet. Discarded records follow the same rule and are
// skipped by the reader. The consumer here reads everything at once when woken.
// The test compares it with a recording of the kernel and libbpf.

export type Flag = "0" | "n" | "f";
export const FLAGS: Flag[] = ["0", "n", "f"];

export interface Sent {
  /** The program changed its mind: bpf_ringbuf_discard(). */
  discard: boolean;
  flag: Flag;
}

/** One stretch of records: read in one go, or still waiting at the end. */
export interface Stretch {
  from: number;
  to: number;
  /** Records in it that hold an event. */
  events: number;
  read: boolean;
}

export interface Outcome {
  /** After each record, how many the consumer has passed. */
  passed: number[];
  stretches: Stretch[];
  wakes: number;
  delivered: number;
  waiting: number;
}

export function run(sent: Sent[]): Outcome {
  const passed: number[] = [];
  const stretches: Stretch[] = [];
  const events = (from: number, to: number) => sent.slice(from, to).filter((s) => !s.discard).length;
  let consumer = 0;
  sent.forEach((s, i) => {
    if (s.flag === "f" || (s.flag === "0" && consumer === i)) {
      stretches.push({ from: consumer, to: i + 1, events: events(consumer, i + 1), read: true });
      consumer = i + 1;
    }
    passed.push(consumer);
  });
  const wakes = stretches.length;
  if (consumer < sent.length) stretches.push({ from: consumer, to: sent.length, events: events(consumer, sent.length), read: false });
  return { passed, stretches, wakes, delivered: events(0, consumer), waiting: events(consumer, sent.length) };
}

/** Records 4 and 9 of 12 are discarded. */
export const DISCARDED = [3, 8];
export const scene = (flags: string): Sent[] => Array.from({ length: 12 }, (_, i) => ({ discard: DISCARDED.includes(i), flag: FLAGS.find((f) => f === flags[i]) ?? "0" }));
export const next = (f: Flag): Flag => FLAGS[(FLAGS.indexOf(f) + 1) % 3];
