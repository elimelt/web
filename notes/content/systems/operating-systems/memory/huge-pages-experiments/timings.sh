#!/bin/bash
# timings.sh BIN_DIR reads|faults: one pass of the timings; every setting touched is put back
B=$1; T=/sys/kernel/mm/transparent_hugepage/hugepages-64kB/enabled; H=/proc/sys/vm/nr_hugepages
old=$(sed 's/.*\[\(.*\)\].*/\1/' $T); hold=$(cat $H)
trap 'echo $old > $T; echo $hold > $H' EXIT
if [ "$2" = reads ]; then
  for mb in 4 16 64 256 1024 4096; do for p in small huge huge small; do taskset -c 2 $B/reads $mb $p; done; done
else
  $B/faults 1024 small > /dev/null                 # memory the hypervisor has already backed
  for r in 1 2 3; do taskset -c 2 $B/faults 512 small; taskset -c 2 $B/faults 512 huge; done
  echo madvise > $T; T2=${T/64kB/2048kB}; o2=$(sed 's/.*\[\(.*\)\].*/\1/' $T2); echo never > $T2
  for r in 1 2 3; do taskset -c 2 $B/faults 512 64k; done
  echo $o2 > $T2
  echo 128 > $H
  for r in 1 2 3; do taskset -c 2 $B/faults 256 hugetlb; done
fi
