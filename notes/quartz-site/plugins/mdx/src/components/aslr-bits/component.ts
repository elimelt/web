// The build-time entry for the ASLR bits figure: which address bits of each
// memory region changed over 20,000 runs on Linux 6.18, PIE and non-PIE, and
// what leaking one address reveals about the others.

export const tag = "AslrBits";
export { render } from "./render";
