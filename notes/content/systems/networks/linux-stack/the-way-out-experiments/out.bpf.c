// Two instruments. stamps[]: when one thread's send() reaches each stage, up
// to the moment the buffer is freed. count[]: how many buffers enter the way
// out of a device and how many its driver is handed.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_core_read.h>
#include <bpf/bpf_tracing.h>

char LICENSE[] SEC("license") = "GPL";

const volatile __u32 tid = 0;      // the sender, or 0 for counting only
const volatile __u32 ifindex = 0;

enum { ENTER, QUEUE, DRIVER, DRIVER_END, EXIT, FREED, N };
__u64 stamps[N], cpus[N], count[4];
static __u64 cur;

static __always_inline int mine(void) { return tid && (__u32)bpf_get_current_pid_tgid() == tid; }
static __always_inline void put(int i) { stamps[i] = bpf_ktime_get_ns(); cpus[i] = bpf_get_smp_processor_id(); }

SEC("tp_btf/sys_enter")
int BPF_PROG(enter, struct pt_regs *regs, long id)
{
	if (id == 44 && mine()) put(ENTER);
	return 0;
}
SEC("tp_btf/net_dev_queue")
int BPF_PROG(queue, struct sk_buff *skb)
{
	if (skb->dev->ifindex != ifindex) return 0;
	__sync_fetch_and_add(&count[0], 1);
	__sync_fetch_and_add(&count[1], skb->len);
	if (mine()) { put(QUEUE); cur = (__u64)skb; }
	return 0;
}
SEC("tp_btf/net_dev_start_xmit")
int BPF_PROG(start, struct sk_buff *skb, struct net_device *dev)
{
	if (dev->ifindex != ifindex) return 0;
	__sync_fetch_and_add(&count[2], 1);
	__sync_fetch_and_add(&count[3], skb->len);
	if (cur == (__u64)skb) put(DRIVER);
	return 0;
}
SEC("tp_btf/net_dev_xmit")
int BPF_PROG(done, struct sk_buff *skb)
{
	if (cur == (__u64)skb) put(DRIVER_END);
	return 0;
}
SEC("tp_btf/sys_exit")
int BPF_PROG(leave, struct pt_regs *regs, long ret)
{
	if (mine() && stamps[ENTER] && !stamps[EXIT]) put(EXIT);
	return 0;
}
SEC("tp_btf/consume_skb")
int BPF_PROG(freed, struct sk_buff *skb)
{
	if (cur && cur == (__u64)skb) { put(FREED); cur = 0; }
	return 0;
}
