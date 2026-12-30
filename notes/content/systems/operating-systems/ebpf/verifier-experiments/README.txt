What two kernels say about small eBPF programs. All of it needs root.

The page (December 2026), Linux 6.18.44 and 7.4
  programs.py     the programs, as raw instructions; writes programs.bin
  lookup.c        the table lookup from C, four ways to limit the index
  sum.c           two sums over a map that differ in where the 0 comes from
  vload.c         offers every program in programs.bin to the kernel it runs on
  run.sh OUT      builds, loads here, then boots a 7.4 kernel in QEMU and loads there
                  (KERNEL74=path to a bzImage with BPF, the JIT and an initrd)
  collect.py OUT  writes counts.json, and with FIGURES=folder the data of the two
                  figures (rulings.json, walks.json)
  counts.json     for each program and kernel: did it load, instructions processed
Counts are exact and repeat. Times from an emulator mean nothing and aren't kept.

An earlier set, Linux 6.18 only (clang 18.1.3, libbpf 1.3)
  vdemo.bpf.c          five small XDP programs, three accepted and two refused
  verifier-logs/*.txt  their logs at log level 2, map addresses masked
  loadinfo.c           loads each program of an object and prints its statistics
  mask_logs.py         masks the addresses in raw logs
  gen.py, sweep.py     loops as a C for loop, bpf_loop() and an iterator, and
                       branch paths, over a range of sizes
  results.json         what sweep.py printed
Build
  bpftool btf dump file /sys/kernel/btf/vmlinux format c > vmlinux.h
  gcc -O2 -o loadinfo loadinfo.c -lbpf
  clang -O2 -g -target bpf -I. -c vdemo.bpf.c -o vdemo.bpf.o
  ./loadinfo vdemo.bpf.o 2 raw && python3 mask_logs.py raw verifier-logs
  python3 sweep.py
