// The build-time entry for the socket timeline: a replay of syscalls and
// loopback TCP segments recorded on Linux, with the socket states and the
// accept queue derived from them.

export const tag = "SocketTimeline";
export { render } from "./render";
