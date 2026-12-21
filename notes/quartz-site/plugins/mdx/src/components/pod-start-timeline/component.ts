// The build-time entry for the pod lifecycle timeline: measured pods on a
// one-node Kubernetes v1.38 cluster, replayed phase by phase, from the create
// request to Running (preset "start") or from the process exit to the API
// showing the container terminated (preset "exit").

export const tag = "PodStartTimeline";
export { render } from "./render";
