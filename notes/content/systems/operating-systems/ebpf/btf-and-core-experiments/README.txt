# BTF and CO-RE experiments

Everything runs as root on a kernel with BTF, with clang 18, gcc 13, Node 22 and libbpf 1.7.
`LIBBPF` below is where libbpf is installed (`make install` in the kernel's tools/lib/bpf with DESTDIR).

## The contest (the figure)

- `reader.bpf.c`: the two programs, one that reads 8 bytes and one that asks for the width.
- `targets.ts`: writes the kernels to play on, the figure's own 11 and random ones, and C code that fills each struct.
- `contest.c`: loads both programs with each kernel's BTF, runs them, prints what libbpf patched and what they read.
- `record.ts`: turns that into `played.json`, which the figure's test compares with its model.
- `contest.sh`: all of it. `LIBBPF=/path/usr ./contest.sh 500`

The numbers in the page's figure test came from Linux 6.18.44-fc-v5796.

## One program, four kernels

- `core.bpf.c` was compiled once against each `vmlinux.h`; `corerelo.c` loads it with an optional other BTF and prints libbpf's log.
- `relo618.txt`: Linux 6.18.44, first machine. `relo68.txt`: Ubuntu 6.8.0-155-generic, whose BTF `extract.py` pulled out of the package's vmlinuz.
- `relo618-b.txt`: Linux 6.18.44-fc-v5796, another build of the same version.
- `relo74.txt`: Linux 7.4 types, from a C file with the four structs compiled with the 7.4 headers and the second machine's
  configuration (`make olddefconfig`), gcc 13 and pahole 1.25.
- `btfparse.py`: a small reader for raw BTF.

    clang -O2 -g -target bpf -I. -c core.bpf.c -o core.bpf.o
    cc -O2 -o corerelo corerelo.c -lbpf
    ./corerelo core.bpf.o [other.btf]

## The access time

`atime.bpf.c`, checked by `atime.c` against stat(2) on the running kernel and on the three shapes in `atime-shapes.c`:

    clang -O2 -g -target bpf -c atime.bpf.c -o atime.bpf.o
    for s in 6 7 11; do clang -target bpf -g -DSHAPE=$s -c atime-shapes.c -o shape$s.o; done
    gcc atime.c -o atime -lbpf && ./atime

    this kernel  1798506917
    stat says    1798506917
    to v6.6      1700000006 (1700000006)
    v6.7-v6.10   1700000007 (1700000007)
    from v6.11   1700000011 (1700000011)

## Helpers and kfuncs

`calls.bpf.c`. libbpf's debug log on 6.18.44-fc-v5796:

    extern (func ksym) 'bpf_task_from_pid': resolved to vmlinux [65030]
    extern (func ksym) 'bpf_task_release': resolved to vmlinux [65040]
    extern 'bpf_task_utime_ns' (weak): not resolved, defaulting to zero

and with -DWRONG, which declares a kfunc with another prototype:

    extern (func ksym) 'bpf_cpumask_first': func_proto [16] incompatible with vmlinux [62818]
