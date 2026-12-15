// The build-time entry for the openat access-path figure: the checks
// openat("/tmp/ap/d/f") passes through in Linux 6.18, and the errno.

export const tag = "AccessPath";
export { render } from "./render";
