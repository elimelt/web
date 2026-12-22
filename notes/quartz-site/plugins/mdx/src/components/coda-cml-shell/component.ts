// The build-time entry for the Coda modify-log shell: the reader types file
// commands into a disconnected client, watches Venus's log optimizations
// cancel records, then ticks changes at the server and sees which surviving
// records reintegration flags as conflicts.

export const tag = "CodaCmlShell";
export { render } from "./render";
