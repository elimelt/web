# Map and ring buffer experiments

Run as root on a kernel with BTF (`/sys/kernel/btf/vmlinux`), with clang, bpftool and libbpf installed. The results here came from Linux 6.18.44 in a 4-vCPU Firecracker VM, clang 18.1.3, bpftool 7.4.0, libbpf 1.3.

```sh
bpftool btf dump file /sys/kernel/btf/vmlinux format c > vmlinux.h
```

## Map operation cost (`mapbench`)

Each XDP program runs 10,000 lookups or updates through `bpf_loop()`, with key `(i * 2654435761) % nkeys`; `BPF_PROG_TEST_RUN` repeats the program 50 times and reports the mean duration. `baseline` runs the same loop with no map call, and the per-operation cost is a program's `ns_per_iter` minus the baseline's.

```sh
clang -O2 -g -target bpf -I. -c mapbench.bpf.c -o mapbench.bpf.o
bpftool gen skeleton mapbench.bpf.o name mapbench_bpf > mapbench.skel.h
gcc -O2 -I. mapbench.c -lbpf -o mapbench
# arguments: NKEYS REPS; each program runs REPS times in turn, pinned to CPU 2
for n in 1024 65536 1048576; do taskset -c 2 ./mapbench $n 5; done > results.jsonl
```

`mapbench` prints one JSON line per program and repetition (`ns_per_run` for 10,000 operations, `ns_per_iter` = `ns_per_run` / 10,000).

## Ring buffer and perf buffer (`rb`)

A `sys_enter_getpid` tracepoint program emits one event per `getpid()` from the benchmark's own process. The producer loop runs on CPU 1 and the consumer thread on CPU 3 (both pinned with `sched_setaffinity` inside `rb.c`). Arguments: `MODE SECONDS`. Modes: `-1` no program attached; `0` program counts only; `1` `bpf_ringbuf_output()`; `2` `bpf_ringbuf_reserve()` and `bpf_ringbuf_submit()`; `3` `bpf_perf_event_output()`; `4` reserve and submit with `BPF_RB_NO_WAKEUP`, consumer busy-polling with `ring_buffer__consume()`; `5` perf buffer with `wakeup_events=64`. The event size is fixed at build time with `EVWORDS` (8-byte words): 2 for 16-byte events, 16 for 128-byte events.

```sh
for w in 2 16; do
  clang -O2 -g -target bpf -I. -DEVWORDS=$w -c rb.bpf.c -o rb$w.bpf.o
  bpftool gen skeleton rb$w.bpf.o name rb_bpf > rb.skel.h
  gcc -O2 -I. -DEVWORDS=$w rb.c -lbpf -lpthread -o rb$w
done
for round in 1 2 3 4 5; do
  for w in 2 16; do
    for m in -1 0 1 2 3 4 5; do ./rb$w $m 2; done
  done
done > rb_results.jsonl
```

Each line gives `ns_per_call` (wall time of the `getpid()` loop divided by calls), `delivered` events seen by the consumer, and `drops` (failed reservations or outputs) and `lost` (perf buffer) counts; both were 0 in every run.

## Ring buffer model (`ringbuf_ref.py`)

`python3 ringbuf_ref.py > ringbuf-stepper.fixture.json` writes the fixture that the figure's tests compare against. It reimplements the producer side of `kernel/bpf/ringbuf.c` (Linux 6.17) on a byte array that holds the 8-byte record headers, and the consumer loop of libbpf's `ringbuf_process_ring()`, independently of the figure's TypeScript model.
