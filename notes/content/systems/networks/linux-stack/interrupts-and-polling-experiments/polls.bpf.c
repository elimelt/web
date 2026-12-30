// Counts packets per NAPI poll of one device on one CPU, in a per-CPU array.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_tracing.h>

char LICENSE[] SEC("license") = "GPL";

const volatile int cpu = -1;
const volatile int ifindex = 0;  // 0: the backlog NAPI, which has no device

struct {
	__uint(type, BPF_MAP_TYPE_PERCPU_ARRAY);
	__uint(max_entries, 65);
	__type(key, __u32);
	__type(value, __u64);
} hist SEC(".maps");

SEC("tp_btf/napi_poll")
int BPF_PROG(polled, struct napi_struct *napi, int work, int budget)
{
	struct net_device *dev = napi->dev;
	__u32 k = work < 0 ? 0 : work > 64 ? 64 : work;
	__u64 *n;

	if (bpf_get_smp_processor_id() != cpu) return 0;
	if (ifindex ? (!dev || dev->ifindex != ifindex) : dev && dev->ifindex) return 0;
	n = bpf_map_lookup_elem(&hist, &k);
	if (n) (*n)++;
	return 0;
}
