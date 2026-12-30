Everything behind the page on huge pages. Compile a program P with: gcc -O2 -static -o P P.c

Guests of 1200 MB and 2 CPUs under QEMU without KVM (counts, order and sizes are real, times are not)
  board.c  guest-board.sh    fills memory, keeps some pages, makes some immovable, compacts everything, records every 2 MB block
  board-runs.py              console output to board-runs.jsonl.gz: three rounds of six patterns and one regular one, 7.4 and 6.18.
                             On 6.18 it ran with LEAVE=20480 (its min watermark is higher).
                             huge_after can be far below empty_after in later rounds on 6.18: single freed pages stay on the CPUs'
                             own lists and keep an empty block from merging. In 7.4 it is a small share.
  sparse.c  guest-sparse.sh  "give": fills 128 MB and gives 12 KB of every 16 back. "touch": one byte in each 2 MB of 800 MB, limit 256 MB
  sparse-runs.py             console output to sparse-runs.jsonl. "give" ran once per setting on 7.4,
                             "touch" twice on 7.4 and once on 6.18
  frag.c faults.c  guest-modes.sh   half of memory free at random, then 64 huge pages wanted, for each value of defrag
  modes-runs.py              console output to modes-runs.jsonl. On 6.18 one run (defer+madvise, not advised, seed 1) found
                             522 whole blocks free, so memory was not in pieces there: leave it out
  vm.compaction_proactiveness was 0 for board and modes, so that only what was asked for compacts.

This machine (4 CPUs of an Intel Xeon at 2.1 GHz, 16 GB, KVM guest, a cloud provider's build of Linux 6.18.44), nothing else running
  timings.sh                 reads.c (reads.jsonl) and faults.c (faults.jsonl); puts back every setting it touches
                             In the 64 KB runs the first 32 MB got 16 KB pages, which this build has switched on.
  cow.c                      cow.jsonl: a parent writes after fork
  host-migrate.sh            migrate.jsonl: time and pages of a full compaction

ask.c                        the code printed on the page; prints how much of its buffer got huge pages
