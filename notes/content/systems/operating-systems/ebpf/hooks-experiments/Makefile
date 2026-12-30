# make LIBBPF=/path/to/usr   (a prefix with include/bpf and lib64/libbpf.a)
LIBBPF ?= /usr
CFLAGS = -O2 -I$(LIBBPF)/include
LIBS = -L$(LIBBPF)/lib64 -L$(LIBBPF)/lib -lbpf -lelf -lz -lzstd
NOP10 = -DNOP='".byte 0x66, 0x2e, 0x0f, 0x1f, 0x84, 0, 0, 0, 0, 0"' -DNOP_SIZE=10

all: every every10 kinds empty.bpf.o stack.bpf.o
%.bpf.o: %.bpf.c
	clang -O2 -g -target bpf -I$(LIBBPF)/include -I/usr/include/x86_64-linux-gnu -c $< -o $@
every10: every.c add.h
	gcc -static $(CFLAGS) $(NOP10) $< -o $@ $(LIBS)
every: every.c add.h
	gcc $(CFLAGS) $< -o $@ $(LIBS)
kinds: kinds.c
	gcc $(CFLAGS) $< -o $@ $(LIBS)
guest: every10 every-static kernel empty.bpf.o stack.bpf.o kernel.bpf.o
every-static: every.c add.h
	gcc -static $(CFLAGS) $< -o $@ $(LIBS)
kernel: kernel.c getpid.h
	gcc -static $(CFLAGS) $< -o $@ $(LIBS)
