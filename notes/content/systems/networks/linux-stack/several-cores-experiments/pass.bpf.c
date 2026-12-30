// Lets every packet through. With an XDP program a veth device gets a polling
// thread even when it isn't asked to merge packets.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
SEC("xdp") int pass(struct xdp_md *ctx) { return XDP_PASS; }
