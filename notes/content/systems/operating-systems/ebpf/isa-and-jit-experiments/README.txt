ISA and JIT experiments for the eBPF instruction set and JIT note.

The page's compiler, and the kernel's code that it is compared with
  jit.mjs             the compiler; the page prints it and runs it
  make_programs.py    writes raw BPF programs: every operation on every pair of
                      registers, loops of 25 sizes, chains of jumps, random programs
  rawjit.c            loads them and prints the rewritten BPF and the machine code
  run74.sh            does that on another kernel in QEMU, without KVM
  make_data.py        turns the output into the figures' data, the tests' reference
                      and results.json

  python3 make_programs.py all.bin
  python3 make_programs.py shift.bin "grid <<="      # and "grid base", appended
  gcc -O2 -static rawjit.c -o rawjit && ./rawjit all.bin > linux618.txt     (as root)
  ./run74.sh bzImage-7.4 all.bin linux74.txt
  ./run74.sh bzImage-7.4 shift.bin nobmi2.txt max,bmi2=off
  python3 make_data.py linux618.txt linux74.txt nobmi2.txt FIGURES

Linux 7.4 was a minimal build with little more than BPF_SYSCALL,
BPF_JIT, NET and X86_KERNEL_IBT, in QEMU's "max" processor. Linux 6.18.44 is the
machine below.

The older recordings
Machine: Firecracker VM, 4 vCPU Intel Xeon @ 2.30 GHz, Linux 6.18.44 with
CONFIG_BPF_JIT_ALWAYS_ON and net.core.bpf_jit_harden=0, Ubuntu 24.04, clang 18.1.3,
libbpf 1.3, GNU objdump 2.42, run as root.

Files
  jitprogs.bpf.c      three small programs in C; the DNS filter is xdp_udp53
  jitdump.c           loads one program and prints, as JSON, its instructions after the
                      verifier (xlated), its JIT image and its line info
  build_jit_data.py   joins source lines, BPF instructions and objdump's x86-64
                      disassembly through the line info; writes jit-explorer.json.
                      Map addresses and helper call targets are masked.
  jit-explorer.json   the three programs as recorded on 6.18
  alu_gen.py          writes a straight-line XDP program of N random ALU instructions
  testrun.c           loads a program, reports its translated length, JIT size and load
                      time, and runs it with BPF_PROG_TEST_RUN on a 64-byte packet
  alu_results.jsonl   5 loads and runs for each N in 0, 10, 100, 1000, 10000, 100000

Build
  bpftool btf dump file /sys/kernel/btf/vmlinux format c > vmlinux.h
  clang -O2 -g -target bpf -I. -c jitprogs.bpf.c -o jitprogs.bpf.o
  gcc -O2 jitdump.c -lbpf -o jitdump
  gcc -O2 testrun.c -lbpf -o testrun
  python3 build_jit_data.py jitprogs.bpf.o count_syscalls xdp_udp53 sum_loop > jit-explorer.json

ALU sweep
  for n in 0 10 100 1000 10000 100000; do
    python3 alu_gen.py $n > /tmp/alu$n.bpf.c
    clang -O2 -target bpf -I. -c /tmp/alu$n.bpf.c -o /tmp/alu$n.bpf.o
    for r in 1 2 3 4 5; do ./testrun /tmp/alu$n.bpf.o alu 1000; done
  done > alu_results.jsonl
