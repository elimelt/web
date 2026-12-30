# Experiments for "TCP receive and wakeups"

Machine: a virtual machine with 4 processors (Intel Xeon, 2.3 GHz), Linux 6.18.44, gcc 13.3, 29 and 30 December 2026.
Everything runs over TCP on the loopback device of a network namespace of its own, as root.

| File | What it does | Result |
| --- | --- | --- |
| `server.c`, `test_server.py` | the server of the opening, in three versions, with clients that wait, send again, or close their side | `server.json` |
| `link.py` | the opening's request 600 times over an emulated link, cut into three segments: how often the server hangs | `raw/link.jsonl` |
| `moves.c`, `record_moves.py` | 1,200 random orders of arrivals and calls on real sockets. The figure's test replays them | `moves.txt` |
| `wake.c` | from `write` to the end of the reader's `read`, for five kinds of reader | `raw/wake.txt` |
| `herd.c` | who wakes when a connection arrives, 1 to 64 workers, five setups | `raw/herd.jsonl` |
| `lowat.c` | a 64 KiB message in 46 pieces, one every 12 µs, against `SO_RCVLOWAT` | `raw/lowat.jsonl` |
| `herd.c` with `shared-edge-once` | one `accept` an event, three clients at a time: a client left behind in every run | `raw/bursts.jsonl` |

`run.sh build`, then `run.sh wake`, `run.sh herd`, `run.sh lowat` and `run.sh link`, each with nothing else running, and `run.sh bursts`, which isn't timed.
`summarize.py` writes `results.json`. Rounds alternate their order. Times are medians over all rounds.
The loopback device has no interrupt and no GRO: the sender's own `write` carries a segment as far as the receiver's queue.
