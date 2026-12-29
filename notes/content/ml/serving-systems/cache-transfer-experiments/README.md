# Experiments for "Moving a prompt's cache to another server"

No GPU was used.

| File | What it does |
| --- | --- |
| `paced_transfer.py` | One prompt of 512 tokens through a Llama-shaped model of 16 layers (random weights, one thread). Its K,V go to a second process over loopback TCP at a set speed, whole or by layer. Writes one record per run. |
| `summarize_transfer.py` | Medians and quartiles of those runs beside the formula in the note. |
| `paced_transfer.json` | The recorded runs. |
| `shared_wire.py` | Simulation: eight prefill servers send into one link, prompts and arrival times from the Mooncake conversation trace. |
| `shared_wire.json` | Its results, for five settings. The figure shows `even`. |

```sh
python paced_transfer.py paced_transfer.json     # about 5 minutes, needs an idle machine with 4 cores
python summarize_transfer.py paced_transfer.json
python shared_wire.py conversation_trace.jsonl   # 2 seconds
```

The trace is `conversation_trace.jsonl` from
[Mooncake's FAST'25 release](https://github.com/kvcache-ai/Mooncake/tree/main/FAST25-release/traces).

The numbers of the one-prompt figure come from Mooncake's published benchmark and the formula. They are checked in
`src/figures/ml/serving-systems/cache-transfer/one-prompt/model.test.ts`.

## What the simulation leaves out

- Every prompt's reading time and K,V are proportional to its length, nothing is reused, and a server reads one prompt at a time.
- The link is the only thing that can hold up a transfer. It has no latency and carries pieces first come, first served.
- The trace stamps arrivals in groups 3 seconds apart. `even` spreads each group over those 3 seconds, `grouped` keeps
  the stamps, `poisson` keeps only the prompt lengths. `even_2_servers` has two prefill servers instead of eight,
  `even_half_busy` has servers that read 50% of the time instead of 70%.
