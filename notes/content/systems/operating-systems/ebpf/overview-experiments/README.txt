Experiments for "eBPF, Part 1: Overview".

Machine: Firecracker VM, 4 vCPU Intel Xeon @ 2.30 GHz, Linux 6.18.44 with BTF and
CONFIG_BPF_JIT_ALWAYS_ON, Ubuntu 24.04, tcpdump 4.99, clang 18.1.3, libbpf 1.3,
run as root. Linux 7.4 ran in QEMU (no KVM), so nothing was timed there.

The script and its afterlife
  counter.py          the loader printed in the note; arguments name what to pin
  sandbox.sh          runs a command in its own network and mount namespace
  check.sh            runs counter.py and compares its output
  lifetime.py         48 states and 20 random walks; writes lifetime.jsonl
  lifetime.jsonl      what stayed loaded and how many of 20 packets were counted;
                      the drawing's model is tested against it
  extras.py           EBUSY, unmounting the BPF file system, the compiled size
  refusals.py         the program with one thing changed at a time
  refusals-6.18.txt   the kernel's answers: python3 refusals.py -v
  refusals-7.4.txt    the same under 7.4: refusals.py --records, then load.c as init
  load.c              loads the records and prints verdicts and logs

  The compiled function in the note is the output of extras.py through
  objdump -D -b binary -mi386:x86-64 -Mintel. The note leaves out the entry
  (two nops, push rbp, mov rbp,rsp). The address differs on every run.

Capture and filter benchmark, December 2026
  udp53.txt         tcpdump -i lo -d 'udp dst port 53': the classic BPF program
  udp53.cbpf        tcpdump -i lo -dd 'udp dst port 53': the same program as C initializers
  capture.py        sends 14 packets on lo and records whether a packet socket with
                    udp53.cbpf attached received each one; writes packets.json
  packets.json      the frames and the kernel's decisions
  filterbench.c     sender and capture threads; measures what a socket filter saves
  sockfilt.bpf.c    the eBPF socket filter equivalent to udp53.cbpf (IPv4 only)
  filterbench.jsonl 5 runs of 3 s per mode

Packet replay
  tcpdump -i lo -d  'udp dst port 53' > udp53.txt
  tcpdump -i lo -dd 'udp dst port 53' > udp53.cbpf
  python3 capture.py

Filter benchmark
  bpftool btf dump file /sys/kernel/btf/vmlinux format c > vmlinux.h
  clang -O2 -g -target bpf -I. -c sockfilt.bpf.c -o sockfilt.bpf.o
  gcc -O2 filterbench.c -lbpf -lpthread -o filterbench
  for r in 1 2 3 4 5; do for m in -1 0 1 2; do ./filterbench $m 3; done; done > filterbench.jsonl

  Modes: -1 no capture socket; 0 AF_PACKET socket on lo with no filter, user space
  parses each frame; 1 classic BPF (SO_ATTACH_FILTER); 2 eBPF socket filter
  (SO_ATTACH_BPF). The sender (CPU 1) sends 64-byte UDP datagrams to 127.0.0.1, one in
  100 to port 53; the capture thread runs on CPU 3. A packet socket on lo sees each
  frame twice, once outgoing and once incoming, so captured_per_s is twice the number
  of matching datagrams.
