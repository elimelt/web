// The build-time entry for the ring-attention stepper: ring attention on N
// simulated ranks, stepped through the online-softmax recurrence on seeded
// random Q, K and V, with per-rank work for contiguous, zigzag and striped
// token layouts.

export const tag = "RingAttention";
export { render } from "./render";
