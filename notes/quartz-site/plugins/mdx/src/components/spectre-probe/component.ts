// The build-time entry for the Spectre variant 1 replay: recorded Flush+Reload
// timings and probe hits from leak.c for an unprotected bounds check, the
// check followed by LFENCE, and the check with index masking.

export const tag = "SpectreProbe";
export { render } from "./render";
