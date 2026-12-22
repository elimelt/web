// The build-time entry for the dispatch figure: the reader sends each
// arriving job to one of several FCFS servers, and the figure compares the
// result with fixed dispatch policies on the same jobs.

export const tag = "QueueDispatch";
export { render } from "./render";
