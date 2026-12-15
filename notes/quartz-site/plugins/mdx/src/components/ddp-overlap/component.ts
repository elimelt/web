// The build-time entry for the DDP overlap figure: a replay of recorded
// DistributedDataParallel backward passes (gradient-ready times and bucket
// AllReduces) for several bucket sizes.

export const tag = "DdpOverlap";
export { render } from "./render";
