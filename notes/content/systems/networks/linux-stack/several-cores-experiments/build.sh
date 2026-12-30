# build.sh <folder for the programs>: needs clang, libbpf and a vmlinux.h of the running kernel in VMLINUX
set -e
cd "$(dirname "$0")"; B=$1; mkdir -p $B
BPFTOOL=${BPFTOOL:-/usr/lib/linux-tools/6.8.0-163-generic/bpftool} VMLINUX=${VMLINUX:-/home/claude/lab}
clang -O2 -g -target bpf -D__TARGET_ARCH_x86 -I$VMLINUX -c spray.bpf.c -o $B/spray.bpf.o
$BPFTOOL gen skeleton $B/spray.bpf.o name spray > $B/spray.skel.h
clang -O2 -g -target bpf -D__TARGET_ARCH_x86 -I$VMLINUX -c pass.bpf.c -o $B/pass.bpf.o
clang -O2 -g -target bpf -D__TARGET_ARCH_x86 -I$VMLINUX -c hash.bpf.c -o $B/hash.bpf.o
gcc -O2 -I$B -o $B/cores cores.c -lbpf -lpthread
gcc -O2 -o $B/stages stages.c
