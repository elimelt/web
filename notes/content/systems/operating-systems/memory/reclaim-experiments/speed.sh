# one run at a time on these files: a second reader would drop or adopt our pages
exec 5>files/lock; flock 5
# the ordinary case: two reads, a pause longer than the kernel's own refresh period, then a scan at a set speed; nobody reads memory.stat
S=./sched; D=files; r=$1
one() { echo "## $r $*"; $S -e 32 "$@"; }
for p in 0 2500 5000 10000 20000; do one -p $p -H 48 $D h h w2300 s384; done
one -p 0 -H 48 $D h h s384
one -D -p 0 -H 48 $D h s384
