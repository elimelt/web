// One prompt moved from the server that reads it to the server that answers.
// Every layer takes the same time to compute and has the same bytes to send.
// The wire carries one layer at a time.

export interface Move {
  /** Milliseconds the prompt takes to read. */
  prefill: number;
  /** Bytes of K,V, all layers. */
  bytes: number;
  layers: number;
}

/** Qwen3-8B, 32,768 tokens on eight H800s, from Mooncake's vLLM benchmark: 749.62 ms to the first token, 31.65 of them the transfer. */
export const MEASURED: Move = { prefill: 749.62 - 31.65, bytes: 32768 * 36 * 2 * 8 * 128 * 2, layers: 36 };

/** Milliseconds all the bytes need on a wire of `speed` GB/s. */
export const onWire = (m: Move, speed: number): number => m.bytes / speed / 1e6;

/** GB/s at which reading makes K,V. */
export const production = (m: Move): number => m.bytes / m.prefill / 1e6;

/** Decimal gigabits per second. */
export const gigabits = (speed: number): number => speed * 8;

/** Milliseconds from the end of reading to the last byte. */
export function wait(m: Move, speed: number, byLayer: boolean): number {
  const wire = onWire(m, speed);
  if (!byLayer) return wire;
  return wire <= m.prefill ? wire / m.layers : wire - m.prefill + m.prefill / m.layers;
}

export type Span = [from: number, to: number];

/** When each layer is computed and when it is on the wire. */
export function schedule(m: Move, speed: number, byLayer: boolean): { compute: Span[]; send: Span[] } {
  const c = m.prefill / m.layers;
  const w = onWire(m, speed) / m.layers;
  const compute: Span[] = [];
  const send: Span[] = [];
  let free = byLayer ? 0 : m.prefill;
  for (let i = 0; i < m.layers; i++) {
    compute.push([i * c, (i + 1) * c]);
    const from = Math.max(free, byLayer ? (i + 1) * c : 0);
    free = from + w;
    send.push([from, free]);
  }
  return { compute, send };
}
