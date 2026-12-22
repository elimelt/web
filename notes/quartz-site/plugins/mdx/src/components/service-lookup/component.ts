// The build-time entry for the Service lookup figure: the first packet of a new
// connection walked through kube-proxy's iptables rules and its nftables table,
// and the probability cascade that picks an endpoint in iptables mode.

export const tag = "ServiceLookup";
export { render } from "./render";
