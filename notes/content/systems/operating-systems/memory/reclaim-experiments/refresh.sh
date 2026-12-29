# one run at a time on these files: a second reader would drop or adopt our pages
exec 5>files/lock; flock 5
# where the one refresh falls, 8 MB apart; then the price of a lost file
S=./sched; D=files
for r in 1 2 3; do
echo "## $r refresh none"; $S -H 48 -e 8 $D h h s320 | grep -E "^look|^stat"
echo "## $r refresh before"; $S -H 48 -e 8 $D F h h s320 | grep -E "^look|^stat"
f=0; while [ $f -le 160 ]; do echo "## $r refresh $f"; [ $f = 0 ] && a="" || a=s$f; $S -H 48 -e 8 $D h h $a F s$((320-f)) | grep -E "^look|^stat"; f=$((f+8)); done
done
