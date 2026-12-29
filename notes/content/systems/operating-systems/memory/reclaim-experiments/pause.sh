# one run at a time on these files: a second reader would drop or adopt our pages
exec 5>files/lock; flock 5
# two reads, a pause, a scan at full speed, and nobody reads memory.stat: how often is the file lost?
S=./sched; D=files
for r in 1 2 3 4 5 6 7 8 9 10; do for w in 1 500 1000 2000 3000 6000; do echo "## $r pause $w"; $S -H 48 -e 32 $D h h w$w s320 | grep -E "^look|^stat"; done; done
