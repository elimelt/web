// The eBPF equivalent of tcpdump's 'udp dst port 53' on an Ethernet-framed device.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_endian.h>
char LICENSE[] SEC("license") = "GPL";
SEC("socket") int udp53(struct __sk_buff *skb) {
  __u16 proto, frag, dport; __u8 ipproto, vihl;
  if (bpf_skb_load_bytes(skb, 12, &proto, 2)) return 0;
  if (proto != bpf_htons(0x0800)) return 0;            /* IPv4 only, as a simplification */
  if (bpf_skb_load_bytes(skb, 23, &ipproto, 1) || ipproto != 17) return 0;
  if (bpf_skb_load_bytes(skb, 20, &frag, 2) || (frag & bpf_htons(0x1fff))) return 0;
  if (bpf_skb_load_bytes(skb, 14, &vihl, 1)) return 0;
  if (bpf_skb_load_bytes(skb, 14 + (vihl & 0xf) * 4 + 2, &dport, 2)) return 0;
  return dport == bpf_htons(53) ? skb->len : 0;
}
