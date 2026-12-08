// The build-time entry for the pipeline trace: a replay of the system calls
// dash made to run `ls /etc | wc -l`, recorded with strace on Linux.

export const tag = "PipelineTrace";
export { render } from "./render";
