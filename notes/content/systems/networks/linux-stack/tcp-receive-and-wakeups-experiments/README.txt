# Experiments for "TCP receive and wakeups"

Machine: a virtual machine with 4 processors (Intel Xeon, 2.3 GHz), Linux 6.18.44, gcc 13.3, 29 December 2026.
Everything runs over TCP on the loopback device of a network namespace of its own, as root.

| File | What it does | Result |
| --- | --- | --- |
| `server.c`, `test_server.py` | the server of the opening, in four versions, with a client | `server.json` |
| `moves.c`, `record_moves.py` | 1,200 random orders of arrivals and calls on real sockets. The figure's test replays them | `moves.txt` |
| `wake.c` | from `write` to the end of the reader's `read`, for five kinds of reader | `raw/wake.txt` |
| `herd.c` | who wakes when a connection arrives, 1 to 64 workers, five setups | `raw/herd.jsonl` |
| `lowat.c` | a 64 KiB message in 46 pieces, one every 12 µs, against `SO_RCVLOWAT` | `raw/lowat.jsonl` |
| `charge.py` | what a small segment uses up of the receive buffer | `raw/charge.json` |

`run.sh build`, then `run.sh wake`, `run.sh herd` and `run.sh lowat`, each with nothing else running.
`summarize.py` writes `results.json`. Rounds alternate their order. Times are medians over all rounds.
The loopback device has no interrupt and no GRO: the sender's own `write` carries a segment as far as the receiver's queue.
