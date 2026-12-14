// Programs whose translated and JIT-compiled forms are shown in the JIT explorer.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_tracing.h>
#include <bpf/bpf_endian.h>
char LICENSE[] SEC("license") = "GPL";

struct {
	__uint(type, BPF_MAP_TYPE_ARRAY);
	__uint(max_entries, 512);
	__type(key, __u32);
	__type(value, __u64);
} per_syscall SEC(".maps");

struct {
	__uint(type, BPF_MAP_TYPE_HASH);
	__uint(max_entries, 4096);
	__type(key, __u32);
	__type(value, __u64);
} per_tgid SEC(".maps");

/* Count system calls by number (array map) and by process (hash map). */
SEC("tp_btf/sys_enter")
int BPF_PROG(count_syscalls, struct pt_regs *regs, long id)
{
	__u32 nr = id;
	__u64 *slot = bpf_map_lookup_elem(&per_syscall, &nr);
	if (slot)
		__sync_fetch_and_add(slot, 1);
	__u32 tgid = bpf_get_current_pid_tgid() >> 32;
	__u64 one = 1;
	__u64 *cnt = bpf_map_lookup_elem(&per_tgid, &tgid);
	if (cnt)
		*cnt += 1;
	else
		bpf_map_update_elem(&per_tgid, &tgid, &one, BPF_NOEXIST);
	return 0;
}

/* Pass IPv4 UDP packets to port 53 and drop everything else, with direct packet access. */
SEC("xdp")
int xdp_udp53(struct xdp_md *ctx)
{
	void *data = (void *)(long)ctx->data;
	void *end = (void *)(long)ctx->data_end;
	struct ethhdr *eth = data;
	if ((void *)(eth + 1) > end)
		return XDP_DROP;
	if (eth->h_proto != bpf_htons(0x0800))
		return XDP_DROP;
	struct iphdr *ip = (void *)(eth + 1);
	if ((void *)(ip + 1) > end)
		return XDP_DROP;
	if (ip->protocol != 17)
		return XDP_DROP;
	struct udphdr *udp = (void *)ip + ip->ihl * 4;
	if ((void *)(udp + 1) > end)
		return XDP_DROP;
	return udp->dest == bpf_htons(53) ? XDP_PASS : XDP_DROP;
}

/* Sum 1..n with a loop the verifier walks once per iteration. */
const volatile __u32 n = 8;
__u64 result;
SEC("xdp")
int sum_loop(struct xdp_md *ctx)
{
	__u64 s = 0;
#pragma clang loop unroll(disable)
	for (__u32 i = 1; i <= n && i <= 64; i++)
		s += i;
	result = s;
	return XDP_PASS;
}
