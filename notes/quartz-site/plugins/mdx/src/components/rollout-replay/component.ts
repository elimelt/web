// The build-time entry for the rollout replay: every API write recorded while a Deployment was created and
// rolled out on a real cluster, stepped one write at a time with the component that made it.

export const tag = "RolloutReplay";
export { render } from "./render";
