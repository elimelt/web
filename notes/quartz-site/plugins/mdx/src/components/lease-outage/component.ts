// The build-time entry for the lease outage figure: the reader takes DHCP
// servers down on a 48-hour timeline and watches the client's T1 and T2
// timers renew, rebind or lose its address.

export const tag = "LeaseOutage";
export { render } from "./render";
