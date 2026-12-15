// The build-time entry for the classic BPF stepper: tcpdump's compiled filter
// for 'udp dst port 53' run one instruction at a time over packets that were
// sent through the loopback interface of a Linux 6.18 machine.

export const tag = "CbpfStepper";
export { render } from "./render";
