// The build-time entry for the replicated-set figure: three replicas, each
// with add and remove controls, merged pairwise by the reader, showing the
// same operations under union, 2P-set, LWW-element-set and OR-set.

export const tag = "SetCrdtMerge";
export { render } from "./render";
