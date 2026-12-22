// The build-time entry for the rollout replay, a static figure: every API write recorded while a Deployment
// was created and rolled out on a real cluster, in the lane of the component that made it, above the replayed
// state of each ReplicaSet and Pod on the same time axis.

export const tag = "RolloutReplay";
export { render } from "./render";
