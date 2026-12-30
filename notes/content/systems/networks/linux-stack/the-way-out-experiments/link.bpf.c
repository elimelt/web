// A link of a chosen speed at the far end of a veth pair. veth keeps up to
// 256 packets in a ring until the peer takes them out; this program is the
// peer. It holds every packet for as long as its bits would take on the wire,
// so the ring fills and stops the queue above it, as a network card's does.
// Probes carry their send time and are timed here, when their last bit is out.
#include <linux/bpf.h>
#include <linux/if_ether.h>
#include <linux/ip.h>
#include <linux/udp.h>
#include <linux/in.h>
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_endian.h>

char LICENSE[] SEC("license") = "GPL";

#define FRAMING 24        // preamble, checksum and gap, in bytes
#define CREDIT 100000     // ns: a late start may be caught up by this much
#define PROBE 7001
#define BULK 7002

__u64 ps_per_byte = 8000;             // 1 Gbit/s
struct { __u64 busy_until, frames, bytes, idle_ns; } st;

struct { __uint(type, BPF_MAP_TYPE_ARRAY); __uint(max_entries, 1 << 16);
	 __type(key, __u32); __type(value, __u64); } delay SEC(".maps");

static long spin(__u32 i, __u64 *until)
{
	return bpf_ktime_get_ns() >= *until;
}

SEC("xdp")
int wire(struct xdp_md *ctx)
{
	void *data = (void *)(long)ctx->data, *end = (void *)(long)ctx->data_end;
	__u64 now = bpf_ktime_get_ns(), from = st.busy_until, until;

	if (from + CREDIT < now) {
		st.idle_ns += now - CREDIT - from;
		from = now - CREDIT;
	}
	until = from + (end - data + FRAMING) * ps_per_byte / 1000;
	st.busy_until = until;
	st.frames++;
	st.bytes += end - data;
	bpf_loop(1 << 20, spin, &until, 0);

	struct ethhdr *eth = data;
	struct iphdr *ip = data + sizeof(*eth);
	struct udphdr *udp = (void *)(ip + 1);
	if ((void *)(udp + 1) > end || eth->h_proto != bpf_htons(ETH_P_IP) ||
	    ip->protocol != IPPROTO_UDP)
		return XDP_PASS;
	if (udp->dest == bpf_htons(BULK))
		return XDP_DROP;
	if (udp->dest == bpf_htons(PROBE)) {
		struct { __u64 sent; __u32 seq; } __attribute__((packed)) *p = (void *)(udp + 1);
		if ((void *)(p + 1) > end)
			return XDP_DROP;
		__u32 seq = p->seq;
		__u64 d = bpf_ktime_get_ns() - p->sent;
		bpf_map_update_elem(&delay, &seq, &d, 0);
		return XDP_DROP;
	}
	return XDP_PASS;
}
