# Reclaim experiments

`sched.c` runs a schedule of reads in a memory cgroup of its own and records which pages of the hot file stay cached. It uses `mincore`, which doesn't count as a use, and `/proc/kpageflags` for list sizes, because reading `memory.stat` brings the group's counters up to date and changes the result.

    gcc -O2 -static -o sched sched.c
    mkdir files; for f in hot next; do head -c 256M /dev/urandom > files/$f; done; head -c 768M /dev/urandom > files/scan
    sudo ./sched -H 48 files h h s320      # read the hot file twice, scan 320 MB
    sudo ./sched -H 48 files h h F s320    # the same, reading memory.stat once in between

| Script | Question | Where it ran |
| --- | --- | --- |
| `grid-guest.sh`, `grid-host.sh` | what survives for every way to place up to three reads | guest 7.4, both designs; host 6.18, two lists |
| `refresh.sh` | the same reads, counters brought up to date once, at 21 moments | host |
| `pause.sh` | how often the file is lost after a pause, with nobody reading `memory.stat` | host |
| `speed.sh` | the same at five scan speeds, and with `RWF_DONTCACHE` | host |
| `sizes-and-limits.sh` | hot files of 16 to 96 MB, other limits, pages without readahead | host |
| `reread.sh` | how much a second read has to fetch again | host |
| `price.sh` | time to read the hot file again, kept and lost | host |
| `moved.sh` | a program that turns to a new file | guests 6.18 and 7.4 |
| `uses.sh` | one to six reads, touches through a mapping, `RWF_DONTCACHE` | guests 6.18 and 7.4 |
| `who.sh` | pages taken by `kswapd` and by the reader | guest 7.4, 400 MB |
| `trace.sh` | what each round of reclaim asks of the two lists | guest 7.4 |

Host: a shared virtual machine with 4 vCPUs, Linux 6.18.44, cgroup v1. Guests: QEMU without KVM, 2 CPUs, 1 GB, cgroup v2. Counts and decisions hold there, times don't. All of them had a readahead window of 128 KB. Never run two of these at once on the same files: each run drops the other's cached pages.

`sum.py` and `passes.py` shorten the output, `pack.py` packs the schedules for the page, and `results/` holds the shortened output.
