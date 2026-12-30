// Copies the fields of the sk_buffs of one connection (port 5001) at four points
// on the way up: into GRO, out of GRO, into TCP, and at the copy to the program.
#include "vmlinux.h"
#include <bpf/bpf_core_read.h>
#include <bpf/bpf_endian.h>
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_tracing.h>
#include "skb.h"
char LICENSE[] SEC("license") = "GPL";

struct { __uint(type, BPF_MAP_TYPE_RINGBUF); __uint(max_entries, 1 << 22); } out SEC(".maps");

static __always_inline void look(struct sk_buff *skb, int at)
{
	unsigned char *head = BPF_CORE_READ(skb, head), *data = BPF_CORE_READ(skb, data);
	__u16 net = BPF_CORE_READ(skb, network_header), port;
	__u32 end = BPF_CORE_READ(skb, end);
	struct skb_shared_info *info = (void *)(head + end);
	struct shot *s;

	/* At the entry to GRO the network header isn't set yet: it is where data is. */
	if (at == INTO_GRO) net = data - head;
	if (bpf_probe_read_kernel(&port, 2, head + net + 22) || port != bpf_htons(5001)) return;
	if (!(s = bpf_ringbuf_reserve(&out, sizeof *s, 0))) return;
	s->at = at;
	s->skb = (__u64)skb;
	s->data = data - head;
	s->tail = BPF_CORE_READ(skb, tail);
	s->end = end;
	s->len = BPF_CORE_READ(skb, len);
	s->data_len = BPF_CORE_READ(skb, data_len);
	s->truesize = BPF_CORE_READ(skb, truesize);
	s->mac = BPF_CORE_READ(skb, mac_header);
	s->net = net;
	s->tcp = BPF_CORE_READ(skb, transport_header);
	s->nr_frags = BPF_CORE_READ(info, nr_frags);
	s->gso_size = BPF_CORE_READ(info, gso_size);
	s->gso_segs = BPF_CORE_READ(info, gso_segs);
	s->frag_len = s->nr_frags ? BPF_CORE_READ(info, frags[0].len) : 0;
	s->list = 0;
	s->list_frags = 0;
	struct sk_buff *f = BPF_CORE_READ(info, frag_list);
	for (int i = 0; i < 8 && f; i++) {
		struct skb_shared_info *fi = (void *)(BPF_CORE_READ(f, head) + BPF_CORE_READ(f, end));
		s->list++;
		s->list_frags += BPF_CORE_READ(fi, nr_frags);
		f = BPF_CORE_READ(f, next);
	}
	bpf_ringbuf_submit(s, 0);
}

SEC("tp_btf/napi_gro_receive_entry") int BPF_PROG(a, struct sk_buff *skb) { look(skb, INTO_GRO); return 0; }
SEC("tp_btf/netif_receive_skb") int BPF_PROG(b, struct sk_buff *skb) { look(skb, OUT_OF_GRO); return 0; }
SEC("tp_btf/tcp_probe") int BPF_PROG(c, struct sock *sk, struct sk_buff *skb) { look(skb, INTO_TCP); return 0; }
SEC("tp_btf/skb_copy_datagram_iovec") int BPF_PROG(d, struct sk_buff *skb, int len) { look(skb, TO_PROGRAM); return 0; }
