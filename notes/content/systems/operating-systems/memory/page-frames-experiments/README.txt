Everything behind the page on page frames.

Refusals (guests of 1200 MB and 2 CPUs under QEMU without KVM: what happened is real, times are not)
  holes.c           fills memory, keeps every Nth page, asks for contiguous blocks. gcc -O2 -static -o holes holes.c
  guest-run.sh      what the guest ran. $ARGS were:
                      p16*, pipe16  16 pipe 4 4     one page in 16 kept, unmovable; asks for 64 KB
                      p512*         512 pipe 9 9    one in 512; asks for 2 MB
                      oom2*         2 pipe 2 2      every second page. The 32 KB request that ends in the OOM killer is
                                                    a pipe's slot array, made while the program uses up large blocks
                      p2            2 pipe 0 0      the same without any request, for the frame map
                      a16*, anon16  16 anon 4 4     one in 16, ordinary process memory
                      full*         16 full 0 0     fills until killed
                      *-618         Linux 6.18.0, last argument 20480 (its min watermark is higher here)
  guest-runs.jsonl  one line per run, made by summarize.py from the consoles
  refused-*.txt killed-*.txt   the kernel's reports (runs p16c, p512, full, oom2) without call traces
  *.map.gz          which frames were free (runs p16c, p2, p512, a16b), and buddyinfo read just before; made by map.py
  free_lists.py     rebuilds buddyinfo from such a map, or from /proc/kpageflags of the running machine

  The frame number of a 'held' page depends on the run: in most of them the second or fourth frame of each 64 KB.

This machine (Linux 6.18.44, 4 CPUs, 16 GB, KVM guest)
  this-machine.txt  buddyinfo and zoneinfo about two hours after boot, zones without memory left out.
                    The CPUs' own lists in Normal held 53,971 pages at that reading (noted then, not in the file)
  lists.bpf.c lists.c   counts page requests and refills of the per-CPU lists. Needs libbpf and clang:
                      clang -O2 -g -target bpf -D__TARGET_ARCH_x86 -c lists.bpf.c -o lists.bpf.o
                      gcc -O2 lists.c -o lists -lbpf -lelf -lz
  compile.sh        compiles the mm/ directory of Linux 7.4 (configuration of the 7.4 guest) under it
  compile.jsonl     three runs. 'group' counts the compile's processes only, 'machine' everything
