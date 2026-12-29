# Experiments for "One flow, several cores"

One virtual machine, four CPUs (Intel Xeon, 2.3 GHz nominal), Linux 6.18.44, 29 December 2026. Needs root, clang, libbpf, bpftool, nft and a
`vmlinux.h` of the running kernel. Everything happens in the namespaces `several-cores` and `several-cores-b`, which `run.sh` makes and removes.

    ./build.sh /tmp/build              # VMLINUX=<folder of vmlinux.h> BPFTOOL=<path>
    ./run.sh /tmp/build price          # price.jsonl: work per packet against RPS
    ./run.sh /tmp/build spread         # spread.jsonl: many flows, one flow, one big flow, at 100 rules
    ./run.sh /tmp/build moves          # moves.jsonl and logs; python3 overtaken.py /tmp/build makes moves.json
    ./run.sh /tmp/build stages         # stages.jsonl: one TCP connection, each step on a CPU of its choice
    ./run.sh /tmp/build merged         # merged.jsonl: the same with GRO on
    . ./setup.sh; ip netns exec several-cores python3 leave.py /tmp/build > leave.json

- `spray.bpf.c`, `cores.c`: the card on CPU 0 and the counters. A burst is 64 packets, as many as one poll of a driver may bring.
- `stages.c`: the TCP connection. `leave.py`, `hash.bpf.c`: `SO_REUSEPORT` groups that lose a server; counts, not times.
- `busy` in the results comes from the timer ticks of `/proc/stat`. It is right for a CPU that is always busy and rough for one that is
  interrupted often, so the note uses it only to say which CPU was full.
- Not run: RFS (`net.core.rps_sock_flow_entries` is global to the machine) and a card with several queues (there is none).

`moves.json` and `leave.json` are read by the note's figures and their tests.
