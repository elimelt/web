// The build-time entry for the seccomp filter figure: one system call run
// through Docker's default seccomp profile in a classic BPF interpreter, with
// the instructions it executes, whether the kernel's action cache skips the
// filter, and the per-call costs measured on Linux 6.18.

export const tag = "SeccompFilter";
export { render } from "./render";
