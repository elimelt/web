// Notes the hash that the kernel is about to choose a socket by, and chooses
// nothing itself, so the kernel goes on to use that hash.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_endian.h>

struct { __uint(type, BPF_MAP_TYPE_ARRAY); __uint(max_entries, 65536); __type(key, __u32); __type(value, __u32); } hashes SEC(".maps");

SEC("sk_reuseport")
int note(struct sk_reuseport_md *md)
{
	__be16 port;
	__u32 from, hash = md->hash;

	if (bpf_skb_load_bytes(md, 0, &port, 2) == 0) {
		from = bpf_ntohs(port);
		bpf_map_update_elem(&hashes, &from, &hash, BPF_ANY);
	}
	return SK_PASS;
}

char LICENSE[] SEC("license") = "GPL";
