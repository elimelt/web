What the page's numbers come from. Guests: Linux 7.4 and 6.18 under emulation (QEMU, no KVM), 2 CPUs, 1 to 1.5 GB, cgroup v2, no swap.
Their times are rough; victims, megabytes and counts are what is used.

victims.c, cases.py     three processes in a group of 256 MB, the third asks for more; random cases (cases.py 200 11, 200 12 and 40 1) and nine chosen ones
results/victims.tsv     every case: what was asked, who was killed in the order of the kernel's log, with job's MB at that moment
kinds.c                 64 MB in ten ways: charged, counted for the process and its helper, still charged after the kill (KB)
levels.sh, use.c        memory.max and memory.high at 128 MB; memory.low and memory.min of 100 MB beside a neighbour
guard.c, guard.sh, leak.c   the watcher on the page against the kernel's killer, five runs
after.sh                job killed first, then one more process asks for 3 MB; the same two processes in a group and on a whole machine
report.txt              first OOM report of the opening case, cut by shorten.py from the log of a 1 GB guest
host/                   on the machine itself (Linux 6.18.44, 4 vCPUs, memory limit from a v1 group, pressure from a v2 group):
  grow.sh, work.c, pack.py   the growing working set, 3 runs of a minute, drawn in the figure
  beside.sh                  "some" and "full" with a calculating program beside the waiting one (results/beside.txt)
collect.py              turns the guests' output into results/

The guests read a disk image with one file of 640 random MB at /mnt/f. Nothing here may be run outside a guest except host/.
