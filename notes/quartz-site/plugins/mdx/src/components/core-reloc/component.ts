// The build-time entry for the CO-RE relocation figure: how libbpf rewrites
// the field offsets compiled into a BPF program for the BTF of the kernel it
// is loaded on, for Linux 6.18 and Ubuntu's 6.8 kernel.

export const tag = "CoreReloc";
export { render } from "./render";
