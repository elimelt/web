// The build-time entry for the trap-frame figure: one x86-64 system call or
// page fault stepped from user mode into the kernel and back.

export const tag = "TrapFrame";
export { render } from "./render";
