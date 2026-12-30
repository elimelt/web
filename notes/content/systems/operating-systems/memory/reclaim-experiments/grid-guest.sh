# every way to place up to three reads of the hot file in a scan of 256 MB, 16 MB apart; PART/PARTS of them; counters kept fresh
mkdir -p /d; mount -t ext4 /dev/vda /d; echo "KERNEL $(uname -r)"
echo 128 > /sys/block/vda/queue/read_ahead_kb
PARTS=4; i=0
steps() { # positions in order -> steps
	at=0; out=""; for p in "$@"; do [ $p -gt $at ] && out="$out s$((p-at))"; out="$out h"; at=$p; done; echo "$out s$((256-at))"; }
go() { i=$((i+1)); [ $((i%PARTS)) -eq $PART ] || return; echo "## $GEN $(echo $*|tr ' ' ',')"; ./sched -H 48 -e 8 -f 4 /d $(steps $*) | grep -E "^look|^stat"; }
for GEN in n y; do echo $GEN > /sys/kernel/mm/lru_gen/enabled
go 0
b=0; while [ $b -lt 256 ]; do go 0 $b; c=$b; while [ $c -lt 256 ]; do go 0 $b $c; c=$((c+16)); done; b=$((b+16)); done
done
