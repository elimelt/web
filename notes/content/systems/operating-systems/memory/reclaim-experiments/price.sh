# one run at a time on these files: a second reader would drop or adopt our pages
exec 5>files/lock; flock 5
S=./sched; D=files
for r in 1 2 3 4 5 6 7; do echo "## $r kept"; $S -H 48 -e 320 $D h h s320 h | grep -E "^hot|^look"; echo "## $r lost"; $S -H 48 -e 320 $D h h F s320 h | grep -E "^hot|^look"; done
