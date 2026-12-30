uname -r
echo 0 > /proc/sys/vm/compaction_proactiveness
for s in 1 2 3; do for a in "1 2 none" "1 2 low" "1 2 high" "1 2 rand:300" "3 4 none" "1 4 none"; do ./board $a $s; sleep 3; done; done
./board 1 2 none 1 even
