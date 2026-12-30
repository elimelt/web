# make OUT=/some/dir  (needs clang, libbpf and a vmlinux.h made with
# bpftool btf dump file /sys/kernel/btf/vmlinux format c)
OUT ?= build
VMLINUX ?= $(OUT)

all: $(OUT)/path $(OUT)/path.bpf.o

$(OUT)/path.bpf.o: path.bpf.c path.h
	mkdir -p $(OUT)
	clang -O2 -g -target bpf -D__TARGET_ARCH_x86 -I$(VMLINUX) -I. -c $< -o $@

$(OUT)/path: path.c path.h
	mkdir -p $(OUT)
	gcc -O2 -Wall -o $@ path.c -lbpf
