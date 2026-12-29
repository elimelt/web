// drop.bpf.c: drops UDP packets for one port, at the driver.
#include <linux/bpf.h>
#include <linux/if_ether.h>
#include <linux/in.h>
#include <linux/ip.h>
#include <linux/udp.h>
#include <bpf/bpf_endian.h>
#include <bpf/bpf_helpers.h>

// The loader fills this in.
const volatile __u16 port;

SEC("xdp")
int drop_udp_port(struct xdp_md *ctx)
{
  void *frame = (void *)(long)ctx->data;
  void *end = (void *)(long)ctx->data_end;

  struct ethhdr *eth = frame;
  struct iphdr *ip = frame + sizeof(*eth);
  if ((void *)(ip + 1) > end)
    return XDP_PASS;
  if (eth->h_proto != bpf_htons(ETH_P_IP))
    return XDP_PASS;
  if (ip->protocol != IPPROTO_UDP)
    return XDP_PASS;

  // A later fragment has no ports.
  if (ip->frag_off & bpf_htons(0x1fff))
    return XDP_PASS;

  struct udphdr *udp;
  udp = (void *)ip + ip->ihl * 4;
  if ((void *)(udp + 1) > end)
    return XDP_PASS;
  if (udp->dest != bpf_htons(port))
    return XDP_PASS;
  return XDP_DROP;
}

char _license[] SEC("license") = "GPL";
