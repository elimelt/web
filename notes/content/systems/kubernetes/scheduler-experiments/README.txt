Scheduler experiments for "Kubernetes Internals, Part 4: The Scheduler".

Recorded: Kubernetes v1.38.0 release binaries on a private control plane (etcd
and kube-apiserver on 127.0.0.1:6447, no controller-manager, no kubelet).
Nodes are Node objects created through the API.

kapi.py               API client in the standard library (bearer token)
throughput.py         throughput and time per pod against node count,
                      percentageOfNodesToScore, batching and client QPS
throughput.jsonl      one line per run, 3 repetitions per configuration
placement.py          where kube-scheduler places 14 pods on 8 nodes under
                      LeastAllocated and MostAllocated, with every plugin
                      score parsed from its -v=10 log
placements.json       the recorded placements and scores
make_figure_data.py   writes the contest figure's data.json from placements.json

Recomputed: no scheduler was run for these.

score.js              the two resource scores, as printed on the page and as
                      used by the figure
orders.ts             the same 14 pods in other orders, with the figure's model
orders.json           its output

Run:
  python3 throughput.py throughput.jsonl --pods 1000
  python3 placement.py placements.json
  python3 make_figure_data.py placements.json \
      ../../../../src/figures/systems/kubernetes/scheduler/contest/data.json
  node orders.ts > orders.json

The figure's tests (src/figures/systems/kubernetes/scheduler/contest) check
every score the model computes against placements.json.
