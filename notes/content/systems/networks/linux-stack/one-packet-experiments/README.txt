One packet, end to end: the stamps behind the note

  path.bpf.c, path.h  eBPF programs on tracepoints; each writes time, CPU and mark
  path.c              asks a name server one question at a time and prints the
                      stamps of each answer
  exit.c              what a trip to the hypervisor costs (CPUID): medians of
                      6.6 to 6.9 us in the four runs beside the data
  run.sh              every way of waiting, in turn
  reduce.py           raw stamps -> rows.csv -> results.json and paths.json
  rows.csv.gz         one line per answer: nanoseconds from the start of the
                      interrupt handler to each mark
  results.json        medians, percentiles and steps; the note's numbers
  paths.json          the figure's data: for each way of waiting, the recorded
                      answer at every whole percentile, and one typical answer

Machine: a virtual machine with 4 virtual CPUs (Intel Xeon, 2.3 GHz), Linux
6.18.44, HZ=250, virtio network card with one receive queue. Its interrupt was
sent to CPU 2 for the length of a run. No cpuidle driver: an idle CPU executes
HLT, which hands it to the hypervisor.

Method: 30 questions a second (the resolver dropped answers above 50), one at a
time, 50 for each way of waiting in each round, every other round in reverse
order. The process was pinned and its memory locked. Answers that arrived while
the kernel was already polling the card for another packet are left out, as are
the few that left an incomplete set of stamps; reduce.py prints how many:
one, in these 16 rounds (four runs of run.sh, 29 December 2026).

"stamped" in rows.csv is "irq" for the control runs, in which only the stamp of
the interrupt was taken: the difference from "all" is the cost of the others.

Marks: irq_end, softirq (NET_RX), gro (napi_gro_receive), stack
(netif_receive_skb), ready (sk_data_ready: the packet has just been queued),
waking (try_to_wake_up on the reader), ipi_send, ipi_arrive, runnable (the
reader is on a run queue), switch (its CPU switches to it), received (recvmsg
has copied the data), back (clock read by the reader after recv).

To repeat it, as root, on a machine with BTF:
  make OUT=/tmp/one-packet VMLINUX=<folder with vmlinux.h>
  cd /tmp/one-packet && /path/to/run.sh <irq number> 1 > raw-1.jsonl
