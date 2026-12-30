# Which packets does GRO merge, and what does a buffer cost?

`run.sh` repeats everything (as root). Recorded on 29 December 2026 on a
virtual machine with 4 virtual CPUs, Linux 6.18.44, HZ=250.

| File | What it is |
| --- | --- |
| `sequences.mjs`, `rows.txt` | 600 rows of TCP packets: a few named ones, then random ones |
| `gro.c`, `buffers.txt` | writes a row into a TAP device with NAPI and reads the merged buffers from a packet socket; optionally compares what a router sends on with what came (`forwarded.txt`) |
| `figure-rows.mjs`, `figure-states.txt`, `figure-buffers.txt` | the same for 400 random states of the page's figure |
| `price.c`, `price.sh`, `price.jsonl` | CPU time of a TCP receiver for the same packets in few or many buffers (`cpu` and `wall`, both in ns per packet) |
| `copy.jsonl` | the same with the bytes copied by `recv` and thrown away (`"trunc":1`), 18 rounds in two sessions on 30 December 2026, after the machine had been restarted (now on a 2.1 GHz Xeon) |
| `summary.mjs` | medians for the page's plot |
| `skb.bpf.c`, `skb.c`, `skb.h`, `skb.jsonl` | fields of real `sk_buff`s at four points of the way up |

The device's NAPI runs in a thread on the same CPU as the writer, which has a
real-time priority. A whole row therefore waits in the device's queue before one
poll takes it, and the result doesn't depend on timing.

price.jsonl holds 18 rounds, three in each of six sessions. `wall` is about 3 us
higher per batch than `cpu`: it includes the switches between the threads.
