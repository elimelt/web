// Small programs whose verifier logs are replayed in the verifier figure.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_endian.h>
char LICENSE[] SEC("license") = "GPL";

/* Accepted: each packet read is preceded by a comparison against data_end. */
SEC("xdp")
int bounds_ok(struct xdp_md *ctx)
{
	void *data = (void *)(long)ctx->data;
	void *end = (void *)(long)ctx->data_end;
	struct ethhdr *eth = data;
	if ((void *)(eth + 1) > end)
		return XDP_DROP;
	struct iphdr *ip = (void *)(eth + 1);
	if ((void *)(ip + 1) > end)
		return XDP_DROP;
	return ip->protocol == 17 ? XDP_PASS : XDP_DROP;
}

/* Rejected: the IP header is read after checking only the Ethernet header. */
SEC("xdp")
int bounds_missing(struct xdp_md *ctx)
{
	void *data = (void *)(long)ctx->data;
	void *end = (void *)(long)ctx->data_end;
	struct ethhdr *eth = data;
	if ((void *)(eth + 1) > end)
		return XDP_DROP;
	struct iphdr *ip = (void *)(eth + 1);
	return ip->protocol == 17 ? XDP_PASS : XDP_DROP;
}

struct {
	__uint(type, BPF_MAP_TYPE_HASH);
	__uint(max_entries, 1024);
	__type(key, __u32);
	__type(value, __u64);
} counts SEC(".maps");

/* Rejected: the map lookup result may be NULL and is dereferenced without a check. */
SEC("xdp")
int null_unchecked(struct xdp_md *ctx)
{
	__u32 key = ctx->ingress_ifindex;
	__u64 *v = bpf_map_lookup_elem(&counts, &key);
	*v += 1;
	return XDP_PASS;
}

/* Accepted: a variable index is masked into range before indexing an array. */
__u64 table[16];
SEC("xdp")
int index_masked(struct xdp_md *ctx)
{
	__u32 i = ctx->rx_queue_index;
	i &= 15;
	table[i] += 1;
	return XDP_PASS;
}

/* Accepted: the NULL check turns map_value_or_null into map_value on one branch. */
SEC("xdp")
int null_checked(struct xdp_md *ctx)
{
	__u32 key = ctx->ingress_ifindex;
	__u64 *v = bpf_map_lookup_elem(&counts, &key);
	if (!v)
		return XDP_PASS;
	*v += 1;
	return XDP_PASS;
}
