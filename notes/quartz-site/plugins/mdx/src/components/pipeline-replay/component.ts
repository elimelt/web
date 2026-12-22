// The build-time entry for the pipeline replay figure, a static figure:
// recorded per-rank timelines of eight torch.distributed.pipelining schedules
// on 4 CPU ranks beside their equal-cost replays.

export const tag = "PipelineReplay";
export { render } from "./render";
