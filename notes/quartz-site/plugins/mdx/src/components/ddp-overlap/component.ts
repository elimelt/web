// The build-time entry for the DDP overlap figure, a static figure: recorded
// DistributedDataParallel backward passes (gradient-ready times and bucket
// AllReduces) for seven bucket sizes on one time axis.

export const tag = "DdpOverlap";
export { render } from "./render";
