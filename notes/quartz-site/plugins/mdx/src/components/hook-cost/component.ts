// The build-time entry for the per-event cost figure: measured time per
// event for BPF programs at different hooks and with different ways of
// sending events to user space, and the CPU share each adds at 100,000
// events per second.

export const tag = "HookCost";
export { render } from "./render";
