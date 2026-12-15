// The build-time entry for the openat sensor figure: a simulated timeline of
// the race between a syscall-entry tracepoint's copy of the path and the
// kernel's own copy, and the mismatches and failed reads measured on Linux
// 6.18.

export const tag = "SensorRace";
export { render } from "./render";
