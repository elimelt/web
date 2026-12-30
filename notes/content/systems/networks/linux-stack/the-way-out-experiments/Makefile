# make VMLINUX=<directory with vmlinux.h> LINUX=<v6.18 source tree>
VMLINUX ?= .
LINUX ?= /usr/src/linux
STUBS = types.h kernel.h jiffies.h compiler.h export.h bitops.h
all: link.bpf.o out.bpf.o link out send
%.bpf.o: %.bpf.c
	clang -O2 -g -target bpf -D__TARGET_ARCH_x86 -I$(VMLINUX) -I/usr/include/$(shell uname -m)-linux-gnu -c $< -o $@
link out: %: %.c
	gcc -O2 -w -D_GNU_SOURCE -o $@ $< -lbpf
send: send.c
	gcc -O2 -w -pthread -o $@ $<
# the kernel's dynamic_queue_limits.c, compiled as a program
dql: dql.c
	mkdir -p stubs/linux stubs/asm stubs/trace/events
	cd stubs && touch $(STUBS:%=linux/%) asm/bug.h trace/events/napi.h
	echo '#include DQL_H' > stubs/linux/dynamic_queue_limits.h
	gcc -O2 -w -DDQL_C='"$(LINUX)/lib/dynamic_queue_limits.c"' -DDQL_H='"$(LINUX)/include/linux/dynamic_queue_limits.h"' -Istubs -o $@ $<
clean:
	rm -rf *.o link out send dql stubs
