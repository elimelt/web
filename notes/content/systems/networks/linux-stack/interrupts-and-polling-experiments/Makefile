# vmlinux.h: bpftool btf dump file /sys/kernel/btf/vmlinux format c > vmlinux.h
all: rx polls.bpf.o
polls.bpf.o: polls.bpf.c vmlinux.h
	clang -O2 -g -target bpf -D__TARGET_ARCH_x86 -c $< -o $@
rx: rx.c
	gcc -O2 -Wall -Wno-unused-result -o $@ $< -lbpf -lm
