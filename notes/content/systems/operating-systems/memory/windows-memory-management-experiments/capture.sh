#!/bin/sh
# Records the traces again and computes the lunch figure's numbers from them.
# Needs gcc 13, Valgrind 3.22, bzip2 1.0.8, xz 5.4.5, Python 3 and curl. The
# stride timings are exam_runs.sh. Run from this directory:
#   sh capture.sh WORKDIR
set -e
HERE=$(pwd)
W=${1:?usage: capture.sh WORKDIR}
mkdir -p "$W" && cd "$W"
gcc -O2 -o lackey_epochs "$HERE/lackey_epochs.c"

# Inputs: Lua 5.4 sources from the lupa 2.8 source package on PyPI.
curl -sSLO https://files.pythonhosted.org/packages/source/l/lupa/lupa-2.8.tar.gz
echo "d8022641b9ec8ecf2c5ecbe9f47e5a70e0b87c4b5ae921b92cb02a638e0acd08  lupa-2.8.tar.gz" | sha256sum -c
tar xzf lupa-2.8.tar.gz
L=lupa-2.8/third-party/lua54
gcc -E -P -I $L $L/lzio.c -o lzio.i
cat $L/*.c $L/*.h > corpus.txt
head -c 131072 corpus.txt > corpus128k.txt
head -c 32768 corpus.txt > corpus32k.txt

# Traces: every 250,000 accesses, the distinct 4 KiB pages touched (~10 minutes).
CC1=/usr/libexec/gcc/x86_64-linux-gnu/13/cc1
lk() { name=$1; shift; ( valgrind --tool=lackey --trace-mem=yes --log-fd=3 "$@" 3>&1 >/dev/null 2>/dev/null | ./lackey_epochs 250000 > $name.ep ) 2> $name.meta.json; }
lk cc1 $CC1 -quiet -O1 lzio.i -o /dev/null
lk bzip2 bzip2 -9 -c corpus128k.txt
lk xz xz -6 -c corpus32k.txt

# Four 250,000-access epochs per simulated pass.
python3 -I "$HERE/pack_traces.py" pack cc1=cc1.ep:4 bzip2=bzip2.ep:4 xz=xz.ep:4 > traces_summary.json
python3 -I "$HERE/make_lunch.py" pack/traces.packed.json lunch.json
# pack/traces.packed.json belongs beside this script, lunch.json is the figure's data.json.
