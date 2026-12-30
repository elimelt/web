What a probe does to the code under it, and what it costs
=========================================================

  add.h              the function under the probe
  empty.bpf.c        the program that does nothing
  stack.bpf.c        a program that reads the words below the stack pointer
  every.c            an empty uprobe on each instruction of add(): bytes, sums, times
  kinds.c            the same on one instruction of each kind, and the time of CPUID
  every.jsonl, kinds.jsonl      five runs each, 0.3 s a case, on Linux 6.18.44
                                (Firecracker VM, 4 vCPU Intel Xeon @ 2.10 GHz)
  syscalls.jsonl     hookbench.c (below), five runs of 1 s a mode, same machine
  kernel.c, kernel.bpf.c        empty programs on the kernel's getpid(), run as the
                                first process of a Linux 7.4 guest by guest.sh
  getpid.py          writes getpid.h, the list of instructions, from vmlinux
  guest.config       kernel options, merged into tinyconfig with merge_config.sh
  guest.jsonl        the guest's output; "ns" and "instructions" are both counts of
                     instructions there, because its clock advances by one for each
  figure_data.py     writes the data of the figures

  make LIBBPF=/path/to/usr
  for r in 1 2 3 4 5; do ./every 0.3; done > every.jsonl
  for r in 1 2 3 4 5; do ./kinds 0.3; done > kinds.jsonl
  python3 getpid.py vmlinux > getpid.h && make guest && ./guest.sh bzImage

An earlier set of runs
======================

Hook cost experiments for the eBPF program types and hooks note.

Machine: Firecracker VM, 4 vCPU Intel Xeon @ 2.30 GHz, Linux 6.18.44, Ubuntu 24.04,
clang 18.1.3, libbpf 1.3, run as root. kprobes, fentry/fexit and LSM programs are not
available on this kernel (CONFIG_KPROBES is off; BPF trampolines fail with EPERM).

Files
  hooks.bpf.c          a counting program for each hook: tracepoint
                       syscalls/sys_enter_getpid, raw tracepoint sys_enter, tp_btf
                       sys_enter, uprobe and uretprobe
  hookbench.c          ns per getpid() (or per call of a user function) with one
                       program attached; pinned to CPU 1
  results.jsonl        hookbench, 5 runs of 2 s per mode
  results_stats.jsonl  the same with kernel.bpf_stats_enabled=1, including each
                       program's run_time_ns and run_cnt
  upbench.c            ns per call of a user function whose first instruction is
                       endbr64, a 1-byte nop or a 5-byte nop, with and without a
                       uprobe on that instruction
  upbench.jsonl        5 runs of 2 s per case
  summarize.py         medians and ranges for the hook cost figure; the ring buffer
                       rows come from ../maps-experiments/rb_results.jsonl

Build and run
  bpftool btf dump file /sys/kernel/btf/vmlinux format c > vmlinux.h
  clang -O2 -g -target bpf -I. -c hooks.bpf.c -o hooks.bpf.o
  gcc -O2 hookbench.c -lbpf -o hookbench
  gcc -O2 upbench.c -lbpf -o upbench
  for r in 1 2 3 4 5; do
    for m in none none_other tp_other rawtp_other tp rawtp tpbtf ucall uprobe uretprobe; do
      ./hookbench $m 2; done; done > results.jsonl
  sysctl -w kernel.bpf_stats_enabled=1
  for r in 1 2 3 4 5; do for m in tp rawtp tpbtf uprobe; do ./hookbench $m 2; done; done > results_stats.jsonl
  sysctl -w kernel.bpf_stats_enabled=0
  for r in 1 2 3 4 5; do
    for f in t_endbr t_nop1 t_nop5; do ./upbench $f 2; ./upbench $f 2 probe; done; done > upbench.jsonl
  python3 summarize.py > ../../../../../quartz-site/plugins/mdx/src/components/hook-cost/data.ts
