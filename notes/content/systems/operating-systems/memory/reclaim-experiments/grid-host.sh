# one run at a time on these files: a second reader would drop or adopt our pages
exec 5>files/lock; flock 5
# every way to place up to three reads of the hot file in a scan of 256 MB, 16 MB apart; PART/PARTS of them; counters kept fresh
echo "KERNEL $(uname -r)"
PARTS=1; PART=0; i=0
steps() { # positions in order -> steps
	at=0; out=""; for p in "$@"; do [ $p -gt $at ] && out="$out s$((p-at))"; out="$out h"; at=$p; done; echo "$out s$((256-at))"; }
go() { i=$((i+1)); [ $((i%PARTS)) -eq $PART ] || return; echo "## $GEN $(echo $*|tr ' ' ',')"; ./sched -H 48 -e 8 -f 4 files $(steps $*) | grep -E "^look|^stat"; }
for GEN in n; do
go 0
b=0; while [ $b -lt 256 ]; do go 0 $b; c=$b; while [ $c -lt 256 ]; do go 0 $b $c; c=$((c+16)); done; b=$((b+16)); done
done
