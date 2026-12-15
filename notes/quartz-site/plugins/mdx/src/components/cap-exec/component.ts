// The build-time entry for the execve capability figure: a process's
// capability sets and uids before execve, the file's capabilities, and what
// Linux 6.18 computes for the new program.

export const tag = "CapExec";
export { render } from "./render";
