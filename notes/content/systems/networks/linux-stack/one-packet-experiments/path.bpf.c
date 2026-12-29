// Stamps one packet's trip from the network card's interrupt to the return of
// the reader's recv(). Each program sits on a tracepoint of Linux 6.18 and
// writes {time, CPU, mark, two arguments} to a ring buffer.
#include "vmlinux.h"
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_core_read.h>
#include <bpf/bpf_tracing.h>
#include <bpf/bpf_endian.h>
#include "path.h"

char LICENSE[] SEC("license") = "GPL";

// Filled in by path.c before the programs are loaded.
const volatile __u32 reader = 0;      // thread id of the reading program
const volatile __u32 reader_cpu = 0;  // the CPU it is pinned to
const volatile __u32 ifindex = 0;     // the network card
const volatile __u32 rx_irq = 0;      // its receive interrupt
const volatile __u16 port = 0;        // the reader's UDP port

struct {
	__uint(type, BPF_MAP_TYPE_RINGBUF);
	__uint(max_entries, 1 << 20);
} rb SEC(".maps");

static __always_inline void stamp(__u32 mark, __u64 a, __u64 b)
{
	__u64 ns = bpf_ktime_get_ns();
	struct stamp *s = bpf_ringbuf_reserve(&rb, sizeof(*s), 0);
	if (!s)
		return;
	s->ns = ns;
	s->cpu = bpf_get_smp_processor_id();
	s->mark = mark;
	s->a = a;
	s->b = b;
	bpf_ringbuf_submit(s, BPF_RB_NO_WAKEUP);
}

// The interrupt and the softirq

SEC("tp_btf/irq_handler_entry")
int BPF_PROG(irq_in, int irq)
{
	if (irq == rx_irq)
		stamp(IRQ, 0, 0);
	return 0;
}

SEC("tp_btf/irq_handler_exit")
int BPF_PROG(irq_out, int irq)
{
	if (irq == rx_irq)
		stamp(IRQ_END, 0, 0);
	return 0;
}

SEC("tp_btf/softirq_entry")
int BPF_PROG(softirq_in, unsigned int vec)
{
	if (vec == NET_RX_SOFTIRQ)
		stamp(SOFTIRQ, 0, 0);
	return 0;
}

SEC("tp_btf/softirq_exit")
int BPF_PROG(softirq_out, unsigned int vec)
{
	if (vec == NET_RX_SOFTIRQ)
		stamp(SOFTIRQ_END, 0, 0);
	return 0;
}

SEC("tp_btf/napi_poll")
int BPF_PROG(polled, struct napi_struct *napi, int work)
{
	if (napi->dev && napi->dev->ifindex == ifindex)
		stamp(POLL_END, work, 0);
	return 0;
}

// The packet

SEC("tp_btf/napi_gro_receive_entry")
int BPF_PROG(gro, struct sk_buff *skb)
{
	if (skb->dev->ifindex == ifindex)
		stamp(GRO, (__u64)skb, skb->len);
	return 0;
}

SEC("tp_btf/netif_receive_skb")
int BPF_PROG(stack, struct sk_buff *skb)
{
	struct iphdr ip;
	struct udphdr udp;

	if (skb->dev->ifindex != ifindex)
		return 0;
	if (bpf_probe_read_kernel(&ip, sizeof(ip), skb->data))
		return 0;
	if (ip.protocol != IPPROTO_UDP)
		return 0;
	if (bpf_probe_read_kernel(&udp, sizeof(udp),
				  skb->data + ip.ihl * 4))
		return 0;
	if (udp.dest == bpf_htons(port))
		stamp(STACK, (__u64)skb, skb->len);
	return 0;
}

SEC("tp_btf/sk_data_ready")
int BPF_PROG(ready, const struct sock *sk)
{
	if (sk->__sk_common.skc_num == port)
		stamp(READY, 0, 0);
	return 0;
}

// The reader

SEC("tp_btf/sched_waking")
int BPF_PROG(waking, struct task_struct *p)
{
	if (p->pid == reader)
		stamp(WAKING, 0, 0);
	return 0;
}

SEC("tp_btf/ipi_send_cpu")
int BPF_PROG(ipi_send, unsigned int cpu)
{
	if (cpu == reader_cpu)
		stamp(IPI_SEND, 0, 0);
	return 0;
}

SEC("tp_btf/call_function_single_entry")
int BPF_PROG(ipi_call, int vector)
{
	if (bpf_get_smp_processor_id() == reader_cpu)
		stamp(IPI_ARRIVE, vector, 0);
	return 0;
}

SEC("tp_btf/reschedule_entry")
int BPF_PROG(ipi_resched, int vector)
{
	if (bpf_get_smp_processor_id() == reader_cpu)
		stamp(IPI_ARRIVE, vector, 0);
	return 0;
}

SEC("tp_btf/sched_wakeup")
int BPF_PROG(runnable, struct task_struct *p)
{
	if (p->pid == reader)
		stamp(RUNNABLE, 0, 0);
	return 0;
}

SEC("tp_btf/sched_switch")
int BPF_PROG(run, bool preempt, struct task_struct *prev,
	     struct task_struct *next)
{
	if (next->pid == reader)
		stamp(SWITCH, prev->pid, 0);
	return 0;
}

SEC("tp_btf/sock_recv_length")
int BPF_PROG(received, struct sock *sk, int ret)
{
	if (ret > 0 && (__u32)bpf_get_current_pid_tgid() == reader)
		stamp(RECEIVED, ret, 0);
	return 0;
}
