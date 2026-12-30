What the page's numbers come from. Everything needs root.

programs.sh, dump.py, big.cc   pages of real programs: NAME.pages files, up to 16 MB each, not kept here
squeeze.c, code.S              the program that doesn't fit: gcc -O2 -static -no-pie squeeze.c code.S. Linking 24 MB of code takes a second
guest.sh                       runs the lines of a job file in a guest: an ext4 disk /dev/vdb with squeeze and the .pages files, an empty
                               /dev/vda of 1 GB for swap, 160 MB of memory, 2 CPUs, QEMU without KVM. A job is
                               SWAP IDLE BUSY 24 4 FILE SWAPPINESS LRU SEED, LRU 0 for the two lists and 7 for the generations
collect.py                     logs of the guests to the figure's recorded.json
shared_page.c, shared_page.sh  two processes, 256 pages, in a guest with version 2 control groups
zsizes.c, zfill.c and .sh      compressed sizes page by page, and memory used at 82 to 96 MB, in a guest
latency.c, latency.sh          one read of a swapped page, on a machine with version 1 groups
rounds.sh                      times for a round of squeeze.c on the same machine

results/                       every run, shortened
