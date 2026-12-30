S=./g/sched; D=files
one() { echo "## $*"; $S -e 32 "$@"; }
for H in 16 32 48 64 80 96; do one -H $H $D h h F s256; one -H $H -f 4 $D h h s256; done
for at in 0 16 32 48 56 64 72 80 96; do one $D h h s$at F s$((320-at)); done
one -R $D h h F s256; one -R -f 4 $D h h s256; one -R $D h h s256
one -l 256 -H 128 $D h h F s512; one -l 256 -H 128 -f 4 $D h h s512; one -l 1500 -H 256 $D h h F s700
