# one run at a time on these files: a second reader would drop or adopt our pages
exec 5>files/lock; flock 5
# a second read of the hot file at each point: how much of it was still in memory, and how much had to come back from the disk
for r in 1 2 3; do for b in 48 56 64 72 80 88 96 128; do echo "## $r reread $b"; ./sched -H 48 -e 400 -f 4 files h s$b E h E | grep -E "^look|^events.*at=E"; done; done
