# Measurements behind "Skipping the stack"

One virtual machine: 4 vCPUs (Intel Xeon, 2.3 GHz), Linux 6.18.44, clang 18, libbpf 1.3, nothing else running during the timed parts. Needs root.

    ./build.sh                 # into /tmp/skip; BPFTOOL=... if bpftool isn't found
    ./setup.sh                 # namespaces skip-tx and skip-rx, a veth pair, a polling thread
    ./run.sh >> ladder.jsonl   # about 85 s: every exit three times, order reversed each round
    ./setup.sh plain; ./seen.py /tmp/skip > seen.jsonl   # counts, no timing
    ./setup.sh; ./seen.py /tmp/skip recv_gro > seen-merged.jsonl   # the same with packets that arrive close together
    /tmp/skip/wait 1500 >> wait.jsonl; /tmp/skip/miss >> miss.jsonl
    (cd /tmp/skip && ./drop_test)
    python3 summary.py > summary.json; ./setup.sh down

| File | What it is |
| --- | --- |
| `drop.bpf.c`, `drop.c` | The program printed in the note, and its loader |
| `drop_test.c` | Its verdicts on nine made-up packets, through `BPF_PROG_TEST_RUN` |
| `ladder.c`, `lab.bpf.c` | One exit at a time: CPU ns per packet of the kernel's polling thread and of the program |
| `seen.py`, `seen.jsonl` | 100 packets, whole, in two fragments or with a bad checksum, at each exit, and every counter that moved |
| `wait.c`, `wait.jsonl` | DNS questions answered while sleeping, spinning or busy polling |
| `miss.c`, `miss.jsonl` | Time of a load that depends on the last one, by array size |

**Path.** A sender writes 60-byte frames (64 with the checksum the card would add) to a first veth pair. An XDP program there redirects them into a second pair, so they reach the receiver as bare frames in pages, without a socket buffer, as from a card. (`BPF_F_TEST_XDP_LIVE_FRAMES`, the usual generator, isn't permitted on this machine.)

**Load.** 500,000 packets/s of one UDP flow. The receiving device polls on a 100 µs timer (`gro_flush_timeout`, `napi_defer_hard_irqs`) in a kernel thread of its own (`threaded`) on CPU 2; the program runs there too, or on CPU 3 (`reader_cpu` in the results, `_other_cpu` in the summary). Every exit therefore sees the same batches of about 70 packets.

**Cost.** The two threads' run time from `/proc/<pid>/schedstat`, over one second. A poll of an empty ring is measured the same way and taken off once per wakeup of the kernel thread. The sender's cost isn't included.

**What carries over.** The order of the exits, the reasons and roughly the ratios. Not the nanoseconds: a card, its driver and its interrupts would change them, and so would conntrack, a longer rule set, larger packets or many flows.
