// The build-time entry for the JIT explorer: three BPF programs, their
// instructions after the verifier's rewrites and the x86-64 code the kernel's
// JIT produced for them on Linux 6.18, aligned through the kernel's line info.

export const tag = "JitExplorer";
export { render } from "./render";
