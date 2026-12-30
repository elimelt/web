// The packets and the counters. spray plays the card: for each frame that
// cores.c writes, it hands a burst of UDP packets to in0. seen runs on the CPU
// that does the protocol work, and gone stops a packet just before the second card.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_endian.h>

#define FLOWS 4096
#define LOG (1 << 20)
#define PORT 9999
#define TC_ACT_OK 0
#define TC_ACT_SHOT 2

struct packet { struct ethhdr eth; struct iphdr ip; struct udphdr udp; __u32 flow; __u32 seq; } __attribute__((packed));
struct event { __u64 ns; __u32 seq; __u16 flow; __u16 cpu; };

__u32 in0;                  // the card that receives
__u32 flows = 1;            // how many
__u32 big_in_1000 = 0;      // share of flow 0; the others split the rest
__u32 burst = 64;           // packets for each frame of cores.c
__u32 log_on = 0;

__u64 state = 88172645463325252ull;
__u32 seqs[FLOWS];
__u64 log_at;

struct { __uint(type, BPF_MAP_TYPE_PERCPU_ARRAY); __uint(max_entries, 2); __type(key, __u32); __type(value, __u64); } count SEC(".maps");
struct { __uint(type, BPF_MAP_TYPE_ARRAY); __uint(map_flags, BPF_F_MMAPABLE); __uint(max_entries, LOG); __type(key, __u32); __type(value, struct event); } events SEC(".maps");

static long one(__u32 i, void *ctx)
{
	struct { __be16 from, to, len, check; __u32 flow, seq; } h;
	struct __sk_buff *skb = *(struct __sk_buff **)ctx;
	__u32 flow = 0;

	if (flows > 1) {
		state ^= state << 13; state ^= state >> 7; state ^= state << 17;
		if ((state >> 8) % 1000 >= big_in_1000)
			flow = big_in_1000 ? 1 + (state >> 32) % (flows - 1) : (state >> 32) % flows;
	}
	flow &= FLOWS - 1;
	h.from = bpf_htons(10000 + flow);
	h.to = bpf_htons(PORT);
	h.len = bpf_htons(16);
	h.check = 0;
	h.flow = flow;
	h.seq = seqs[flow]++;
	bpf_skb_store_bytes(skb, 34, &h, sizeof h, BPF_F_INVALIDATE_HASH);
	bpf_clone_redirect(skb, in0, BPF_F_INGRESS);
	return 0;
}

SEC("tc")
int spray(struct __sk_buff *skb)
{
	struct packet *p = (void *)(long)skb->data;

	if ((void *)(p + 1) > (void *)(long)skb->data_end || p->udp.dest != bpf_htons(PORT))
		return TC_ACT_OK;
	bpf_loop(burst, one, &skb, 0);
	return TC_ACT_SHOT;
}

static __always_inline void tally(__u32 which)
{
	__u64 *n = bpf_map_lookup_elem(&count, &which);
	if (n)
		(*n)++;
}

SEC("tc")
int seen(struct __sk_buff *skb)
{
	struct packet *p = (void *)(long)skb->data;

	if ((void *)(p + 1) > (void *)(long)skb->data_end || p->udp.dest != bpf_htons(PORT))
		return TC_ACT_OK;
	tally(0);
	if (log_on) {
		__u32 at = __sync_fetch_and_add(&log_at, 1);
		struct event *e = at < LOG ? bpf_map_lookup_elem(&events, &at) : 0;
		if (e) {
			e->ns = bpf_ktime_get_ns();
			e->seq = p->seq;
			e->flow = p->flow;
			e->cpu = bpf_get_smp_processor_id();
		}
	}
	return TC_ACT_OK;
}

SEC("tc")
int gone(struct __sk_buff *skb)
{
	tally(1);
	return TC_ACT_SHOT;
}

char LICENSE[] SEC("license") = "GPL";
