// The build-time entry for the FSDP2 replay: one recorded training step of
// fully_shard on four gloo processes, stepped event by event for each
// reshard_after_forward and prefetch setting.

export const tag = "FsdpReplay";
export { render } from "./render";
