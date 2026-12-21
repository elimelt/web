// The build-time entry for the CFS bandwidth figure: when the threads of one
// CPU burst run and when they are throttled under a cgroup CPU limit.

export const tag = "CfsThrottle";
export { render } from "./render";
