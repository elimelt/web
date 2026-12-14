Verifier experiments for the eBPF verifier note.

Machine: Firecracker VM, 4 vCPU Intel Xeon @ 2.30 GHz, Linux 6.18.44 with BTF and
CONFIG_BPF_JIT_ALWAYS_ON, Ubuntu 24.04, clang 18.1.3, libbpf 1.3, run as root.

Files
  vdemo.bpf.c          five small XDP programs whose verifier logs the figure replays
  loadinfo.c           loads each program of an object on its own and prints one JSON
                       line per program: verifier statistics, load time, sizes; with a
                       third argument it writes each program's verifier log there
  verifier-logs/*.txt  log_level=2 output for vdemo.bpf.o, map addresses masked
  mask_logs.py         masks the addresses (ld_imm64 immediates) in raw logs
  make_figure_data.py  writes the figure's data.ts from verifier-logs/
  gen.py, sweep.py     generate and load the loop and branch-path programs
  results.json         sweep output: processed insns, states, verification time

Build
  bpftool btf dump file /sys/kernel/btf/vmlinux format c > vmlinux.h
  gcc -O2 -o loadinfo loadinfo.c -lbpf
  clang -O2 -g -target bpf -I. -c vdemo.bpf.c -o vdemo.bpf.o

Logs for the figure
  mkdir -p raw && ./loadinfo vdemo.bpf.o 2 raw
  python3 mask_logs.py raw logs
  python3 make_figure_data.py

Sweep (needs vmlinux.h and loadinfo in this directory)
  python3 sweep.py
  It generates each program with gen.py (python3 gen.py loop N, python3 gen.py
  paths K), compiles it to /tmp, loads it 3 times with log_level 4 (statistics
  only), and writes results.json.
