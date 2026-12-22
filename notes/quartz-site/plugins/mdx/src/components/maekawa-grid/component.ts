// The build-time entry for Maekawa's quorum matrix: the reader ticks which
// voters each process asks, and the figure checks that every two quorums
// meet, counts messages, and searches for a deadlock of basic voting.

export const tag = "MaekawaGrid";
export { render } from "./render";
