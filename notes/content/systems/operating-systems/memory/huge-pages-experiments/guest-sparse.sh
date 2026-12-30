uname -r
T=/sys/kernel/mm/transparent_hugepage
cat $T/enabled $T/defrag $T/khugepaged/max_ptes_none $T/khugepaged/pages_to_scan $T/khugepaged/scan_sleep_millisecs $T/shrink_underused
v() { grep -E "thp_(underused|split_page|deferred|collapse_alloc) |thp_(underused_split_page|split_page|deferred_split_page|collapse_alloc) |oom_kill " /proc/vmstat | tr '\n' ' '; echo; }
for n in "madvise 511" "always 511" "always 0"; do set -- $n
  echo $1 > $T/enabled; echo $2 > $T/khugepaged/max_ptes_none
  echo "GIVE enabled=$1 max_ptes_none=$2"; v; ./sparse give 128 100; v
done
C=/sys/fs/cgroup/t; mkdir $C; echo 256M > $C/memory.max
for n in "madvise 511" "always 511" "always 409" "always 0"; do set -- $n
  echo $1 > $T/enabled; echo $2 > $T/khugepaged/max_ptes_none
  echo "TOUCH enabled=$1 max_ptes_none=$2 limit 256M"; v
  sh -c "echo \$\$ > $C/cgroup.procs; exec ./sparse touch 800 3"; echo "exit $?"; v; cat $C/memory.peak
done
