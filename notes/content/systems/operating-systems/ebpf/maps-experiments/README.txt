# Map and ring buffer experiments

Root, clang, libbpf (1.7 here) and a kernel with BTF. Machine: 4-vCPU Firecracker VM, Intel Xeon
2.10 GHz, Linux 6.18.44, clang 18.1.3. `nested` also ran on Linux 7.4 in QEMU. Nothing else heavy
ran beside a timing.

    ./build.sh OUT      # compiles every NAME.bpf.c with its loader NAME.c; run them in OUT

calls     Four threads, one per CPU, make 1,000,000 system calls each while a program counts them.
          `./calls 5 > calls.jsonl`. System call number 1000 doesn't exist, so nobody else uses it.
          `./calls first 2000`, five times, in first.jsonl: 2,000 times, four CPUs make the first call with a number
          together.
pointer   What a kept lookup pointer reads. `./pointer replay 120 > pointer-replay.jsonl`: random
          updates of three keys; `hash`, `grown` (BPF_F_NO_PREALLOC) and `array` list what the
          pointer to key 1 read after each. The figure's test compares its model with every line.
          `./pointer race HOLD`: one CPU updates keys 1 and 2, another looks up key 1 and reads at
          once and again after HOLD empty loop turns; five rounds of HOLD = 1, 10, 100 in race.jsonl.
          `missed` counts lookups that found nothing, though the key was never deleted.
nested    What updates return: full maps, a full ring, and an update that interrupts another on its
          own CPU. `run_guest.sh BZIMAGE OUT` runs it in a guest; results in nested-7.4.txt.
wakes     Which events reach a sleeping reader. `./wakes record 150 > wakes-record.jsonl`: random
          sequences of 12 events; `read` is how far the reader got after each. The figure's test
          compares its model with every line. `./wakes stuck > stuck.txt`: one quiet discard.
send      Cost per event under each wakeup policy. `for r in 1 2 3 4 5; do ./send 1; done > send.jsonl`
mapbench  Cost of a lookup or update by map type. For N in 1024 65536 1048576:
          `taskset -c 2 ./mapbench N 5`, all in results.jsonl. The cost is `ns_per_iter` less the
          `baseline` program's. (Before 29 December 2026 every run used the same 10,000 keys, which
          made the large maps look too fast; those results are gone.)

Earlier experiments, on another VM (2.30 GHz), kept for the notes that use them:

rb           Ring buffer against perf buffer, one event per getpid(); rb_results.jsonl.
             Needs vmlinux.h and a skeleton: `clang ... -DEVWORDS=2 -c rb.bpf.c -o rb2.bpf.o`,
             `bpftool gen skeleton rb2.bpf.o name rb_bpf > rb.skel.h`, `gcc -DEVWORDS=2 rb.c ...`.
             Modes: -1 nothing attached, 0 count only, 1 bpf_ringbuf_output, 2 reserve and submit,
             3 perf buffer, 4 no wakeups and a polling consumer, 5 perf buffer, wake every 64.
ringbuf_ref.py  The ring's reserve, commit and consume steps on a byte array, in Python.
