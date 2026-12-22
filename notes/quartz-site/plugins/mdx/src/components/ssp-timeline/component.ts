// The build-time entry for the SSP timeline: simulated parameter-server
// workers under BSP, stale synchronous parallel or asynchronous updates, with
// slow iterations, slow workers and the bound set by the reader.

export const tag = "SspTimeline";
export { render } from "./render";
