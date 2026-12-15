// The build-time entry for the BPF ring buffer figure: records reserved,
// committed, discarded and consumed in a small data area, with the producer,
// pending and consumer positions and the wakeups each commit sends.

export const tag = "RingbufStepper";
export { render } from "./render";
