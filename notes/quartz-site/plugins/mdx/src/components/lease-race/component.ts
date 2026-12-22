// The build-time entry for the lease race: the reader schedules three readers
// and a writer against a look-aside cache under three protocols at once.

export const tag = "LeaseRace";
export { render } from "./render";
