// The build-time entry for the EEVDF figure: two CPU-bound tasks and a
// periodic probe on one CPU under the Linux 6.18 pick rules, with the probe's
// requested slice and work as controls, checked against kernel measurements.

export const tag = "EevdfQueue";
export { render } from "./render";
