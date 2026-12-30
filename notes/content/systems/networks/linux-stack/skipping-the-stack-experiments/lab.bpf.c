// The generator and the receiving programs that ladder.c attaches.
#include <linux/bpf.h>
#include <linux/if_ether.h>
#include <linux/in.h>
#include <linux/ip.h>
#include <linux/udp.h>
#include <linux/pkt_cls.h>
#include <bpf/bpf_endian.h>
#include <bpf/bpf_helpers.h>

const volatile struct { __u32 port, out_ifindex; } cfg;

// Runs on relay1, behind the sender. It passes every frame on through sk0, so
// the packet reaches sk1 as a bare frame in a page, with no sk_buff, the way
// it leaves a network card.
SEC("xdp")
int relay(struct xdp_md *ctx) { return bpf_redirect(cfg.out_ifindex, 0); }

// The same test as drop.bpf.c, for every place that runs a BPF program.
static __always_inline int ours(void *data, void *end)
{
	struct ethhdr *eth = data;
	struct iphdr *ip = (void *)(eth + 1);
	if ((void *)(ip + 1) > end || eth->h_proto != bpf_htons(ETH_P_IP) || ip->protocol != IPPROTO_UDP)
		return 0;
	if (ip->frag_off & bpf_htons(0x1fff))
		return 0;
	struct udphdr *udp = (void *)ip + ip->ihl * 4;
	return (void *)(udp + 1) <= end && udp->dest == bpf_htons(cfg.port);
}

struct {
	__uint(type, BPF_MAP_TYPE_XSKMAP);
	__uint(max_entries, 1);
	__type(key, __u32);
	__type(value, __u32);
} xsks SEC(".maps");

SEC("xdp")
int to_xsk(struct xdp_md *ctx)
{
	if (!ours((void *)(long)ctx->data, (void *)(long)ctx->data_end))
		return XDP_PASS;
	return bpf_redirect_map(&xsks, ctx->rx_queue_index, XDP_PASS);
}

SEC("tc")
int tc_drop(struct __sk_buff *skb)
{
	return ours((void *)(long)skb->data, (void *)(long)skb->data_end) ? TC_ACT_SHOT : TC_ACT_OK;
}

SEC("socket")
int sock_drop(struct __sk_buff *skb) { return 0; }

char _license[] SEC("license") = "GPL";
