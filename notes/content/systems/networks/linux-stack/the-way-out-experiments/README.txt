# The way out: experiments

Behind the note `the-way-out`. Needs root, libbpf, clang, iproute2, ethtool and `tc` with tbf.
Everything runs in two network namespaces that the scripts make and remove.

```sh
make VMLINUX=<directory with vmlinux.h> LINUX=<v6.18 source tree> all dql
./wait.sh 5 > data/wait-1.jsonl   # waits of 60-byte packets, eight kinds of load and queue, shuffled; and wait-2
python3 summarize.py              # data/wait-*.jsonl -> waits.json (the note's first figure)
./tsq.sh > data/tsq.txt           # bulk TCP: backlog, windows, bytes let go
./gso.sh 5 > data/gso.jsonl       # one TCP stream cut into packets at three places
./out stamps <dns server> 300 > data/stamps.jsonl   # a send() through eth0, stage by stage
python3 dql_record.py             # dql.json: answers of the kernel's C file, for the port's tests
```

- `link.bpf.c` is the link: an XDP program at the far end of a veth pair that holds each frame for
  as long as its bits (and 24 bytes of framing) take at the chosen rate. veth's ring of 256 packets
  is the only queue below the scheduler. It is refilled when the peer's NAPI poll, of at most 64
  packets, ends. The peer polls in a kernel thread that has CPU 3 to itself.
- `wait.sh`: probes are stamped before `send` and timed when their last bit is out. The first 50
  of each round are left out: starting the probe program disturbs the link for a few milliseconds.
  `alone`: no backup. `fifo`, `priority`, `shaped`: the three rows of the first figure, 8 TCP connections.
  `whole`: shaped with a burst of 100 KB. `one`, `many`: first come, first served with 1 and 32
  connections. `many-shaped`: 32 connections, shaped.
- The backlogs recorded there and in `tsq.txt` count too much: when the ring fills while a buffer is
  being cut, the frames that are left go back with the size of the whole buffer each.
- `shape.sh` is the shaped row's qdisc, and the listing in the note.
- `dql.c` compiles `lib/dynamic_queue_limits.c` of the kernel tree as a program.

Machine: Linux 6.18.44, x86-64, a virtual machine with 4 CPUs, `CONFIG_HZ=250`, 29 December 2026, the waits 30 December.
No kernel setting outside the namespaces was changed.
