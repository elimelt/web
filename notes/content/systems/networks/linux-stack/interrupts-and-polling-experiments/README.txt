Interrupts and polling: the measurements

Machine: a KVM virtual machine with 4 CPUs (Intel Xeon, 2.3 GHz nominal), Linux 6.18.44, HZ=250. It has no network
card that could be loaded from outside, so the packets come from other CPUs of the same machine over a veth pair, and
an interrupt from CPU to CPU stands in for the card's.

  rx.c          one run: paced senders (Poisson gaps, UDP, 32 bytes), a receiving program, and if asked a loop that
                reads the clock and adds up the holes; prints one JSON line
  polls.bpf.c   counts packets per NAPI poll, from the napi:napi_poll tracepoint
  setup.sh      two network namespaces, iap-tx and iap-rx
  run.sh        the recorded runs: price, shared, defer
  summarize.py  medians and ranges; "summarize.py out.json" also writes the circles in the figure
  fit.ts        the two costs in the figure's model that weren't measured directly
  data/         what run.sh printed

To repeat it (as root; clang, libbpf, jq, ethtool, iproute2):

  bpftool btf dump file /sys/kernel/btf/vmlinux format c > vmlinux.h
  make
  ./run.sh price; ./run.sh defer; for n in 1 2 3 4 5; do ./run.sh shared $n; done
  python3 summarize.py; node fit.ts 9.5 0.4

price   Two senders on CPUs 0 and 3 hand packets to CPU 1 by receive packet steering. The first packet for an empty
        queue sends CPU 1 an interrupt, and no other does until CPU 1's NAPI has emptied the queue. That is the rule a
        card's driver follows. A loop on CPU 1 reads the clock; a hole of more than 200 cycles is time that something
        else took. Holes of 40 us and more are left out as other programs. The receiving program polls its socket on
        CPU 2, so nobody has to be woken.
shared  The receiving program runs on CPU 1 too, and works for about 1.6 us on each packet.
          kernel   as above, with a program that only calls recv.
          program  the receiving veth device has a NAPI of its own. Its thread runs on CPU 1 with a real-time
                   priority, so that it goes before the program as a softirq does. The program waits in epoll_wait with
                   prefer_busy_poll and a budget of 64 packets, and calls it again after at most 64 packets;
                   irq-suspend-timeout is 20 ms, defer-hard-irqs 2, gro-flush-timeout 20 us.
          thread   the same device, with an ordinary thread and a program that only calls recv.
defer   The device's NAPI in the real-time thread on CPU 1, with napi_defer_hard_irqs 2 and different
        gro_flush_timeout, or neither. A wakeup of the thread takes the place of the interrupt.

A run counts if the senders got out at least 97% of the rate asked for. run.sh repeats it otherwise ("tries").
Rates above a million take a third sender, on CPU 2.
